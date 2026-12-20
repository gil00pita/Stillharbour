use crate::{
    catalog::Catalog,
    domain::{AppError, ErrorCode, Result},
};
use std::sync::{
    Condvar, Mutex,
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

#[derive(Default)]
pub(crate) struct PauseControl {
    requested: Mutex<bool>,
    changed: Condvar,
}
impl PauseControl {
    pub(super) fn request(&self, catalog: &Catalog, id: &str, pause: bool) -> Result<()> {
        let mut requested = self.requested.lock().map_err(|_| lock_error())?;
        state(
            catalog,
            id,
            if pause { "pause_requested" } else { "running" },
            if pause {
                "Pausing at the next safe boundary"
            } else {
                "Resuming work"
            },
        )?;
        *requested = pause;
        self.changed.notify_all();
        Ok(())
    }
}
fn lock_error() -> AppError {
    AppError::new(ErrorCode::WorkerFailed, "Job control is unavailable.")
}

/// Acknowledgement and requests share a lock so rapid resume/pause cannot lose a request.
/// Cancellation has priority and wakes a waiting worker within one bounded timeout.
pub(super) fn boundary(
    catalog: &Catalog,
    id: &str,
    paused: &PauseControl,
    canceled: &AtomicBool,
) -> Result<()> {
    let mut requested = paused.requested.lock().map_err(|_| lock_error())?;
    if !*requested || canceled.load(Ordering::Acquire) {
        return Ok(());
    }
    state(catalog, id, "paused", "Paused; completed work retained")?;
    while *requested && !canceled.load(Ordering::Acquire) {
        let (next, timeout) = paused
            .changed
            .wait_timeout(requested, std::time::Duration::from_millis(100))
            .map_err(|_| lock_error())?;
        requested = next;
        if !timeout.timed_out() && *requested && !canceled.load(Ordering::Acquire) {
            state(catalog, id, "paused", "Paused; completed work retained")?;
        }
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
