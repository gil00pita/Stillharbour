//! Local catalog reset. No recursive removal or original-file access.
use super::*;
use crate::catalog_restore::activation::{StartupSelection, library_home};
use crate::library::organization_protection::unfinished_jobs;
use rusqlite::{
    Connection,
    backup::{Backup, StepResult},
};

fn changed() -> AppError {
    AppError::new(
        ErrorCode::Conflict,
        "The library changed. Reopen Stillharbour and review the reset again.",
    )
}

fn check(db: &Connection, id: &str, revision: &str) -> Result<()> {
    let (current, version): (String, String) = db.query_row(
        "SELECT uuid,CAST(revision AS TEXT) FROM catalog_identity CROSS JOIN library_state",
        [],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    if id != current || revision != version {
        return Err(changed());
    }
    let needs_recovery: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM operation_jobs WHERE state NOT IN ('prepared','completed_verified'))
          OR EXISTS(SELECT 1 FROM original_operation_jobs WHERE state != 'completed_verified')",
        [],
        |row| row.get(0),
    )?;
    if needs_recovery {
        return Err(AppError::new(
            ErrorCode::Busy,
            "Finish file operations and resolve any recovery work before clearing app data.",
        ));
    }
    if unfinished_jobs(db, true)? || unfinished_jobs(db, false)? {
        return Err(AppError::new(
            ErrorCode::Busy,
            "Finish backup or sync recovery before clearing app data.",
        ));
    }
    Ok(())
}

impl Library {
    pub fn review_app_reset(&self, id: String, revision: String) -> Result<(u32, u32)> {
        if !self.scan_idle() || !self.backup_shutdown_ready()? {
            return Err(AppError::new(
                ErrorCode::Busy,
                "Wait for scanning, backup and sync to finish before clearing app data.",
            ));
        }
        self.catalog.call(move |db| {
            check(db, &id, &revision)?;
            Ok(db.query_row(
                "SELECT (SELECT count(*) FROM roots), (SELECT count(*) FROM assets WHERE is_media=1)",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )?)
        })
    }

    /// The native shell must hold closed RPC admission and explicit consent.
    /// Keep the selected catalog file and OS binding, replacing its contents
    /// atomically through SQLite with our compiled empty schema.
    pub fn reset_app_data(
        &self,
        bootstrap: &Path,
        selection: &StartupSelection,
        id: String,
        revision: String,
    ) -> Result<()> {
        selection.revalidate()?;
        if selection.path != self.catalog.native_path() {
            return Err(changed());
        }
        let data = &self.options.data_directory;
        let private = library_home::ResetFiles::review(bootstrap, data)?;
        let _work = self.drain_for_maintenance(false)?;
        self.review_app_reset(id.clone(), revision.clone())?;
        selection.revalidate()?;
        let mut after = String::new();
        loop {
            let keys = store::cache_keys(&self.catalog, None, after.clone())?;
            let Some(last) = keys.last() else {
                break;
            };
            for key in &keys {
                self.cache_cleanup.remove(key)?;
            }
            after = last.clone();
        }
        self.cache_cleanup.sync()?;
        selection.revalidate()?;
        self.catalog.cached(move |db, cache| {
            check(db, &id, &revision)?;
            let mut empty = Connection::open_in_memory()?;
            crate::catalog::initialize_portable(&mut empty, &id)?;
            let backup = Backup::new(&empty, db)?;
            if !matches!(backup.step(-1)?, StepResult::Done) {
                return Err(AppError::new(
                    ErrorCode::Busy,
                    "The catalog is busy. Close and reopen Stillharbour before trying again.",
                ));
            }
            drop(backup);
            *cache = Default::default();
            db.pragma_update(None, "query_only", true)?;
            Ok(())
        })?;
        private.clear()
    }
}
