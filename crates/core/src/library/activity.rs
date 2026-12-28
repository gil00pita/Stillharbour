//! One execution slot per open catalog. Admission is still bounded by each
//! producer. A worker keeps its ticket until it finishes, including on errors.
use super::model::{ActivityAction, ActivityEntry, ActivityState};
use crate::domain::{AppError, ErrorCode, Result};
use std::sync::{
    Arc, Condvar, Mutex,
    atomic::{AtomicBool, Ordering},
};
use std::time::Duration;

#[derive(Default)]
pub struct ActivityQueue {
    entries: Mutex<Vec<Entry>>,
    changed: Condvar,
}

struct Entry {
    id: String,
    ready: bool,
    inspection: bool,
    started: bool,
    running: bool,
    paused: bool,
}

impl Entry {
    // Schema 19 retains one unfinished inspection. A paused inspection
    // keeps its observations, while other kinds of work can use the slot.
    fn eligible(&self, entries: &[Entry]) -> bool {
        self.ready
            && (!self.inspection
                || self.started
                || !entries.iter().any(|e| e.inspection && e.started))
    }
    fn state(&self) -> ActivityState {
        match (self.running, self.paused) {
            (true, false) => ActivityState::Running,
            (true, true) => ActivityState::PauseRequested,
            (false, true) => ActivityState::Paused,
            (false, false) => ActivityState::Queued,
        }
    }
}

pub struct ActivityTicket {
    queue: Arc<ActivityQueue>,
    id: String,
}

fn stale() -> AppError {
    AppError::new(
        ErrorCode::Conflict,
        "Activity changed. Refresh the queue and try again.",
    )
}

impl ActivityQueue {
    pub fn reserve(self: &Arc<Self>, id: String, ready: bool) -> Result<ActivityTicket> {
        self.enqueue(id, ready, false)
    }
    pub(super) fn reserve_inspection(self: &Arc<Self>, id: String) -> Result<ActivityTicket> {
        self.enqueue(id, true, true)
    }
    fn enqueue(
        self: &Arc<Self>,
        id: String,
        ready: bool,
        inspection: bool,
    ) -> Result<ActivityTicket> {
        let mut entries = self.entries.lock().map_err(|_| stale())?;
        if entries.iter().any(|e| e.id == id) {
            return Err(stale());
        }
        entries.push(Entry {
            id: id.clone(),
            ready,
            inspection,
            started: false,
            running: false,
            paused: false,
        });
        Ok(ActivityTicket {
            queue: self.clone(),
            id,
        })
    }

    pub fn snapshot(&self) -> Result<Vec<ActivityEntry>> {
        let entries = self.entries.lock().map_err(|_| stale())?;
        Ok(entries
            .iter()
            .map(|e| ActivityEntry {
                id: e.id.clone(),
                state: e.state(),
                ready: e.eligible(&entries),
            })
            .collect())
    }

    pub fn control(&self, id: &str, action: ActivityAction) -> Result<()> {
        let mut entries = self.entries.lock().map_err(|_| stale())?;
        let i = entries.iter().position(|e| e.id == id).ok_or_else(stale)?;
        match action {
            ActivityAction::Pause => entries[i].paused = true,
            ActivityAction::Resume => entries[i].paused = false,
            ActivityAction::MoveUp | ActivityAction::MoveDown => {
                if entries[i].running {
                    return Err(stale());
                }
                let other = if action == ActivityAction::MoveUp {
                    (0..i).rev().find(|&j| !entries[j].running)
                } else {
                    (i + 1..entries.len()).find(|&j| !entries[j].running)
                };
                if let Some(j) = other {
                    entries.swap(i, j);
                }
            }
        }
        self.changed.notify_all();
        Ok(())
    }
}

impl ActivityTicket {
    pub fn id(&self) -> &str {
        &self.id
    }

    pub(super) fn set_paused(&self, pause: bool) -> Result<ActivityState> {
        self.queue.control(
            &self.id,
            if pause {
                ActivityAction::Pause
            } else {
                ActivityAction::Resume
            },
        )?;
        let mut entries = self.queue.entries.lock().map_err(|_| stale())?;
        // A resume may reclaim a vacant slot immediately. Pause acknowledgement
        // must come from the worker, never from this IPC thread.
        if !pause {
            return self.claim(&mut entries);
        }
        Ok(entries
            .iter()
            .find(|e| e.id == self.id)
            .ok_or_else(stale)?
            .state())
    }

    pub(super) fn enable(&self) -> Result<()> {
        let mut entries = self.queue.entries.lock().map_err(|_| stale())?;
        entries
            .iter_mut()
            .find(|e| e.id == self.id)
            .ok_or_else(stale)?
            .ready = true;
        self.queue.changed.notify_all();
        Ok(())
    }

