//! Compare bounded batches of native observations. Only the authoritative walk
//! can acknowledge unchanged entries or reconcile absence.
use super::*;
use rusqlite::{OptionalExtension, params};

pub(in crate::library) struct Stamp {
    pub path: PathBuf,
    pub revision: String,
}

#[derive(Default)]
pub(super) struct Comparison {
    pub changed: Vec<Stamp>,
    pub present: u64,
}

// A matching path alone is insufficient. Keep legacy metadata upgrades, file
// replacements and newly supported formats on the normal discovery path.
pub(super) fn compare(
    catalog: &Catalog,
    root: &RootRecord,
    batch: Vec<Stamp>,
    scan: Option<String>,
) -> Result<Comparison> {
    let root_id = root.view.id.clone();
    let filter = root.view.filter.clone();
    catalog.call(move |db| {
        let tx = db.transaction()?;
        let mut result = Comparison::default();
        {
            let mut find = tx.prepare_cached(&format!(
                "SELECT id, presence, is_media, metadata_state, date,
                   CASE WHEN ?4 THEN {} ELSE 0 END
                 FROM assets WHERE root_id=?1 AND relative_native=?2 AND revision=?5",
                store::LEGACY_WINDOWS_METADATA
            ))?;
            let mut seen = tx.prepare_cached("UPDATE assets SET seen_scan=? WHERE id=?")?;
            for stamp in batch {
                let row = find
                    .query_row(
                        params![
                            root_id,
                            native::encode_path(&stamp.path),
                            cfg!(feature = "ffmpeg-probe"),
                            cfg!(windows),
                            stamp.revision
                        ],
                        |r| {
                            Ok((
                                r.get::<_, String>(0)?,
                                r.get::<_, String>(1)?,
                                r.get::<_, bool>(2)?,
                                r.get::<_, String>(3)?,
                                r.get::<_, String>(4)?,
                                r.get::<_, bool>(5)?,
                            ))
                        },
                    )
                    .optional()?;
                if let Some((id, presence, media, state, date, legacy)) = row {
                    let ext = stamp
                        .path
                        .extension()
                        .unwrap_or_default()
                        .to_string_lossy()
                        .to_ascii_lowercase();
                    let excluded = presence == "excluded"
                        && date.get(..10).is_some_and(|day| {
                            filter
                                .from_date
                                .as_deref()
                                .is_some_and(|from| !from.is_empty() && day < from)
                                || filter
                                    .through_date
                                    .as_deref()
                                    .is_some_and(|to| !to.is_empty() && day > to)
                        });
                    if (presence == "present" || excluded)
                        && !legacy
                        && (if media {
                            state != "pending"
                        } else {
                            !is_media_extension(&ext)
                        })
                    {
                        if let Some(job) = &scan {
                            seen.execute(params![job, id])?;
                        }
                        result.present += u64::from(!excluded);
                        continue;
                    }
                }
                result.changed.push(stamp);
            }
        }
        tx.commit()?;
        Ok(result)
    })
}

impl ScanContext {
    pub(super) fn observe(
        &mut self,
        stamp: Stamp,
        runtime: &tokio::runtime::Runtime,
    ) -> Result<()> {
        self.observed.push(stamp);
        if self.observed.len() >= 128 {
            self.flush_observed(runtime)?;
        }
        Ok(())
    }

    pub(super) fn flush_observed(&mut self, runtime: &tokio::runtime::Runtime) -> Result<()> {
        if self.observed.is_empty() || self.canceled.load(Ordering::Relaxed) {
            return Ok(());
        }
        let changes = compare(
            &self.catalog,
            &self.root,
            std::mem::take(&mut self.observed),
            Some(self.job.id.clone()),
        )?;
        for stamp in changes.changed {
            self.boundary()?;
            if self.canceled.load(Ordering::Relaxed) {
                break;
            }
            let result = (|| {
                let file = native::open_asset(
                    &self.root.path,
                    &self.root.identity,
                    &self.root.volume,
                    &stamp.path,
                )?;
                discover_file(file, &stamp.path, Some(&stamp.revision))
            })();
            match result {
                Ok(entry) => {
                    self.batch.push(entry);
                    self.discovered = self.discovered.saturating_add(1);
                    if self.batch.len() >= 32 {
                        self.flush(runtime)?;
                    }
                }
                Err(error) => {
                    self.processed_files = self.processed_files.saturating_add(1);
                    self.issue(&stamp.path, error)?;
                    store::uncertain(
                        &self.catalog,
                        self.root.view.id.clone(),
                        stamp.path,
                        self.job.id.clone(),
                    )?;
                }
            }
        }
        Ok(())
    }
}
