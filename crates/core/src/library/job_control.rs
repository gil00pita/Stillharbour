use crate::{
    catalog::Catalog,
    domain::{AppError, ErrorCode, Result},
};
use std::sync::{
    Mutex,
    atomic::{AtomicBool, Ordering},
};

pub(super) fn format_remaining(seconds: u64) -> String {
    if seconds < 60 {
        return "Less than a minute remaining".into();
    }
    // Round once before splitting so 59 minutes and 59 seconds reads as an hour.
    let total_minutes = seconds.div_ceil(60);
    let (hours, minutes) = (total_minutes / 60, total_minutes % 60);
    let hour_unit = if hours == 1 { "hour" } else { "hours" };
    let minute_unit = if minutes == 1 { "minute" } else { "minutes" };
    match (hours, minutes) {
        (0, _) => format!("About {minutes} {minute_unit} remaining"),
        (_, 0) => format!("About {hours} {hour_unit} remaining"),
        _ => format!("About {hours} {hour_unit} and {minutes} {minute_unit} remaining"),
    }
}

use super::{activity::ActivityTicket, model::ActivityState};

pub(crate) struct PauseControl {
    ticket: ActivityTicket,
    reported: Mutex<ActivityState>,
}

#[cfg(test)]
impl Default for PauseControl {
    fn default() -> Self {
        let queue = std::sync::Arc::new(super::activity::ActivityQueue::default());
        let ticket = queue.reserve("fixture".into(), true).unwrap();
        ticket.try_turn().unwrap();
        Self::new(ticket, ActivityState::Running)
    }
}

impl PauseControl {
    pub(super) fn new(ticket: ActivityTicket, initial: ActivityState) -> Self {
        Self {
            ticket,
            reported: Mutex::new(initial),
        }
    }

    pub(super) fn request(&self, catalog: &Catalog, id: &str, pause: bool) -> Result<()> {
        let mut reported = self.reported.lock().map_err(|_| lock_error())?;
        let next = self.ticket.set_paused(pause)?;
        publish(catalog, id, &mut reported, next)
    }
}

fn publish(
    catalog: &Catalog,
    id: &str,
    reported: &mut ActivityState,
    next: ActivityState,
) -> Result<()> {
    if *reported == next {
        return Ok(());
    }
    let (value, message) = match next {
        ActivityState::Paused => ("paused", "Paused. Completed work retained."),
        ActivityState::PauseRequested => ("pause_requested", "Pausing at the next safe boundary"),
        ActivityState::Running => ("running", "Resuming work"),
        ActivityState::Queued => ("queued", "Waiting for the next turn"),
    };
    state(catalog, id, value, message)?;
    *reported = next;
    Ok(())
}

fn lock_error() -> AppError {
    AppError::new(ErrorCode::WorkerFailed, "Job control is unavailable.")
}

pub(super) fn boundary(
    catalog: &Catalog,
    id: &str,
    paused: &PauseControl,
    canceled: &AtomicBool,
) -> Result<()> {
    while !canceled.load(Ordering::Acquire) {
        {
            let mut reported = paused.reported.lock().map_err(|_| lock_error())?;
            let next = paused.ticket.try_turn()?;
            publish(catalog, id, &mut reported, next)?;
            if next == ActivityState::Running {
                break;
            }
        }
        paused.ticket.wait(canceled)?;
    }
    Ok(())
}

pub(super) fn state(catalog: &Catalog, id: &str, state: &str, message: &str) -> Result<()> {
    let (id, state, message) = (id.to_owned(), state.to_owned(), message.to_owned());
    catalog.call(move |db| {
        db.execute("UPDATE scans SET state=?,message=? WHERE id=? AND state IN ('queued','running','pause_requested','paused')", rusqlite::params![state,message,id])?;
        Ok(())
    })
}

#[cfg(test)]
mod tests {
    use super::format_remaining;

    #[test]
    fn estimates_use_whole_hours_and_the_remaining_minutes() {
        for (seconds, expected) in [
            (59, "Less than a minute remaining"),
            (60, "About 1 minute remaining"),
            (61, "About 2 minutes remaining"),
            (59 * 60, "About 59 minutes remaining"),
            (3599, "About 1 hour remaining"),
            (3600, "About 1 hour remaining"),
            (3601, "About 1 hour and 1 minute remaining"),
            (7200, "About 2 hours remaining"),
            (7260, "About 2 hours and 1 minute remaining"),
            (355 * 60, "About 5 hours and 55 minutes remaining"),
        ] {
            assert_eq!(format_remaining(seconds), expected, "{seconds} seconds");
        }
    }
}