    // Only the owner can acknowledge a pause. Never release a worker halfway
    // through a decoder call, catalog transaction or inspection read.
    fn claim(&self, entries: &mut [Entry]) -> Result<ActivityState> {
        let i = entries
            .iter()
            .position(|e| e.id == self.id)
            .ok_or_else(stale)?;
        if entries[i].running && entries[i].paused {
            entries[i].running = false;
            self.queue.changed.notify_all();
        }
        if !entries.iter().any(|e| e.running)
            && entries
                .iter()
                .position(|e| !e.paused && e.eligible(entries))
                == Some(i)
        {
            entries[i].running = true;
            entries[i].started = true;
        }
        Ok(entries[i].state())
    }

    pub fn try_turn(&self) -> Result<ActivityState> {
        let mut entries = self.queue.entries.lock().map_err(|_| stale())?;
        self.claim(&mut entries)
    }

    pub(super) fn wait(&self, cancel: &AtomicBool) -> Result<()> {
        let mut entries = self.queue.entries.lock().map_err(|_| stale())?;
        while !cancel.load(Ordering::Acquire) && self.claim(&mut entries)? != ActivityState::Running
        {
            // Cancellation is an existing, independent atomic flag.
            entries = self
                .queue
                .changed
                .wait_timeout(entries, Duration::from_millis(100))
                .map_err(|_| stale())?
                .0;
        }
        Ok(())
    }
}

impl Drop for ActivityTicket {
    fn drop(&mut self) {
        if let Ok(mut entries) = self.queue.entries.lock() {
            entries.retain(|e| e.id != self.id);
            self.queue.changed.notify_all();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use ActivityAction::*;
    use ActivityState::*;

    #[test]
    fn safe_handoff_and_priority_never_preempt_a_running_task() {
        let queue = Arc::new(ActivityQueue::default());
        let scan = queue.reserve("scan".into(), true).unwrap();
        let preview = queue.reserve("preview".into(), false).unwrap();
        let faces = queue.reserve("faces".into(), true).unwrap();
        let check = queue.reserve("check".into(), true).unwrap();
        assert_eq!(faces.try_turn().unwrap(), Queued);
        assert_eq!(scan.try_turn().unwrap(), Running);
        queue.control("scan", Pause).unwrap();
        assert_eq!(queue.snapshot().unwrap()[0].state, PauseRequested);
        assert_eq!(faces.try_turn().unwrap(), Queued);
        assert!(queue.control("scan", MoveDown).is_err());
        queue.control("check", MoveUp).unwrap();
        assert_eq!(scan.try_turn().unwrap(), Paused);
        assert_eq!(check.try_turn().unwrap(), Running);
        queue.control("scan", Resume).unwrap();
        assert_eq!(scan.try_turn().unwrap(), Queued);
        drop(check);
        assert_eq!(scan.try_turn().unwrap(), Running);
        queue.control("preview", MoveDown).unwrap();
        preview.enable().unwrap();
        drop(scan);
        assert_eq!(preview.try_turn().unwrap(), Queued);
        assert_eq!(faces.try_turn().unwrap(), Running);
        drop(faces);
        assert_eq!(preview.try_turn().unwrap(), Running);
    }

    #[test]
    fn paused_inspection_holds_only_its_catalog_record() {
        let queue = Arc::new(ActivityQueue::default());
        let check = queue.reserve_inspection("integrity".into()).unwrap();
        assert_eq!(check.try_turn().unwrap(), Running);
        let next = queue.reserve_inspection("storage".into()).unwrap();
        let faces = queue.reserve("faces".into(), true).unwrap();
        queue.control("integrity", Pause).unwrap();
        assert_eq!(check.try_turn().unwrap(), Paused);
        assert_eq!(next.try_turn().unwrap(), Queued);
        assert_eq!(faces.try_turn().unwrap(), Running);
        drop(faces);
        queue.control("integrity", Resume).unwrap();
        assert_eq!(check.try_turn().unwrap(), Running);
        drop(check);
        assert_eq!(next.try_turn().unwrap(), Running);
    }

    #[test]
    fn canceled_waiters_and_paused_pending_previews_do_not_block_followers() {
        let queue = Arc::new(ActivityQueue::default());
        let preview = queue.reserve("preview".into(), false).unwrap();
        queue.control("preview", Pause).unwrap();
        preview.enable().unwrap();
        let canceled = queue.reserve("canceled".into(), true).unwrap();
        canceled.wait(&AtomicBool::new(true)).unwrap();
        drop(canceled);
        let next = queue.reserve("next".into(), true).unwrap();
        assert_eq!(next.try_turn().unwrap(), Running);
        assert_eq!(preview.try_turn().unwrap(), Paused);
        assert!(queue.control("canceled", Resume).is_err());
    }
}
