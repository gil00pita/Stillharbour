use stillharbour_core::{
    domain::{AppError, ErrorCode, Result},
    jobs::JobPermit,
    library::{
        Library,
        activity::ActivityTicket,
        model::{ActivityState, LibraryResponse, PeopleCheckpoint},
    },
};

/// Owned by the open catalog, outside the WebView. Writes append only the
/// current photo's detections so a long scan never resends the whole batch.
#[derive(Default)]
pub struct Scan {
    checkpoint: Option<Box<PeopleCheckpoint>>,
    slot: Option<(ActivityTicket, JobPermit)>,
}

impl Scan {
    pub fn begin(&mut self, library: &Library) -> Result<LibraryResponse> {
        if self.slot.is_some() {
            return Err(AppError::new(
                ErrorCode::Busy,
                "A face scan is already running.",
            ));
        }
        let slot = library.reserve_people_scan()?;
        let response = Self::turn(&slot.0)?;
        self.slot = Some(slot);
        Ok(response)
    }

    fn turn(ticket: &ActivityTicket) -> Result<LibraryResponse> {
        let id = ticket.id().to_owned();
        Ok(if ticket.try_turn()? == ActivityState::Running {
            LibraryResponse::PeopleScanSlot(Some(id))
        } else {
            LibraryResponse::PeopleScanWaiting(id)
        })
    }

    pub fn poll(&self, id: &str) -> Result<LibraryResponse> {
        let (ticket, _) = self
            .slot
            .as_ref()
            .filter(|(ticket, _)| ticket.id() == id)
            .ok_or_else(|| AppError::new(ErrorCode::Conflict, "The face scan has stopped."))?;
        Self::turn(ticket)
    }

    pub fn checkpoint_response(&self) -> Result<LibraryResponse> {
        if let Some((ticket, _)) = &self.slot
            && ticket.try_turn()? != ActivityState::Running
        {
            return Ok(LibraryResponse::PeopleScanWaiting(ticket.id().to_owned()));
        }
        Ok(LibraryResponse::Done)
    }

    pub fn end(&mut self, id: &str) {
        if self
            .slot
            .as_ref()
            .is_some_and(|(owner, _)| owner.id() == id)
        {
            self.slot = None;
        }
    }

    // A replaced WebView loses its worker and cannot run its JS cleanup.
    // Keep the checkpoint so the next document can offer explicit resume.
    pub fn page_loading(&mut self) {
        self.slot = None;
    }

    pub fn snapshot(&self) -> Option<Box<PeopleCheckpoint>> {
        self.checkpoint.clone()
    }

    pub fn update(&mut self, checkpoint: Option<Box<PeopleCheckpoint>>) -> Result<()> {
        let Some(mut next) = checkpoint else {
            self.checkpoint = None;
            return Ok(());
        };
        if next.root_id.as_ref().is_some_and(|id| id.len() > 128)
            || next.cursor.as_ref().is_some_and(|value| value.len() > 8192)
            || next.processed.len() > 32
            || next.processed.iter().any(|id| id.len() > 128)
            || next.detections.len() > 16
            || next.detections.iter().any(|face| {
                face.id.len() > 128
                    || face.revision.len() > 512
                    || face.group >= 5000
                    || face.region.iter().any(|v| !v.is_finite() || v.abs() > 2.0)
                    || face.region[2] <= 0.0
                    || face.region[3] <= 0.0
            })
        {
            return Err(AppError::new(
                ErrorCode::InvalidInput,
                "Invalid face scan checkpoint.",
            ));
        }
        let previous = self.checkpoint.as_mut();
        if next.checked != previous.as_ref().map_or(1, |p| p.checked.saturating_add(1))
            || previous.as_ref().is_some_and(|p| {
                p.root_id != next.root_id
                    || p.offset != next.offset
                    || p.detections.len() + next.detections.len() > 5000
            })
        {
            return Err(AppError::new(ErrorCode::Conflict, "The face scan changed."));
        }
        if let Some(previous) = previous {
            previous.detections.append(&mut next.detections);
            next.detections = std::mem::take(&mut previous.detections);
        }
        self.checkpoint = Some(next);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use stillharbour_core::library::model::PeopleDetection;

    fn step(checked: u32) -> Box<PeopleCheckpoint> {
        Box::new(PeopleCheckpoint {
            root_id: None,
            cursor: None,
            processed: vec![checked.to_string()],
            offset: 0,
            checked,
            total: 3,
            scanned: checked,
            skipped: 0,
            omitted: 0,
            detections: vec![PeopleDetection {
                id: checked.to_string(),
                revision: "revision".into(),
                rotation_version: 0,
                group: 0,
                region: [0.2, 0.3, 0.4, 0.4],
            }],
        })
    }

    #[test]
    fn reload_releases_only_the_old_worker_and_keeps_recovery() {
        let gate = stillharbour_core::jobs::JobScheduler::new(1).unwrap();
        let mut scan = Scan::default();
        scan.update(Some(step(1))).unwrap();
        let queue =
            std::sync::Arc::new(stillharbour_core::library::activity::ActivityQueue::default());
        scan.slot = Some((
            queue.reserve("old".into(), true).unwrap(),
            gate.try_start().unwrap(),
        ));
        scan.page_loading();
        assert_eq!(scan.snapshot().unwrap().checked, 1);
        scan.slot = Some((
            queue.reserve("new".into(), true).unwrap(),
            gate.try_start().unwrap(),
        ));
        assert!(scan.poll("old").is_err());
        assert!(matches!(
            scan.poll("new").unwrap(),
            LibraryResponse::PeopleScanSlot(Some(_))
        ));
        scan.end("old");
        assert!(gate.try_start().is_err());
        scan.end("new");
        assert!(gate.try_start().is_ok());
    }

    #[test]
    fn keeps_only_valid_sequential_detections_until_cleared() {
        let mut scan = Scan::default();
        scan.update(Some(step(1))).unwrap();
        assert!(scan.update(Some(step(1))).is_err());
        let mut oversized = step(2);
        oversized.processed.resize(33, String::new());
        assert!(scan.update(Some(oversized)).is_err());
        scan.update(Some(step(2))).unwrap();
        assert_eq!(scan.snapshot().unwrap().detections.len(), 2);
        scan.update(None).unwrap();
        assert!(scan.snapshot().is_none());
        assert!(scan.update(Some(step(3))).is_err());
    }
}
