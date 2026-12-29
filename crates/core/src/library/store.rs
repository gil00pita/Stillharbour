//! All library SQL executes on the existing bounded catalog actor.
use super::{
    filters::{decimal, invalid, validate_date},
    model::*,
    native,
    read_cache::{ReadCache, Summary},
};
use crate::performance::{Endpoint, Metric, Span};
use crate::{
    catalog::Catalog,
    domain::{AppError, ErrorCode, Result},
    filesystem::FileIdentity,
};
use rusqlite::{Connection, OptionalExtension, Row, params, params_from_iter, types::Value};
use std::path::{Path, PathBuf};

mod people;
mod people_cache;
pub(super) use people::{merge_people, save_person};
pub(super) use people_cache::{cache_hits, cache_page, cache_photo, clear_cache};

// Return only display fields. Derive one flag inside SQLite from retained EXIF;
// never send raw metadata or native path blobs through the page/neighbor reader.
// Legacy rows contain sensor dimensions, while preview-only rows may already
// contain oriented dimensions. Require an exact match before transposing.
pub(super) const ASSET_COLUMNS: &str = "id,root_id,name,relative_path,folder,extension,detected_format,bytes,date,date_source,raw_date,offset,modified_at,born_at,added_at,revision,presence,width,height,camera,metadata_state,metadata_error,preview_state,preview_error,favorite,rating,tags,
CASE WHEN json_valid(raw_metadata) THEN
    json_extract(raw_metadata,'$[0].Orientation') IN (5,6,7,8,'5','6','7','8')
    AND width>0 AND height>0
    AND json_extract(raw_metadata,'$[0].ImageWidth') IN (width,CAST(width AS TEXT))
    AND json_extract(raw_metadata,'$[0].ImageHeight') IN (height,CAST(height AS TEXT))
ELSE 0 END AS display_transposed,
(SELECT json_array(version,turns,source_revision=revision) FROM photo_rotations
 WHERE asset_id=id ORDER BY version DESC LIMIT 1) AS rotation";

pub fn now() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}
pub(crate) fn migrate(db: &mut Connection) -> Result<()> {
    migrate_to(db, crate::catalog::SCHEMA_VERSION, true)
}

pub(crate) fn migrate_through(db: &mut Connection, target: u32) -> Result<()> {
    migrate_to(db, target, false)
}

fn migrate_to(db: &mut Connection, target: u32, _test_boundaries: bool) -> Result<()> {
    let current: u32 = db.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    if !(1..=crate::catalog::SCHEMA_VERSION).contains(&target) || current > target {
        return Err(invalid("Unsupported compiled catalog migration target."));
    }
    let tx = db.transaction()?;
    if current < 2 && target >= 2 {
        tx.execute_batch(r#"
    CREATE TABLE roots (
      id TEXT PRIMARY KEY, label TEXT NOT NULL, native_path BLOB NOT NULL, display_path TEXT NOT NULL,
      mode TEXT NOT NULL CHECK(mode IN ('referenced','managed')), is_base INTEGER NOT NULL,
      platform TEXT NOT NULL, volume TEXT NOT NULL, device TEXT NOT NULL, inode TEXT NOT NULL,
      availability TEXT NOT NULL, filter TEXT NOT NULL, last_scan TEXT, file_count INTEGER NOT NULL DEFAULT 0
    );
    CREATE UNIQUE INDEX one_base_root ON roots(is_base) WHERE is_base=1;
    CREATE TABLE assets (
      sequence INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, root_id TEXT NOT NULL REFERENCES roots(id),
      relative_native BLOB NOT NULL, relative_path TEXT NOT NULL, folder_native BLOB NOT NULL,
      folder TEXT NOT NULL, name TEXT NOT NULL, stem TEXT NOT NULL, extension TEXT NOT NULL,
      native_file TEXT NOT NULL, bytes INTEGER NOT NULL CHECK(bytes>=0), revision TEXT NOT NULL,
      modified_at TEXT, born_at TEXT, added_at TEXT NOT NULL, date TEXT NOT NULL, date_source TEXT NOT NULL,
      raw_date TEXT, offset TEXT, detected_format TEXT, width INTEGER, height INTEGER, camera TEXT,
      raw_metadata TEXT, content_digest TEXT, metadata_state TEXT NOT NULL, metadata_error TEXT,
      preview_state TEXT NOT NULL, preview_error TEXT, presence TEXT NOT NULL,
      is_media INTEGER NOT NULL, seen_scan TEXT NOT NULL,
      favorite INTEGER NOT NULL DEFAULT 0 CHECK(favorite IN (0,1)), rating INTEGER NOT NULL DEFAULT 0 CHECK(rating BETWEEN 0 AND 5),
      tags TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(tags)), UNIQUE(root_id,relative_native)
    );
    CREATE TRIGGER media_count_insert AFTER INSERT ON assets WHEN NEW.is_media=1 AND NEW.presence NOT IN ('excluded','missing') BEGIN
      UPDATE roots SET file_count=file_count+1 WHERE id=NEW.root_id;
    END;
    CREATE TRIGGER media_count_update AFTER UPDATE OF presence,is_media,root_id ON assets BEGIN
      UPDATE roots SET file_count=file_count-(OLD.is_media=1 AND OLD.presence NOT IN ('excluded','missing')) WHERE id=OLD.root_id;
      UPDATE roots SET file_count=file_count+(NEW.is_media=1 AND NEW.presence NOT IN ('excluded','missing')) WHERE id=NEW.root_id;
    END;
    CREATE TRIGGER media_count_delete AFTER DELETE ON assets WHEN OLD.is_media=1 AND OLD.presence NOT IN ('excluded','missing') BEGIN
      UPDATE roots SET file_count=file_count-1 WHERE id=OLD.root_id;
    END;
    CREATE INDEX assets_timeline ON assets(date DESC,id DESC) WHERE is_media=1;
    CREATE INDEX assets_root_timeline ON assets(root_id,date DESC,id DESC) WHERE is_media=1;
    CREATE INDEX assets_visible_timeline ON assets(date DESC,id DESC) WHERE is_media=1 AND presence NOT IN ('excluded','missing');
    CREATE INDEX assets_added ON assets(added_at DESC,id DESC) WHERE is_media=1;
    CREATE INDEX assets_modified ON assets(coalesce(modified_at,'') DESC,id DESC) WHERE is_media=1;
    CREATE INDEX assets_name ON assets(name,id);
    CREATE INDEX assets_size ON assets(bytes DESC,id DESC);
    CREATE INDEX assets_directory ON assets(root_id,folder_native);
    CREATE TABLE directories(root_id TEXT NOT NULL REFERENCES roots(id), native_path BLOB NOT NULL,parent_native BLOB,
      seen_scan TEXT NOT NULL,state TEXT NOT NULL,PRIMARY KEY(root_id,native_path));
    CREATE TABLE scans(id TEXT PRIMARY KEY,root_id TEXT NOT NULL REFERENCES roots(id),state TEXT NOT NULL,
      discovered INTEGER NOT NULL DEFAULT 0,indexed INTEGER NOT NULL DEFAULT 0,skipped INTEGER NOT NULL DEFAULT 0,
      errors INTEGER NOT NULL DEFAULT 0,message TEXT NOT NULL,started_at TEXT NOT NULL);
    CREATE INDEX scans_root ON scans(root_id,started_at DESC);
    CREATE TABLE scan_issues(sequence INTEGER PRIMARY KEY,job_id TEXT NOT NULL REFERENCES scans(id),
      relative_path TEXT NOT NULL,code TEXT NOT NULL,message TEXT NOT NULL);
    CREATE TABLE library_state(singleton INTEGER PRIMARY KEY CHECK(singleton=1),revision INTEGER NOT NULL);
    INSERT INTO library_state VALUES(1,0);
    CREATE TABLE selections(id TEXT PRIMARY KEY,created_at TEXT NOT NULL,revision TEXT NOT NULL);
    CREATE TABLE selection_members(selection_id TEXT NOT NULL REFERENCES selections(id) ON DELETE CASCADE,
      asset_id TEXT NOT NULL REFERENCES assets(id),PRIMARY KEY(selection_id,asset_id));
    CREATE TABLE thumbnail_cache(key TEXT PRIMARY KEY,asset_id TEXT NOT NULL REFERENCES assets(id),revision TEXT NOT NULL,
      edge INTEGER NOT NULL,bytes INTEGER NOT NULL,last_used TEXT NOT NULL);
    PRAGMA user_version=2;
    "#)?;
    }
    if current < 3 && target >= 3 {
        super::operation_store::migrate(&tx)?;
        tx.pragma_update(None, "user_version", 3)?;
    }
    // Both branches used version 4 independently. The scan-controls branch
    // contains progress columns instead of the journal indexes. Adopt that
    // known shape without dropping its counters or operation history.
    let progress_columns: u32 = if current >= 2 {
        tx.query_row("SELECT count(*) FROM pragma_table_info('scans') WHERE name IN ('total_files','processed_files')", [], |row| row.get(0))?
    } else {
        0
    };
    if target >= 4 && (current < 4 || (current == 4 && progress_columns == 2)) {
        tx.execute_batch("CREATE INDEX operation_journal_scope ON operation_journal(plan_id,phase,item_id,sequence); CREATE UNIQUE INDEX operation_copy_stream ON operation_journal(plan_id,item_id) WHERE phase='copy_execution_plan_v1';")?;
        tx.pragma_update(None, "user_version", 4)?;
    }
    if current < 5 && target >= 5 {
        super::operation_jobs::migrate(&tx)?;
        tx.pragma_update(None, "user_version", 5)?;
    }
    if current < 6 && target >= 6 {
        super::operation_store::migrate_effects(&tx)?;
        tx.pragma_update(None, "user_version", 6)?;
    }
    if current < 7 && target >= 7 {
        super::original_jobs::migrate(&tx)?;
        tx.pragma_update(None, "user_version", 7)?;
    }
    if current < 8 && target >= 8 {
        super::import_destination::migrate(&tx)?;
        tx.pragma_update(None, "user_version", 8)?;
    }
    if current < 9 && target >= 9 {
        super::inspection_store::migrate(&tx)?;
        tx.pragma_update(None, "user_version", 9)?;
    }
    if current < 10 && target >= 10 {
        match progress_columns {
            0 => tx.execute_batch("ALTER TABLE scans ADD COLUMN total_files INTEGER; ALTER TABLE scans ADD COLUMN processed_files INTEGER;")?,
            2 => {},
            _ => return Err(invalid("Incomplete scan progress schema; catalog retained unchanged.")),
        }
        tx.pragma_update(None, "user_version", 10)?;
    }
    if current < 11 && target >= 11 {
        super::backup_compare::profiles::migrate(&tx)?;
        tx.pragma_update(None, "user_version", 11)?;
    }
    if current < 12 && target >= 12 {
        super::backup_compare::history::migrate(&tx)?;
        tx.pragma_update(None, "user_version", 12)?;
    }
    if current < 13 && target >= 13 {
        super::backup_store::migrate(&tx)?;
        super::snapshots::migrate(&tx)?;
        tx.pragma_update(None, "user_version", 13)?;
    }
    if current < 14 && target >= 14 {
        super::geography::migrate(&tx)?;
        tx.pragma_update(None, "user_version", 14)?;
    }
    if current < 15 && target >= 15 {
        super::geography::migrate_jsonq(&tx)?;
        tx.pragma_update(None, "user_version", 15)?;
    }
    if current < 16 && target >= 16 {
        super::catalog_metadata::migrate(&tx)?;
        tx.pragma_update(None, "user_version", 16)?;
    }
    if current < 17 && target >= 17 {
        super::catalog_metadata::migrate_completion(&tx)?;
        tx.pragma_update(None, "user_version", 17)?;
    }
    if current < 18 && target >= 18 {
        super::catalog_metadata::migrate_rotations(&tx)?;
        tx.pragma_update(None, "user_version", 18)?;
    }
    if current < 19 && target >= 19 {
        people::migrate(&tx)?;
        tx.pragma_update(None, "user_version", 19)?;
    }
    if current < 20 && target >= 20 {
        people_cache::migrate(&tx)?;
        tx.pragma_update(None, "user_version", 20)?;
    }
    if current < 21 && target >= 21 {
        // Startup has already verified the complete v20 layout. One branch shipped
        // the corrections tables first, the other the derived People cache.
        if current == 20 && tx.table_exists(None, "photo_corrections")? {
            people_cache::migrate(&tx)?;
            tx.execute_batch("DROP VIEW photo_metadata_issues;")?;
            super::catalog_metadata::corrections::create_issue_view(&tx)?;
        } else {
            super::catalog_metadata::corrections::migrate(&tx)?;
        }
        tx.pragma_update(None, "user_version", 21)?;
    }
    #[cfg(test)]
    if _test_boundaries {
        crate::catalog::migration_test_exit("before_commit");
    }
    tx.commit()?;
    Ok(())
}

#[derive(Clone)]
pub struct RootRecord {
    pub view: LibraryRoot,
    pub path: PathBuf,
    pub identity: FileIdentity,
    pub volume: String,
}

fn root_row(row: &Row<'_>) -> rusqlite::Result<RootRecord> {
    let raw: Vec<u8> = row.get("native_path")?;
    let filter: String = row.get("filter")?;
    let mode: String = row.get("mode")?;
    let path = native::decode_path(&raw).map_err(|e| {
        rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Blob, Box::new(e))
    })?;
    Ok(RootRecord {
        view: LibraryRoot {
            preparing_previews: row.get("preparing_previews")?,
            id: row.get("id")?,
            label: row.get("label")?,
            display_path: row.get("display_path")?,
            mode: if mode == "managed" {
                RootMode::Managed
            } else {
                RootMode::Referenced
            },
            is_base: row.get("is_base")?,
            availability: row.get("availability")?,
            filter: serde_json::from_str(&filter).map_err(|e| {
                rusqlite::Error::FromSqlConversionFailure(
                    0,
                    rusqlite::types::Type::Text,
                    Box::new(e),
                )
            })?,
            last_scan: row.get("last_scan")?,
            file_count: row.get("file_count")?,
        },
        path,
        identity: FileIdentity {
            volume: row
                .get::<_, String>("device")?
                .parse()
                .map_err(|_| rusqlite::Error::InvalidQuery)?,
            file: row
                .get::<_, String>("inode")?
                .parse()
                .map_err(|_| rusqlite::Error::InvalidQuery)?,
            links: 1,
        },
        volume: row.get("volume")?,
    })
}
const ROOT_SQL: &str = "SELECT r.*,EXISTS(SELECT 1 FROM scans p WHERE p.id='thumbnail:initial:'||r.id AND p.state NOT IN ('completed','partial')) AS preparing_previews FROM roots r";
pub fn roots(catalog: &Catalog) -> Result<Vec<RootRecord>> {
    catalog.call(|db| {
        Ok(db
            .prepare(&format!("{ROOT_SQL} ORDER BY is_base DESC,label,id"))?
            .query_map([], root_row)?
            .collect::<rusqlite::Result<_>>()?)
    })
}
pub fn root(catalog: &Catalog, id: String) -> Result<RootRecord> {
    catalog.call(move |db| Ok(db.query_row(&format!("{ROOT_SQL} WHERE r.id=?"), [id], root_row)?))
}
pub fn add_root(
    catalog: &Catalog,
    path: PathBuf,
    identity: FileIdentity,
    volume: String,
    label: String,
    mode: RootMode,
    filter: ScanFilter,
) -> Result<String> {
    catalog.call(move |db| {
        let id=uuid::Uuid::new_v4().to_string();
        let base:bool=db.query_row("SELECT count(*)=0 FROM roots",[],|r|r.get(0))?;
        db.execute("INSERT INTO roots(id,label,native_path,display_path,mode,is_base,platform,volume,device,inode,availability,filter) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,'online',?11)",params![id,label,native::encode_path(&path),path.to_string_lossy(),mode_name(mode),base,std::env::consts::OS,volume,identity.volume.to_string(),identity.file.to_string(),serde_json::to_string(&filter).map_err(|e|invalid("Invalid scan filter.").caused_by(e))?])?;
        bump(db)?;Ok(id)
    })
}
fn mode_name(mode: RootMode) -> &'static str {
    if mode == RootMode::Managed {
        "managed"
    } else {
        "referenced"
    }
}
pub fn set_availability(catalog: &Catalog, id: String, state: String) -> Result<()> {
    catalog.call(move |db| {
        db.execute(
            "UPDATE roots SET availability=? WHERE id=? AND availability<>?",
            params![state, id, state],
        )?;
        Ok(())
    })
}
pub fn update_mode(catalog: &Catalog, root: RootRecord, mode: RootMode) -> Result<()> {
    catalog.call(move |db| {
        let tx = db.transaction()?;
        if tx.execute(
            "UPDATE roots SET mode=? WHERE id=? AND mode=? AND native_path=? AND device=? AND inode=? AND volume=?",
            params![mode_name(mode), root.view.id, mode_name(root.view.mode), native::encode_path(&root.path), root.identity.volume.to_string(), root.identity.file.to_string(), root.volume],
        )? != 1
        {
            return Err(invalid("Library identity or permissions changed. Review the folder again."));
        }
        // A legacy catalog may still have a hidden preference for a referenced
        // root. Neither direction of a grant change can revive an old choice.
        tx.execute("UPDATE import_destination_preference SET root_id=NULL WHERE root_id=?", [&root.view.id])?;
        bump(&tx)?;
        tx.commit()?;
        Ok(())
    })
}
pub fn relink(
    catalog: &Catalog,
    id: String,
    path: PathBuf,
    identity: FileIdentity,
    volume: String,
) -> Result<()> {
    catalog.call(move|db|{
    db.execute("UPDATE roots SET native_path=?,display_path=?,device=?,inode=?,volume=?,availability='online' WHERE id=?",params![native::encode_path(&path),path.to_string_lossy(),identity.volume.to_string(),identity.file.to_string(),volume,id])?;bump(db)
})
}

fn job_row(row: &Row<'_>) -> rusqlite::Result<ScanJob> {
    Ok(ScanJob {
        kind: Some(if row.get::<_, String>("id")?.starts_with("thumbnail:") {
            JobKind::Thumbnails
        } else {
            JobKind::Scan
        }),
        id: row.get("id")?,
        root_id: row.get("root_id")?,
        state: row.get("state")?,
        total_files: row.get("total_files")?,
        processed_files: row.get("processed_files")?,
        discovered: row.get("discovered")?,
        indexed: row.get("indexed")?,
        skipped: row.get("skipped")?,
        errors: row.get("errors")?,
        message: row.get("message")?,
        started_at: row.get("started_at")?,
    })
}
pub fn jobs(catalog: &Catalog) -> Result<Vec<ScanJob>> {
    catalog.call(|db| {
        Ok(db
            .prepare("SELECT * FROM scans ORDER BY CASE WHEN state IN ('queued','running','cancel_requested','pause_requested','paused') THEN 0 ELSE 1 END, started_at DESC LIMIT 32")?
            .query_map([], job_row)?
            .collect::<rusqlite::Result<_>>()?)
    })
}
pub fn job(catalog: &Catalog, id: String) -> Result<ScanJob> {
    catalog.call(move |db| Ok(db.query_row("SELECT * FROM scans WHERE id=?", [id], job_row)?))
}
pub fn begin_job(catalog: &Catalog, root_id: String, filter: ScanFilter) -> Result<ScanJob> {
    begin_scan(catalog, root_id, filter, true)
}
pub(super) fn begin_scan(
    catalog: &Catalog,
    root_id: String,
    filter: ScanFilter,
    retry_unavailable: bool,
) -> Result<ScanJob> {
    catalog.call(move|db|{
    let id=uuid::Uuid::new_v4().to_string();let started=now();
    let tx=db.transaction()?;
    tx.execute("INSERT OR IGNORE INTO scans(id,root_id,state,message,started_at) SELECT 'thumbnail:initial:'||id,id,'queued','Waiting for discovery to finish',? FROM roots WHERE id=? AND last_scan IS NULL",params![started,root_id])?;
    tx.execute("UPDATE roots SET filter=?,availability='scanning' WHERE id=?",params![serde_json::to_string(&filter).map_err(|e|invalid("Invalid filter.").caused_by(e))?,root_id])?;
    if retry_unavailable {
        tx.execute("UPDATE assets SET preview_state='pending',preview_error=NULL WHERE root_id=? AND preview_state='unavailable'",[&root_id])?;
    }
    tx.execute("INSERT INTO scans(id,root_id,state,message,started_at) VALUES(?,?,'running','Discovering files',?)",params![id,root_id,started])?;
    tx.commit()?;
    Ok(ScanJob{total_files:None,processed_files:None,kind:Some(JobKind::Scan),id,root_id,state:"running".into(),discovered:0,indexed:0,skipped:0,errors:0,message:"Discovering files".into(),started_at:started})
})
}
pub fn recover_jobs(catalog: &Catalog) -> Result<Vec<String>> {
    catalog.call(|db|{
    let roots=db.prepare("SELECT DISTINCT root_id FROM scans WHERE id NOT LIKE 'thumbnail:%' AND state IN ('running','cancel_requested','pause_requested','paused')")?.query_map([],|r|r.get(0))?.collect::<rusqlite::Result<Vec<String>>>()?;
    db.execute("UPDATE scans SET state='interrupted',message=CASE WHEN id LIKE 'thumbnail:%' THEN 'Thumbnail generation interrupted; cached previews retained. Generate again to resume.' ELSE 'Interrupted; inventory retained. Rescan to reconcile.' END WHERE state IN ('queued','running','cancel_requested','pause_requested','paused')",[])?;
    db.execute("UPDATE roots SET availability='unknown' WHERE availability='scanning'",[])?;Ok(roots)
})
}
/// Runtime counterpart to startup recovery. Only the service, while holding
/// the scan and thumbnail ownership locks, may identify work without an owner.
pub fn reconcile_job_owners(catalog: &Catalog, live_ids: Vec<String>) -> Result<()> {
    catalog.call(move |db| {
        let tx = db.transaction()?;
        let unfinished = tx
            .prepare("SELECT id FROM scans WHERE state IN ('queued','running','cancel_requested','pause_requested','paused')")?
            .query_map([], |row| row.get::<_, String>(0))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let mut changed = false;
        for id in unfinished {
            if !live_ids.contains(&id) {
                tx.execute(
                    "UPDATE scans SET state='interrupted',message=? WHERE id=?",
                    params![
                        if id.starts_with("thumbnail:") {
                            "Thumbnail worker is no longer available; cached previews retained. Retry to resume."
                        } else {
                            "Scan worker is no longer available; inventory retained. Retry to reconcile."
                        },
                        id
                    ],
                )?;
                changed = true;
            }
        }
        if changed {
            bump(&tx)?;
        }
        tx.commit()?;
        Ok(())
    })
}
pub fn progress(
    catalog: &Catalog,
    id: String,
    discovered: u32,
    indexed: u32,
    skipped: u32,
    errors: u32,
    message: String,
) -> Result<()> {
    catalog.call(move |db| {
        db.execute(
            "UPDATE scans SET discovered=?,indexed=?,skipped=?,errors=?,message=? WHERE id=?",
            params![discovered, indexed, skipped, errors, message, id],
        )?;
        Ok(())
    })
}
pub fn cancel_requested(catalog: &Catalog, id: String) -> Result<()> {
    catalog.call(move|db|{db.execute("UPDATE scans SET state='cancel_requested',message='Stopping at a safe read boundary' WHERE id=? AND state IN ('queued','running','pause_requested','paused')",[id])?;Ok(())})
}
pub fn issue(
    catalog: &Catalog,
    id: String,
    relative: String,
    code: String,
    message: String,
) -> Result<()> {
    catalog.call(move|db|{db.execute("INSERT INTO scan_issues(job_id,relative_path,code,message) SELECT ?1,?2,?3,?4 WHERE (SELECT count(*) FROM scan_issues WHERE job_id=?1)<200",params![id,relative,code,message])?;Ok(())})
}
fn job_detail_kind(code: &str, message: &str) -> JobDetailKind {
    match (code, message) {
        ("Excluded" | "SkippedLink", _) => JobDetailKind::Skipped,
        ("SkippedWithIssue", _) => JobDetailKind::SkippedWithIssue,
        // Earlier scans used Unsupported for both of these cases and for ordinary failures.
        ("Unsupported", "Link or nonregular file was not followed.") => JobDetailKind::Skipped,
        (
            "Unsupported",
            "A link, reparse point or cloud placeholder was not traversed or downloaded.",
        ) => JobDetailKind::SkippedWithIssue,
        _ => JobDetailKind::Issue,
    }
}

// Older versions discarded the failure reason. Explain the gap when reading
// those exact messages without reinterpreting the file or rewriting history.
fn media_issue_message(message: String, thumbnail: bool) -> String {
    match message.as_str() {
        "The metadata/preview worker could not read this file."
        | "The metadata helper could not interpret this file." => {
            if thumbnail {
                "This job did not record why the preview failed. Retry thumbnails to check the file again."
            } else {
                "This scan did not record why the metadata could not be read. Retry the scan to check the file again."
            }
        }
        "The metadata/preview worker timed out." => {
            if thumbnail {
                "Creating the preview took longer than 12 seconds. Close busy apps and retry thumbnails."
            } else {
                "Reading metadata took longer than 12 seconds. Close busy apps and retry the scan."
            }
        }
        _ => return message,
    }
    .into()
}

pub fn job_entries(catalog: &Catalog, id: String) -> Result<Vec<JobDetailEntry>> {
    catalog.call(move |db| {
        let mut query = db.prepare(
            "SELECT coalesce(a.relative_path,i.relative_path), i.code, i.message
             FROM scan_issues i LEFT JOIN assets a
             ON a.id=i.relative_path AND i.job_id LIKE 'thumbnail:%'
             WHERE i.job_id=? ORDER BY i.sequence LIMIT 200",
        )?;
        let thumbnail = id.starts_with("thumbnail:");
        let rows = query.query_map([id], |row| {
            let code: String = row.get(1)?;
            let message: String = row.get(2)?;
            Ok(JobDetailEntry {
                kind: job_detail_kind(&code, &message),
                path: row.get(0)?,
                message: media_issue_message(message, thumbnail),
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    })
}

#[derive(Clone)]
pub struct Discovery {
    pub relative: PathBuf,
    pub revision: String,
    pub native_file: String,
    pub links: u64,
    pub bytes: i64,
    pub modified: Option<String>,
    pub born: Option<String>,
    pub detected: Option<String>,
    pub media: bool,
    pub placeholder: bool,
}
pub fn discover_batch(
    catalog: &Catalog,
    root_id: String,
    job_id: String,
    entries: Vec<Discovery>,
) -> Result<Vec<(String, String)>> {
    catalog.call(move|db|{
    let tx=db.transaction()?;let mut ids=Vec::with_capacity(entries.len());let mut changed=false;
    for item in entries {
        let relative=native::encode_path(&item.relative);let name=item.relative.file_name().unwrap_or_default().to_string_lossy().into_owned();
        let folder=item.relative.parent().unwrap_or_else(||Path::new(""));let date=item.modified.clone().or(item.born.clone()).unwrap_or_default();
        let source=if item.modified.is_some(){"filesystem_modified"}else if item.born.is_some(){"filesystem_birth"}else{"undated"};
        let mut previous:Option<(String,String,String,Vec<u8>)>=tx.query_row("SELECT relative_path,revision,presence,relative_native FROM assets WHERE root_id=? AND relative_native=?",params![root_id,relative],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?))).optional()?;
        if previous.as_ref().is_some_and(|(_,revision,presence,_)|revision==&item.revision && presence=="present") {
            // A newly recognized format can become media without the file changing.
            let (id, was_media): (String, bool) = tx.query_row(
                "SELECT id,is_media FROM assets WHERE root_id=? AND relative_native=?",
                params![root_id, relative], |r| Ok((r.get(0)?, r.get(1)?))
            )?;
            if was_media == item.media {
                tx.execute("UPDATE assets SET seen_scan=? WHERE id=?", params![job_id, id])?;
            } else {
                changed = true;
                tx.execute("UPDATE assets SET seen_scan=?,is_media=? WHERE id=?", params![job_id, item.media, id])?;
            }
            ids.push((id,item.revision));continue;
        }
        changed=true;
        let proposed=uuid::Uuid::new_v4().to_string();
        if item.links==1 && item.born.is_some() && !tx.prepare("SELECT 1 FROM assets WHERE root_id=? AND relative_native=?")?.exists(params![root_id,relative])? {
            // A unique one-link object with matching birth evidence can retain
            // catalog identity after an external rename. Ambiguous hard links
            // and missing birth evidence never merge independent locations.
            let candidates=tx.prepare("SELECT id FROM assets WHERE root_id=? AND native_file=? AND born_at=? AND seen_scan<>? LIMIT 2")?.query_map(params![root_id,item.native_file,item.born,job_id],|r|r.get::<_,String>(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
            if candidates.len()==1 {
                previous=Some(tx.query_row("SELECT relative_path,revision,presence,relative_native FROM assets WHERE id=?",[&candidates[0]],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?)))?);
                tx.execute("UPDATE assets SET relative_native=?,relative_path=?,folder_native=?,folder=?,name=?,stem=?,extension=? WHERE id=?",params![relative,item.relative.to_string_lossy(),native::encode_path(folder),folder.to_string_lossy(),name,item.relative.file_stem().unwrap_or_default().to_string_lossy(),item.relative.extension().unwrap_or_default().to_string_lossy().to_ascii_lowercase(),candidates[0]])?;
            }
        }
        tx.execute(r#"INSERT INTO assets(id,root_id,relative_native,relative_path,folder_native,folder,name,stem,extension,native_file,bytes,revision,modified_at,born_at,added_at,date,date_source,detected_format,metadata_state,preview_state,presence,is_media,seen_scan)
        VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,'present',?21,?22)
        ON CONFLICT(root_id,relative_native) DO UPDATE SET
          name=excluded.name,relative_path=excluded.relative_path,folder=excluded.folder,bytes=excluded.bytes,native_file=excluded.native_file,
          metadata_state=CASE WHEN assets.revision=excluded.revision THEN assets.metadata_state ELSE excluded.metadata_state END,
          metadata_error=CASE WHEN assets.revision=excluded.revision THEN assets.metadata_error END,
          preview_state=CASE WHEN assets.revision=excluded.revision THEN assets.preview_state ELSE excluded.preview_state END,
          preview_error=CASE WHEN assets.revision=excluded.revision THEN assets.preview_error END,
          date=CASE WHEN assets.revision=excluded.revision THEN assets.date ELSE excluded.date END,
          date_source=CASE WHEN assets.revision=excluded.revision THEN assets.date_source ELSE excluded.date_source END,
          raw_date=CASE WHEN assets.revision=excluded.revision THEN assets.raw_date END,
          offset=CASE WHEN assets.revision=excluded.revision THEN assets.offset END,
          raw_metadata=CASE WHEN assets.revision=excluded.revision THEN assets.raw_metadata END,
          content_digest=CASE WHEN assets.revision=excluded.revision THEN assets.content_digest END,
          width=CASE WHEN assets.revision=excluded.revision THEN assets.width END,height=CASE WHEN assets.revision=excluded.revision THEN assets.height END,
          camera=CASE WHEN assets.revision=excluded.revision THEN assets.camera END,
          detected_format=excluded.detected_format,modified_at=excluded.modified_at,born_at=excluded.born_at,
          revision=excluded.revision,presence='present',is_media=excluded.is_media,seen_scan=excluded.seen_scan"#,
          params![proposed,root_id,relative,item.relative.to_string_lossy(),native::encode_path(folder),folder.to_string_lossy(),name,item.relative.file_stem().unwrap_or_default().to_string_lossy(),item.relative.extension().unwrap_or_default().to_string_lossy().to_ascii_lowercase(),item.native_file,item.bytes,item.revision,item.modified,item.born,now(),date,source,item.detected,if item.placeholder{"placeholder"}else{"pending"},if item.placeholder{"placeholder"}else{"pending"},item.media,job_id])?;
        let id:String=tx.query_row("SELECT id FROM assets WHERE root_id=? AND relative_native=?",params![root_id,relative],|r|r.get(0))?;
        super::changes::file_change(&tx,&root_id,&job_id,&id,previous,&item.relative,&item.revision)?;
        ids.push((id,item.revision));
    }
    if changed {bump(&tx)?;}tx.commit()?;Ok(ids)
})
}
#[cfg(any(unix, windows))]
pub fn directory(
    catalog: &Catalog,
    root_id: String,
    path: PathBuf,
    job_id: String,
    state: String,
) -> Result<()> {
    catalog.call(move|db|{
        let tx=db.transaction()?;
        let raw=native::encode_path(&path);
        let previous:Option<String>=tx.query_row("SELECT state FROM directories WHERE root_id=? AND native_path=?",params![root_id,raw],|r|r.get(0)).optional()?;
        if state=="incomplete" && (previous.is_none() || previous.as_deref()==Some("missing")) {
            super::changes::directory_change(&tx,&root_id,&job_id,&path,if previous.is_none(){LibraryChangeKind::Added}else{LibraryChangeKind::Reappeared})?;
        }
        let parent=path.parent().map(native::encode_path);
        tx.execute("INSERT INTO directories(root_id,native_path,parent_native,seen_scan,state) VALUES(?,?,?,?,?) ON CONFLICT(root_id,native_path) DO UPDATE SET seen_scan=excluded.seen_scan,state=excluded.state",params![root_id,raw,parent,job_id,state])?;
        tx.commit()?;Ok(())
    })
}
pub fn exclude_scope(
    catalog: &Catalog,
    root_id: String,
    path: PathBuf,
    job_id: String,
) -> Result<()> {
    catalog.call(move|db|{
    let raw=native::encode_path(&path);let mut prefix=raw.clone();prefix.extend_from_slice(&native::encode_path(Path::new(std::path::MAIN_SEPARATOR_STR)));
    db.execute("UPDATE assets SET presence='excluded',seen_scan=? WHERE root_id=? AND (relative_native=? OR substr(relative_native,1,?)=?)",params![job_id,root_id,raw,prefix.len() as i64,prefix])?;Ok(())
})
}
#[cfg(any(unix, windows))]
pub fn uncertain(catalog: &Catalog, root_id: String, path: PathBuf, job_id: String) -> Result<()> {
    catalog.call(move|db|{
    db.execute("UPDATE assets SET presence='inaccessible',seen_scan=? WHERE root_id=? AND relative_native=?",params![job_id,root_id,native::encode_path(&path)])?;Ok(())
})
}
pub fn finish_job(catalog: &Catalog, id: String, state: String, message: String) -> Result<()> {
    if id.starts_with("thumbnail:") {
        return Err(invalid("Thumbnail jobs cannot reconcile inventory."));
    }
    catalog.call(move|db|{
    let tx=db.transaction()?;let root_id:String=tx.query_row("SELECT root_id FROM scans WHERE id=?",[&id],|r|r.get(0))?;
    if state=="completed"||state=="partial" {
        // Only a completed enumeration of an individual directory establishes
        // absence. Failed, excluded, offline and canceled scopes retain history.
        let direct="folder_native IN (SELECT native_path FROM directories WHERE root_id=?1 AND seen_scan=?2 AND state='complete')";
        let absent="WITH RECURSIVE absent(path) AS (SELECT d.native_path FROM directories d JOIN directories p ON d.root_id=p.root_id AND d.parent_native=p.native_path WHERE d.root_id=?1 AND d.seen_scan<>?2 AND p.seen_scan=?2 AND p.state='complete' UNION SELECT d.native_path FROM directories d JOIN absent a ON d.parent_native=a.path WHERE d.root_id=?1)";
        super::changes::missing_files(&tx,&root_id,&id,direct)?;
        tx.execute(&format!("UPDATE assets SET presence='missing' WHERE root_id=?1 AND seen_scan<>?2 AND presence NOT IN ('missing','excluded') AND {direct}"),params![root_id,id])?;
        let nested=format!("folder_native IN ({absent} SELECT path FROM absent)");
        super::changes::missing_files(&tx,&root_id,&id,&nested)?;
        tx.execute(&format!("UPDATE assets SET presence='missing' WHERE root_id=?1 AND seen_scan<>?2 AND presence NOT IN ('missing','excluded') AND {nested}"),params![root_id,id])?;
        super::changes::missing_directories(&tx,&root_id,&id,absent)?;
        tx.execute(&format!("{absent} UPDATE directories SET state='missing' WHERE root_id=?1 AND seen_scan<>?2 AND state NOT IN ('excluded','blocked','missing') AND native_path IN (SELECT path FROM absent)"),params![root_id,id])?;
        tx.execute("UPDATE roots SET last_scan=? WHERE id=?",params![now(),root_id])?;
    }
    tx.execute("UPDATE scans SET state=?,message=? WHERE id=?",params![state,message,id])?;
    tx.execute("UPDATE roots SET availability=CASE WHEN availability='scanning' THEN 'online' ELSE availability END WHERE id=?",[root_id])?;
    tx.execute("UPDATE library_state SET revision=revision+1 WHERE singleton=1",[])?;tx.commit()?;Ok(())
})
}
fn bump(db: &Connection) -> Result<()> {
    db.execute(
        "UPDATE library_state SET revision=revision+1 WHERE singleton=1",
        [],
    )?;
    Ok(())
}
pub fn revision(catalog: &Catalog) -> Result<String> {
    catalog.call(|db| {
        Ok(db.query_row(
            "SELECT CAST(revision AS TEXT) FROM library_state WHERE singleton=1",
            [],
            |r| r.get(0),
        )?)
    })
}

#[derive(Default, Clone)]
pub struct Metadata {
    pub date: Option<String>,
    pub source: String,
    pub raw_date: Option<String>,
    pub offset: Option<String>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub camera: Option<String>,
    pub format: Option<String>,
    pub raw: String,
    pub digest: Option<String>,
}
pub(super) const LEGACY_METADATA: &str = "coalesce(CASE WHEN length(CAST(raw_metadata AS BLOB))<=1048576 THEN
               CASE WHEN json_valid(raw_metadata) THEN
                 CASE coalesce(json_extract(raw_metadata,'$[0].StillharbourMetadataPolicy'),'legacy-helper')
                   WHEN 'legacy-helper' THEN ?4
                   WHEN 'windows-basic-v1' THEN 1
                   WHEN 'windows-exif-v2' THEN 1
                   WHEN 'windows-exif-v3' THEN 1
                   WHEN 'windows-exif-v4' THEN 1
                   WHEN 'video-v1' THEN 1
                   WHEN 'video-v2' THEN ?3 AND json_extract(raw_metadata,'$[0].VideoCodec')='Unknown'
                     AND json_extract(raw_metadata,'$[0].FileType') IN ('MP4','MOV')
                   WHEN 'ffmpeg-hevc-fixture-v1' THEN 1
                   WHEN 'ffmpeg-ebml-fixture-v1' THEN 1
                   WHEN 'ffmpeg-video-fixture-v2' THEN NOT ?3
                 END
               END
             END,0)";
pub fn legacy_metadata(catalog: &Catalog, id: String, revision: String) -> Result<bool> {
    catalog.call(move |db| {
        Ok(db.query_row(
            &format!("SELECT {LEGACY_METADATA} FROM assets WHERE id=?1 AND revision=?2"),
            params![
                id,
                revision,
                cfg!(feature = "ffmpeg-probe"),
                cfg!(target_os = "macos")
            ],
            |r| r.get(0),
        )?)
    })
}
pub fn metadata(
    catalog: &Catalog,
    id: String,
    revision: String,
    value: Option<Metadata>,
    error: Option<String>,
    excluded: bool,
) -> Result<()> {
    catalog.call(move|db|{
    let tx=db.transaction()?;
    if let Some(m)=value {
        super::catalog_metadata::corrections::restore(&tx,&id,&revision)?;
        tx.execute("UPDATE assets SET date=coalesce(?1,date),date_source=CASE WHEN ?1 IS NULL THEN date_source ELSE ?2 END,raw_date=?3,offset=?4,width=?5,height=?6,camera=?7,detected_format=coalesce(?8,detected_format),raw_metadata=?9,metadata_state='ready',metadata_error=?10,presence=CASE WHEN ?11 THEN 'excluded' ELSE presence END,content_digest=?14 WHERE id=?12 AND revision=?13",params![m.date,m.source,m.raw_date,m.offset,m.width,m.height,m.camera,m.format,m.raw,error,excluded,id,revision,m.digest])?;
        super::catalog_metadata::corrections::reapply(&tx,&id,&revision)?;
    } else {tx.execute("UPDATE assets SET metadata_state='unavailable',metadata_error=?,presence=CASE WHEN ? THEN 'excluded' ELSE presence END WHERE id=? AND revision=?",params![error,excluded,id,revision])?;}
    if tx.prepare("SELECT 1 FROM assets WHERE id=? AND revision=? AND metadata_state='ready'")?.exists(params![id,revision])? { super::catalog_metadata::import_scanned_keywords(&tx, &id)?; }
    bump(&tx)?;
    tx.commit()?;
    Ok(())
})
}

pub(super) fn asset_row(row: &Row<'_>) -> rusqlite::Result<AssetSummary> {
    let tags: String = row.get("tags")?;
    let (preview_state, preview_error) =
        current_preview_state(row.get("preview_state")?, row.get("preview_error")?);
    let (width, height) = (row.get("width")?, row.get("height")?);
    let (width, height) = if row
        .get::<_, Option<bool>>("display_transposed")?
        .unwrap_or(false)
    {
        (height, width)
    } else {
        (width, height)
    };
    Ok(AssetSummary {
        rotation: row
            .get::<_, Option<String>>("rotation")?
            .map(|raw| {
                let (version, turns, same_source): (u32, u8, u8) = serde_json::from_str(&raw)
                    .map_err(|e| {
                        rusqlite::Error::FromSqlConversionFailure(
                            row.as_ref().column_index("rotation").unwrap_or_default(),
                            rusqlite::types::Type::Text,
                            Box::new(e),
                        )
                    })?;
                if turns > 3 || version == 0 {
                    return Err(rusqlite::Error::InvalidQuery);
                }
                Ok(PhotoRotation {
                    version,
                    turns: if same_source == 1 { turns } else { 0 },
                    source_changed: same_source != 1,
                })
            })
            .transpose()?,
        id: row.get("id")?,
        root_id: row.get("root_id")?,
        name: row.get("name")?,
        relative_path: row.get("relative_path")?,
        folder: row.get("folder")?,
        extension: row.get("extension")?,
        detected_format: row.get("detected_format")?,
        bytes: row.get::<_, i64>("bytes")?.to_string(),
        date: row.get("date")?,
        date_source: row.get("date_source")?,
        raw_date: row.get("raw_date")?,
        offset: row.get("offset")?,
        modified_at: row.get("modified_at")?,
        born_at: row.get("born_at")?,
        added_at: row.get("added_at")?,
        revision: row.get("revision")?,
        presence: row.get("presence")?,
        width,
        height,
        camera: row.get("camera")?,
        metadata_state: row.get("metadata_state")?,
        metadata_error: row
            .get::<_, Option<String>>("metadata_error")?
            .map(|message| media_issue_message(message, false)),
        preview_state,
        preview_error: preview_error.map(|message| media_issue_message(message, true)),
        favorite: row.get("favorite")?,
        rating: row.get("rating")?,
        tags: serde_json::from_str(&tags).map_err(|e| {
            rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, Box::new(e))
        })?,
    })
}
pub fn asset(catalog: &Catalog, id: String) -> Result<AssetSummary> {
    catalog.call(move |db| {
        Ok(db.query_row(
            &format!("SELECT {ASSET_COLUMNS} FROM assets WHERE id=?"),
            [id],
            asset_row,
        )?)
    })
}
pub fn asset_native(catalog: &Catalog, id: String) -> Result<(String, PathBuf, String)> {
    catalog.call(move |db| {
        let (root, raw, revision): (String, Vec<u8>, String) = db.query_row(
            "SELECT root_id,relative_native,revision FROM assets WHERE id=?",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?;
        Ok((root, native::decode_path(&raw)?, revision))
    })
}
// Only the video worker's successful track probe authorizes playback. A file
// extension or a format guessed during enumeration is insufficient.
pub(super) fn playback_source(
    catalog: &Catalog,
    id: String,
    revision: String,
    allow_fixture: bool,
) -> Result<(String, PathBuf, String)> {
    catalog.call(move |db| {
        let (root, raw, kind): (String, Vec<u8>, String) = db
            .query_row(
                "SELECT a.root_id,a.relative_native,json_extract(a.raw_metadata,'$[0].FileType')
             FROM assets a JOIN roots r ON r.id=a.root_id
             WHERE a.id=? AND a.revision=? AND a.presence='present' AND a.is_media=1
             AND r.availability IN ('online','scanning') AND a.metadata_state='ready'
             AND CASE WHEN length(CAST(a.raw_metadata AS BLOB))<=1048576 THEN
               CASE WHEN json_valid(a.raw_metadata) THEN
                 CASE json_extract(a.raw_metadata,'$[0].StillharbourMetadataPolicy')
                   WHEN 'video-v1' THEN 1
                   WHEN 'video-v2' THEN 1
                   WHEN 'ffmpeg-video-fixture-v2' THEN ?3
                   ELSE 0 END
               END END",
                params![
                    id,
                    revision,
                    allow_fixture && cfg!(feature = "ffmpeg-probe")
                ],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?
            .ok_or_else(|| {
                AppError::new(
                    ErrorCode::Unsupported,
                    "Video unavailable. Reconnect or rescan the folder.",
                )
            })?;
        Ok((root, native::decode_path(&raw)?, kind))
    })
}

pub fn detail(catalog: &Catalog, id: String) -> Result<AssetDetail> {
    let item = asset(catalog, id.clone())?;
    let root = root(catalog, item.root_id.clone())?.view;
    catalog.call(move|db|{
        let (raw,stem,folder):(Option<String>,String,Vec<u8>)=db.query_row("SELECT raw_metadata,stem,folder_native FROM assets WHERE id=?",[&id],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?)))?;
        let companions=db.prepare("SELECT name FROM assets WHERE root_id=? AND folder_native=? AND stem=? AND id<>? AND presence='present' ORDER BY name LIMIT 100")?.query_map(params![item.root_id,folder,stem,id],|r|r.get(0))?.collect::<rusqlite::Result<_>>()?;
        let faces = people::named_faces(db, &item)?;
        let corrections=Some(super::catalog_metadata::corrections::detail(db,&id,&item.revision)?);
        Ok(AssetDetail{corrections,asset:item,root,raw_metadata:raw,companions,named_faces:(!faces.is_empty()).then_some(faces)})
    })
}

pub(super) fn escape_like(text: &str) -> String {
    text.replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_")
}

pub(super) const NAME_CANDIDATE_LIMIT: u32 = 1024;

pub(super) fn narrow_name_scope(
    db: &Connection,
    query: &AssetQuery,
    mut where_sql: String,
    mut values: Vec<Value>,
    known_total: Option<u32>,
) -> Result<(String, Vec<Value>)> {
    if query.name.is_empty()
        || super::search::day(&query.name).is_some()
        || !matches!(known_total, Some(1..=NAME_CANDIDATE_LIMIT))
        || query.root_id.is_some()
        || !inventory_query(&AssetQuery {
            name: String::new(),
            ..query.clone()
        })
    {
        return Ok((where_sql, values));
    }
    // Probe only an already-proven small, unscoped filename result. Other
    // predicates can hide a globally broad name; retain their planner choices.
    let rowids = db
        .prepare("SELECT rowid FROM assets WHERE name LIKE ? ESCAPE '\\' LIMIT ?")?
        .query_map(
            params![
                format!("%{}%", escape_like(&query.name)),
                NAME_CANDIDATE_LIMIT + 1
            ],
            |r| r.get::<_, i64>(0),
        )?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    if rowids.len() <= NAME_CANDIDATE_LIMIT as usize {
        where_sql.push_str(" AND rowid IN (SELECT value FROM json_each(?))");
        values.push(
            serde_json::to_string(&rowids)
                .map_err(|e| invalid("Could not encode catalog lookup.").caused_by(e))?
                .into(),
        );
    }
    Ok((where_sql, values))
}

pub(crate) fn query_where(query: &AssetQuery) -> Result<(String, Vec<Value>)> {
    if query.name.len() > 256
        || query.folder.len() > 2048
        || query.tag.len() > 128
        || query.extension.len() > 16
    {
        return Err(invalid("Query field exceeds its limit."));
    }
    validate_date(&query.from_date)?;
    validate_date(&query.through_date)?;
    if !query.from_date.is_empty()
        && !query.through_date.is_empty()
        && query.from_date > query.through_date
    {
        return Err(invalid("Start date exceeds end date."));
    }
    // Keep the cheap media rejection first. Exact dates use the same indexed
    // local-date range as browsing filters, without a timezone conversion.
    // Leave index selection to SQLite for filename searches.
    let mut sql = String::from("is_media=1");
    let mut values = Vec::new();
    if let Some(day) = super::search::day(&query.name) {
        sql.push_str(" AND date>=? AND date<?");
        values.extend([day.clone().into(), format!("{day}T99").into()]);
    } else if !query.name.is_empty() {
        sql.push_str(" AND name LIKE ? ESCAPE '\\'");
        values.push(format!("%{}%", escape_like(&query.name)).into());
    }
    if query.defer_pending_previews.unwrap_or(false) {
        sql.push_str(" AND (preview_state NOT IN ('pending','placeholder') OR NOT EXISTS(SELECT 1 FROM scans p WHERE p.id='thumbnail:initial:'||assets.root_id AND p.state NOT IN ('completed','partial')))");
    }
    if !query.include_missing {
        sql.push_str(" AND presence NOT IN ('excluded','missing')");
    } else {
        sql.push_str(" AND presence<>'excluded'");
    }
    if let Some(root) = &query.root_id {
        sql.push_str(" AND root_id=?");
        values.push(root.clone().into());
    }
    if let Some(id) = &query.directory_id {
        if query.root_id.is_none() {
            return Err(invalid("An exact directory query requires a library."));
        }
        sql.push_str(" AND folder_native=?");
        values.push(super::directory::decode_id(id)?.into());
    }
    if !query.folder.is_empty() {
        sql.push_str(" AND (folder=? OR folder LIKE ? ESCAPE '\\')");
        values.push(query.folder.clone().into());
        values.push(format!("{}/%", escape_like(query.folder.trim_end_matches('/'))).into());
    }
    if !query.from_date.is_empty() {
        sql.push_str(" AND date>=?");
        values.push(query.from_date.clone().into());
    }
    if !query.through_date.is_empty() {
        sql.push_str(" AND date<?");
        values.push(format!("{}T99", query.through_date).into());
    }
    let min = decimal(&query.min_bytes)?;
    let max = decimal(&query.max_bytes)?;
    if min.zip(max).is_some_and(|(a, b)| a > b) {
        return Err(invalid("Minimum size exceeds maximum size."));
    }
    for (value, clause) in [(min, " AND bytes>=?"), (max, " AND bytes<=?")] {
        if let Some(value) = value {
            sql.push_str(clause);
            values.push(
                i64::try_from(value)
                    .map_err(|_| invalid("Size exceeds catalog limits."))?
                    .into(),
            );
        }
    }
    if !query.extension.is_empty() {
        sql.push_str(" AND extension=?");
        values.push(query.extension.to_ascii_lowercase().into());
    }
    if query.favorites_only {
        sql.push_str(" AND favorite=1");
    }
    if !query.tag.is_empty() {
        if query.tag_descendants.unwrap_or(false) {
            sql.push_str(" AND EXISTS(SELECT 1 FROM json_each(assets.tags) WHERE value=? OR value IN(WITH RECURSIVE category(id,label,depth) AS (SELECT id,label,1 FROM catalog_tag_categories WHERE label=? UNION ALL SELECT c.id,c.label,p.depth+1 FROM catalog_tag_categories c JOIN category p ON c.parent_id=p.id WHERE p.depth<16) SELECT label FROM category))");
            values.extend([query.tag.clone().into(), query.tag.clone().into()]);
        } else {
            sql.push_str(" AND EXISTS(SELECT 1 FROM json_each(assets.tags) WHERE value=?)");
            values.push(query.tag.clone().into());
        }
    }
    if !matches!(
        query.sort.as_str(),
        "capture" | "name" | "size" | "modified" | "added"
    ) {
        return Err(invalid("Unknown sort order."));
    }
    super::geography::query_filter(query, &mut sql, &mut values)?;
    super::places::query_filter(query, &mut sql, &mut values)?;
    super::catalog_metadata::query_filter(query, &mut sql, &mut values)?;
    Ok((sql, values))
}
#[derive(Serialize, Deserialize)]
struct Cursor {
    query: String,
    key: String,
    id: String,
}
use serde::{Deserialize, Serialize};
pub fn query(
    catalog: &Catalog,
    query: AssetQuery,
    cursor: Option<String>,
    limit: u32,
) -> Result<AssetPage> {
    let _span = Span::new(Metric::PageQuery, Endpoint::Catalog);
    if limit == 0 || limit > 240 {
        return Err(invalid("Page size must be between 1 and 240."));
    }
    let (where_sql, mut values) = query_where(&query)?;
    let hash = query_hash(&query)?;
    let (column, direction, comparison) = sort_order(&query.sort);
    let mut page_where = where_sql.clone();
    if let Some(cursor) = cursor {
        if cursor.len() > 8192 {
            return Err(invalid("Cursor is oversized."));
        }
        let c: Cursor =
            serde_json::from_str(&cursor).map_err(|_| invalid("Invalid page cursor."))?;
        if c.query != hash || c.key.len() > 4096 || c.id.len() > 64 {
            return Err(invalid("Cursor belongs to another query."));
        }
        let key = if query.sort == "size" {
            Value::Integer(c.key.parse().map_err(|_| invalid("Invalid size cursor."))?)
        } else {
            Value::Text(c.key)
        };
        page_where.push_str(&format!(" AND ({column},id){comparison}(?,?)"));
        values.extend([key, c.id.into()]);
    }
    let base_values = query_where(&query)?.1;
    let source = ordered_source(&query);
    catalog.cached(move|db,cache|{
        let total = cached_count(db,cache,&query,&where_sql,&base_values,&hash)?;
        // Inventory totals can lag an active scan. Only an exact filtered count
        // (or the actual include-missing count) proves this page is empty.
        let exact_empty = total == 0 && (!inventory_query(&query) || query.include_missing || initial_preparation_active(db, &query)?);
        let mut assets = if exact_empty { Vec::new() } else {
            let (page_where, values) = narrow_name_scope(db, &query, page_where, values, Some(total))?;
            let sql=format!("SELECT {ASSET_COLUMNS} FROM {source} WHERE {page_where} ORDER BY {column} {direction},id {direction} LIMIT {}",limit+1);
            db.prepare(&sql)?.query_map(params_from_iter(values),asset_row)?.collect::<rusqlite::Result<Vec<_>>>()?
        };
        let more=assets.len()>limit as usize;assets.truncate(limit as usize);
        let next=if more {assets.last().map(|last|serde_json::to_string(&Cursor{query:hash,key:asset_sort_key(last, &query.sort),id:last.id.clone()})).transpose().map_err(|e|invalid("Could not encode cursor.").caused_by(e))?}else{None};
        let revision:String=db.query_row("SELECT CAST(revision AS TEXT) FROM library_state WHERE singleton=1",[],|r|r.get(0))?;
        let start_index = page_start_index(db, &query, assets.first())?;
        Ok(AssetPage{assets,next_cursor:next,total,revision,start_index})
    })
}
fn query_hash(query: &AssetQuery) -> Result<String> {
    Ok(blake3::hash(
        &serde_json::to_vec(query).map_err(|e| invalid("Invalid query.").caused_by(e))?,
    )
    .to_hex()
    .to_string())
}

fn inventory_query(query: &AssetQuery) -> bool {
    query.metadata_issue.is_none()
        && query.camera.as_deref().is_none_or(str::is_empty)
        && query.place_id.is_none()
        && query.album_id.is_none()
        && query.rejected.is_none()
        && query.min_rating.is_none()
        && query.map_bounds.is_none()
        && query.map_cell.is_none()
        && query.location.is_none()
        && query.directory_id.is_none()
        && !query.favorites_only
        && [
            &query.folder,
            &query.name,
            &query.from_date,
            &query.through_date,
            &query.min_bytes,
            &query.max_bytes,
            &query.extension,
            &query.tag,
        ]
        .iter()
        .all(|field| field.is_empty())
}

fn initial_preparation_active(db: &Connection, query: &AssetQuery) -> Result<bool> {
    if !query.defer_pending_previews.unwrap_or(false) {
        return Ok(false);
    }
    Ok(if let Some(root) = &query.root_id {
        db.query_row("SELECT EXISTS(SELECT 1 FROM scans WHERE id='thumbnail:initial:'||? AND state NOT IN ('completed','partial'))",[root],|r|r.get(0))?
    } else {
        db.query_row("SELECT EXISTS(SELECT 1 FROM roots r WHERE EXISTS(SELECT 1 FROM scans p WHERE p.id='thumbnail:initial:'||r.id AND p.state NOT IN ('completed','partial')))",[],|r|r.get(0))?
    })
}

// ANALYZE can make SQLite prefer a root-index skip scan plus a temporary sort
// for an unfiltered global LIMIT. Pin only this verified, simple browsing case;
// selective folder/tag/name filters keep the planner's narrower alternatives.
pub(super) fn ordered_source(query: &AssetQuery) -> &'static str {
    if !inventory_query(query) {
        return "assets";
    }
    match (
        query.sort.as_str(),
        query.root_id.is_some(),
        query.include_missing,
    ) {
        ("capture", true, _) => "assets INDEXED BY assets_root_timeline",
        ("capture", false, false) => "assets INDEXED BY assets_visible_timeline",
        ("capture", false, true) => "assets INDEXED BY assets_timeline",
        ("added", _, _) => "assets INDEXED BY assets_added",
        ("modified", _, _) => "assets INDEXED BY assets_modified",
        ("name", _, _) => "assets INDEXED BY assets_name",
        ("size", _, _) => "assets INDEXED BY assets_size",
        _ => "assets",
    }
}

fn cached_count(
    db: &Connection,
    cache: &mut ReadCache,
    query: &AssetQuery,
    where_sql: &str,
    values: &[Value],
    hash: &str,
) -> Result<u32> {
    let key = format!("count:{hash}");
    if let Some(Summary::Count(count)) = cache.get(db, &key)? {
        return Ok(count);
    }
    let preparing = initial_preparation_active(db, query)?;
    // Every matching row belongs to one timeline bucket. Reuse that exact
    // summary if it arrived first, but retain lagging inventory-count semantics.
    let buckets = if !inventory_query(query) || query.include_missing || preparing {
        cache.get(db, &format!("buckets:{hash}"))?
    } else {
        None
    };
    let count = if let Some(Summary::Buckets(buckets)) = buckets {
        buckets.iter().try_fold(0u32, |total, bucket| {
            total
                .checked_add(bucket.count)
                .ok_or_else(|| invalid("Date count exceeds the supported catalog size."))
        })?
    } else if inventory_query(query) && !query.include_missing && !preparing {
        if let Some(root) = &query.root_id {
            db.query_row(
                "SELECT coalesce(sum(file_count),0) FROM roots WHERE id=?",
                [root],
                |r| r.get(0),
            )?
        } else {
            db.query_row("SELECT coalesce(sum(file_count),0) FROM roots", [], |r| {
                r.get(0)
            })?
        }
    } else {
        db.query_row(
            &format!("SELECT count(*) FROM assets WHERE {where_sql}"),
            params_from_iter(values),
            |r| r.get(0),
        )?
    };
    cache.insert(key, Summary::Count(count));
    Ok(count)
}
fn asset_sort_key(asset: &AssetSummary, sort: &str) -> String {
    match sort {
        "name" => asset.name.clone(),
        "size" => asset.bytes.clone(),
        "added" => asset.added_at.clone(),
        "modified" => asset.modified_at.clone().unwrap_or_default(),
        _ => asset.date.clone(),
    }
}
/// Read a bounded window around a stable catalog identity, including when it no
/// longer matches the filter. The anchor supplies only its native sort key;
/// every returned row must still match the validated query.
pub fn seek_asset(
    catalog: &Catalog,
    query: AssetQuery,
    id: String,
    position: AssetSeekPosition,
    limit: u32,
) -> Result<AssetPage> {
    if uuid::Uuid::parse_str(&id).is_err() || !(1..=240).contains(&limit) {
        return Err(invalid("Invalid photo identity or page size."));
    }
    let (where_sql, mut values) = query_where(&query)?;
    let hash = query_hash(&query)?;
    let source = ordered_source(&query);
    let (column, direction, comparison) = sort_order(&query.sort);
    let before = position == AssetSeekPosition::Before;
    let cmp = if before {
        if comparison == "<" { ">" } else { "<" }
    } else if comparison == "<" {
        "<="
    } else {
        ">="
    };
    let order = if before {
        if direction == "DESC" { "ASC" } else { "DESC" }
    } else {
        direction
    };
    catalog.cached(move |db,cache| {
        let total = cached_count(db,cache,&query,&where_sql,&values,&hash)?;
        let (where_sql, scoped_values) = narrow_name_scope(db, &query, where_sql, values, Some(total))?;
        values = scoped_values;
        let key: Value = db.query_row(&format!("SELECT {column} FROM assets WHERE id=?"), [&id], |r| r.get(0)).optional()?.ok_or_else(|| invalid("This photo is no longer in the catalog."))?;
        values.extend([key,id.into()]);
        let mut assets = db.prepare(&format!("SELECT {ASSET_COLUMNS} FROM {source} WHERE {where_sql} AND ({column},id){cmp}(?,?) ORDER BY {column} {order},id {order} LIMIT {}",limit+1))?.query_map(params_from_iter(values),asset_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
        let more = assets.len() > limit as usize;
        assets.truncate(limit as usize);
        if before { assets.reverse(); }
        let next_cursor = if more || before { assets.last().map(|asset| serde_json::to_string(&Cursor { query: hash, key:asset_sort_key(asset,&query.sort),id:asset.id.clone() })).transpose().map_err(|e| invalid("Could not encode cursor.").caused_by(e))? } else { None };
        let revision = db.query_row("SELECT CAST(revision AS TEXT) FROM library_state WHERE singleton=1",[],|r|r.get(0))?;
        let start_index = page_start_index(db, &query, assets.first())?;
        Ok(AssetPage { assets, total, next_cursor, revision, start_index })
    })
}

// Ordinal metadata lets the bounded renderer follow the same photo-index scale
// as the reference navigator, including duplicate dates and partial months.
fn page_start_index(
    db: &Connection,
    query: &AssetQuery,
    first: Option<&AssetSummary>,
) -> Result<Option<u32>> {
    if !matches!(query.sort.as_str(), "capture" | "added") {
        return Ok(None);
    }
    let Some(first) = first else {
        return Ok(Some(0));
    };
    let (where_sql, mut values) = query_where(query)?;
    let (column, _, _) = sort_order(&query.sort);
    values.extend([
        Value::Text(asset_sort_key(first, &query.sort)),
        Value::Text(first.id.clone()),
    ]);
    Ok(Some(db.query_row(
        &format!(
            "SELECT count(*) FROM {} WHERE {where_sql} AND ({column},id)>(?,?)",
            ordered_source(query)
        ),
        params_from_iter(values),
        |row| row.get(0),
    )?))
}

/// Seek directly to one ordinal in the current validated chronological query.
/// Only a stable ID and one bounded page leave SQLite; originals are never opened.
pub fn seek_index(
    catalog: &Catalog,
    query: AssetQuery,
    index: u32,
    limit: u32,
) -> Result<AssetPage> {
    if !matches!(query.sort.as_str(), "capture" | "added") || !(1..=240).contains(&limit) {
        return Err(invalid(
            "Photo-position navigation requires a chronological sort and a page size from 1 to 240.",
        ));
    }
    let (where_sql, values) = query_where(&query)?;
    let source = ordered_source(&query);
    let (column, direction, _) = sort_order(&query.sort);
    let id = catalog.call(move |db| {
        let count: u32 = db.query_row(&format!("SELECT count(*) FROM {source} WHERE {where_sql}"), params_from_iter(values.iter()), |row| row.get(0))?;
        if count == 0 { return Ok(None); }
        let mut values = values;
        values.push(Value::Integer(index.min(count - 1).into()));
        Ok(Some(db.query_row(&format!("SELECT id FROM {source} WHERE {where_sql} ORDER BY {column} {direction},id {direction} LIMIT 1 OFFSET ?"), params_from_iter(values), |row| row.get::<_, String>(0))?))
    })?;
    match id {
        Some(id) => seek_asset(catalog, query, id, AssetSeekPosition::At, limit),
        None => self::query(catalog, query, None, limit),
    }
}

#[cfg(test)]
#[path = "timeline_tests.rs"]
mod timeline_tests;

fn sort_order(sort: &str) -> (&'static str, &'static str, &'static str) {
    match sort {
        "name" => ("name", "ASC", ">"),
        "size" => ("bytes", "DESC", "<"),
        "modified" => ("coalesce(modified_at,'')", "DESC", "<"),
        "added" => ("added_at", "DESC", "<"),
        _ => ("date", "DESC", "<"),
    }
}

pub fn neighbors(catalog: &Catalog, query: AssetQuery, id: String) -> Result<AssetNeighbors> {
    if uuid::Uuid::parse_str(&id).is_err() {
        return Err(invalid("Invalid photo identity."));
    }
    let (where_sql, values) = query_where(&query)?;
    let (column, direction, comparison) = sort_order(&query.sort);
    let source = ordered_source(&query);
    catalog.call(move |db| {
        let mut anchor_values = values.clone(); anchor_values.push(id.clone().into());
        let key: Value = db.query_row(&format!("SELECT {column} FROM assets WHERE {where_sql} AND id=?"), params_from_iter(anchor_values), |row| row.get(0))
            .optional()?.ok_or_else(|| invalid("This photo is no longer in the filtered collection."))?;
        let find = |cmp: &str, order: &str| -> Result<Option<AssetSummary>> {
            let mut parameters = values.clone(); parameters.extend([key.clone(), id.clone().into()]);
            Ok(db.query_row(&format!("SELECT {ASSET_COLUMNS} FROM {source} WHERE {where_sql} AND ({column},id){cmp}(?,?) ORDER BY {column} {order},id {order} LIMIT 1"), params_from_iter(parameters), asset_row).optional()?)
        };
        Ok(AssetNeighbors {
            next: find(comparison, direction)?,
            previous: find(if comparison == "<" { ">" } else { "<" }, if direction == "DESC" { "ASC" } else { "DESC" })?,
        })
    })
}

pub fn buckets(catalog: &Catalog, query: AssetQuery) -> Result<Vec<DateBucket>> {
    let _span = Span::new(Metric::DateBuckets, Endpoint::Catalog);
    let (where_sql, values) = query_where(&query)?;
    let date_column = if query.sort == "added" {
        "added_at"
    } else {
        "date"
    };
    let hash = query_hash(&query)?;
    let key = format!("buckets:{hash}");
    catalog.cached(move |db,cache| {
        let exact_count_key = (!inventory_query(&query) || query.include_missing || initial_preparation_active(db,&query)?).then(||format!("count:{hash}"));
        if let Some(Summary::Buckets(buckets)) = cache.get(db, &key)? { return Ok(buckets); }
        let known_count = if let Some(count_key) = &exact_count_key {
            match cache.get(db, count_key)? { Some(Summary::Count(count)) => Some(count), _ => None }
        } else { None };
        if known_count == Some(0) {
            cache.insert(key, Summary::Buckets(Vec::new()));
            return Ok(Vec::new());
        }

        let (where_sql, values) = narrow_name_scope(db, &query, where_sql, values, known_count)?;
        let rows = db.prepare(&format!("SELECT CASE WHEN length({date_column})<10 THEN 'Undated' ELSE substr({date_column},1,7) END AS period,count(*) FROM assets WHERE {where_sql} GROUP BY period ORDER BY (period='Undated'),period DESC"))?
            .query_map(params_from_iter(values), |r| Ok((r.get::<_,String>(0)?,r.get::<_,u32>(1)?)))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let mut buckets: Vec<DateBucket> = Vec::new();
        for (period, count) in rows {
            let year = if period == "Undated" { period.clone() } else { period.get(..4).ok_or_else(|| invalid("Invalid catalog date bucket."))?.to_owned() };
            let month = MonthBucket { period, count };
            if let Some(bucket) = buckets.last_mut().filter(|bucket| bucket.year == year) {
                bucket.count = bucket.count.checked_add(count).ok_or_else(|| invalid("Date count exceeds the supported catalog size."))?;
                bucket.months.push(month);
            } else {
                buckets.push(DateBucket { year, count, months: vec![month] });
            }
        }
        if buckets.is_empty() && let Some(count_key) = exact_count_key {
            cache.insert(count_key, Summary::Count(0));
        }
        cache.insert(key,Summary::Buckets(buckets.clone()));
        Ok(buckets)
    })
}
pub fn seek(catalog: &Catalog, query: AssetQuery, year: String, limit: u32) -> Result<AssetPage> {
    if query.sort != "capture"
        || (year != "Undated" && (year.len() != 4 || !year.bytes().all(|b| b.is_ascii_digit())))
    {
        return Err(invalid(
            "Year navigation requires capture-date sort and a valid year.",
        ));
    }
    seek_date(catalog, query, year, limit)
}

pub fn seek_date(
    catalog: &Catalog,
    query: AssetQuery,
    period: String,
    limit: u32,
) -> Result<AssetPage> {
    let _span = Span::new(Metric::DateSeek, Endpoint::Catalog);
    let valid_year = period.len() == 4 && period.bytes().all(|b| b.is_ascii_digit());
    let valid_month = period.len() == 7
        && period.is_ascii()
        && period.as_bytes()[4] == b'-'
        && period[..4].bytes().all(|b| b.is_ascii_digit())
        && period[5..].bytes().all(|b| b.is_ascii_digit())
        && period[5..]
            .parse::<u32>()
            .is_ok_and(|m| (1..=12).contains(&m));
    if !matches!(query.sort.as_str(), "capture" | "added")
        || !(valid_year || valid_month || period == "Undated")
    {
        return Err(invalid(
            "Date navigation requires a chronological sort and YYYY, YYYY-MM or Undated.",
        ));
    }
    query_where(&query)?;
    let hash = blake3::hash(
        &serde_json::to_vec(&query).map_err(|e| invalid("Invalid query.").caused_by(e))?,
    )
    .to_hex()
    .to_string();
    let key = if period == "Undated" {
        "!".into()
    } else if valid_month {
        format!("{period}-31T99")
    } else {
        format!("{period}-12-31T99")
    };
    let cursor = serde_json::to_string(&Cursor {
        query: hash,
        key,
        id: "~".into(),
    })
    .map_err(|e| invalid("Invalid year cursor.").caused_by(e))?;
    self::query(catalog, query, Some(cursor), limit)
}
pub fn freeze(catalog: &Catalog, query: AssetQuery) -> Result<SelectionToken> {
    let _span = Span::new(Metric::SelectionFreeze, Endpoint::Catalog);
    let (where_sql, values) = query_where(&query)?;
    catalog.call(move |db| {
        let tx = db.transaction()?;
        tx.execute(
            "DELETE FROM selections WHERE julianday(created_at) < julianday('now','-1 hour')",
            [],
        )?;
        let active: u32 = tx.query_row("SELECT count(*) FROM selections", [], |r| r.get(0))?;
        if active >= 32 {
            return Err(AppError::new(
                ErrorCode::Busy,
                "Too many active query selections. Reopen the library to release them.",
            ));
        }
        let id = uuid::Uuid::new_v4().to_string();
        let revision: String = tx.query_row(
            "SELECT CAST(revision AS TEXT) FROM library_state WHERE singleton=1",
            [],
            |r| r.get(0),
        )?;
        tx.execute(
            "INSERT INTO selections VALUES(?,?,?)",
            params![id, now(), revision],
        )?;
        let mut bindings = vec![Value::Text(id.clone())];
        bindings.extend(values);
        let count = tx.execute(
            &format!("INSERT INTO selection_members SELECT ?,id FROM assets WHERE {where_sql}"),
            params_from_iter(bindings),
        )?;
        tx.commit()?;
        Ok(SelectionToken {
            id,
            count: u32::try_from(count).map_err(|_| invalid("Selection is too large."))?,
            revision,
        })
    })
}
pub(super) fn selection_scope(
    db: &Connection,
    selection: AssetSelection,
) -> Result<(String, Vec<Value>)> {
    match selection {
        AssetSelection::Ids { ids } => {
            if ids.is_empty() || ids.len() > 500 || ids.iter().any(|id| id.len() > 64) {
                return Err(invalid("Select between one and 500 explicit assets."));
            }
            Ok((
                format!("id IN ({})", vec!["?"; ids.len()].join(",")),
                ids.into_iter().map(Value::Text).collect(),
            ))
        }
        AssetSelection::Token { id } => {
            if !db
                .prepare("SELECT 1 FROM selections WHERE id=?")?
                .exists([&id])?
            {
                return Err(invalid("Selection expired. Select the query again."));
            }
            Ok((
                "id IN (SELECT asset_id FROM selection_members WHERE selection_id=?)".into(),
                vec![id.into()],
            ))
        }
    }
}

pub(super) fn share_assets(db: &Connection, source: ShareSource) -> Result<Vec<AssetSummary>> {
    let mut viewer = None;
    let (count, (predicate, values)) = match source {
        ShareSource::Photo {
            id,
            revision,
            rotation_version,
        } => {
            viewer = Some((revision, rotation_version));
            (
                1,
                selection_scope(db, AssetSelection::Ids { ids: vec![id] })?,
            )
        }
        ShareSource::Selection { selection, count } => {
            if matches!(&selection, AssetSelection::Ids {ids} if ids.len() != count as usize) {
                return Err(invalid("Review the photo selection again."));
            }
            (count, selection_scope(db, selection)?)
        }
        ShareSource::Album { query, count } => {
            if query.album_id.is_none() && query.tag.is_empty() {
                return Err(invalid("Choose an album to share."));
            }
            (count, query_where(&query)?)
        }
    };
    if !(1..=100).contains(&count) {
        return Err(invalid("Select between 1 and 100 photos to share."));
    }
    let sql = format!(
        "SELECT {ASSET_COLUMNS}, is_media, EXISTS(SELECT 1 FROM roots r
        WHERE r.id=assets.root_id AND r.availability='online') FROM assets
        WHERE {predicate} ORDER BY date DESC,id DESC LIMIT 101"
    );
    let mut rows = db.prepare(&sql)?;
    let assets = rows
        .query_map(params_from_iter(values), |row| {
            let end = row.as_ref().column_count();
            Ok((
                asset_row(row)?,
                row.get::<_, bool>(end - 2)? && row.get::<_, bool>(end - 1)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    if assets.len() != count as usize
        || viewer.is_some_and(|(revision, version)| {
            let asset = &assets[0].0;
            asset.revision != revision
                || asset.rotation.as_ref().map_or(0, |r| r.version) != version
        })
    {
        return Err(AppError::new(
            ErrorCode::Conflict,
            "The selection changed. Review it again.",
        ));
    }
    let formats = still_extensions();
    assets.into_iter().map(|(asset, online)| {
        if !online || asset.presence != "present" ||
            !formats.contains(&asset.extension.to_ascii_lowercase().as_str()) ||
            asset.detected_format.as_ref().is_some_and(|f| !formats.contains(&f.to_ascii_lowercase().as_str())) {
            return Err(invalid("Select only available photos. Remove videos or reconnect the library and try again."));
        }
        Ok(asset)
    }).collect()
}

pub(super) fn add_tags(
    catalog: &Catalog,
    selection: AssetSelection,
    tags: Vec<String>,
) -> Result<u32> {
    if tags.is_empty()
        || tags.len() > 64
        || tags.iter().any(|tag| {
            tag.trim().is_empty() || tag.len() > 128 || tag.chars().any(char::is_control)
        })
    {
        return Err(invalid(
            "Add between one and 64 nonempty tags of up to 128 bytes each.",
        ));
    }
    let tags: Vec<_> = tags.into_iter().map(|tag| tag.trim().to_owned()).collect();
    let json = serde_json::to_string(&tags).map_err(|e| invalid("Invalid tags.").caused_by(e))?;
    catalog.call(move |db| {
        let tx = db.transaction()?;
        let (scope, values) = selection_scope(&tx, selection)?;
        let mut parameters = vec![Value::Text(json)]; parameters.extend(values.clone());
        let count = tx.execute(&format!("UPDATE assets SET tags=(SELECT json_group_array(value) FROM (SELECT value FROM json_each(assets.tags) UNION SELECT value FROM json_each(?))) WHERE {scope}"), params_from_iter(parameters))?;
        if tx.prepare(&format!("SELECT 1 FROM assets WHERE {scope} AND json_array_length(tags)>64 LIMIT 1"))?.exists(params_from_iter(values))? {
            return Err(invalid("Adding these tags would exceed the 64-tag limit. No tags were changed."));
        }
        let count = u32::try_from(count).map_err(|_| invalid("Selection is too large."))?;
        bump(&tx)?; tx.commit()?;
        Ok(count)
    })
}

pub(super) fn encode_tags(tags: Vec<String>) -> Result<String> {
    if tags.len() > 64
        || tags
            .iter()
            .any(|t| t.trim().is_empty() || t.len() > 128 || t.chars().any(char::is_control))
    {
        return Err(invalid("Use at most 64 nonempty tags of 128 bytes each."));
    }
    let mut tags: Vec<_> = tags.into_iter().map(|t| t.trim().to_owned()).collect();
    tags.sort();
    tags.dedup();
    serde_json::to_string(&tags).map_err(|e| invalid("Invalid tags.").caused_by(e))
}

pub fn annotate(
    catalog: &Catalog,
    selection: AssetSelection,
    patch: AnnotationPatch,
) -> Result<u32> {
    if patch.rating.is_some_and(|r| r > 5) {
        return Err(invalid("Ratings range from zero to five."));
    }
    let tags = patch.tags.map(encode_tags).transpose()?;
    catalog.call(move|db|{
        let tx=db.transaction()?;
        let (scope, values) = selection_scope(&tx, selection)?;
        let mut params=vec![patch.favorite.map(|b|Value::Integer(i64::from(b))).unwrap_or(Value::Null),patch.rating.map(|r|Value::Integer(i64::from(r))).unwrap_or(Value::Null),tags.map(Value::Text).unwrap_or(Value::Null)];params.extend(values);
        let count=tx.execute(&format!("UPDATE assets SET favorite=coalesce(?,favorite),rating=coalesce(?,rating),tags=coalesce(?,tags) WHERE {scope}"),params_from_iter(params))?;
        tx.execute("UPDATE library_state SET revision=revision+1 WHERE singleton=1",[])?;tx.commit()?;Ok(count as u32)
    })
}

#[derive(Serialize, Deserialize)]
struct PreviewFailure {
    policy: String,
    message: String,
    #[serde(default)]
    edges: std::collections::BTreeMap<u32, String>,
}

#[cfg(test)]
pub(crate) fn encode_preview_error(error: Option<String>) -> Result<Option<String>> {
    error
        .map(|message| {
            serde_json::to_string(&PreviewFailure {
                policy: super::THUMBNAIL_POLICY.into(),
                message,
                edges: Default::default(),
            })
            .map_err(|e| invalid("Could not encode preview state.").caused_by(e))
        })
        .transpose()
}
fn current_preview_state(state: String, error: Option<String>) -> (String, Option<String>) {
    if state != "unavailable" {
        return (state, error);
    }
    if let Some(value) = error
        .as_deref()
        .and_then(|text| serde_json::from_str::<PreviewFailure>(text).ok())
        && value.policy == super::THUMBNAIL_POLICY
    {
        return (state, Some(value.message));
    }
    // Derived failures from another processing policy must not suppress the
    // first request to a newly capable decoder. Never rewrite rows on open.
    ("pending".into(), None)
}

#[cfg(all(test, feature = "fixture-probes", target_os = "macos"))]
pub fn preview_failure(catalog: &Catalog, key: ThumbnailKey) -> Result<Option<String>> {
    catalog.call(move |db| {
        let raw: Option<Option<String>> = db
            .query_row(
                "SELECT preview_error FROM assets WHERE id=? AND revision=?",
                params![key.asset_id, key.revision],
                |row| row.get(0),
            )
            .optional()?;
        let Some(raw) = raw else {
            return Ok(None);
        };
        Ok(edge_failure(raw.as_deref(), key.edge))
    })
}
pub fn preview_state_for_edge(
    catalog: &Catalog,
    key: ThumbnailKey,
    error: Option<String>,
) -> Result<()> {
    if !crate::rendition::supported_edge(key.edge) {
        return Err(invalid("Invalid preview tier."));
    }
    catalog.call(move |db| {
        let raw: Option<Option<String>> = db
            .query_row(
                "SELECT preview_error FROM assets WHERE id=? AND revision=?",
                params![key.asset_id, key.revision],
                |row| row.get(0),
            )
            .optional()?;
        let Some(raw) = raw else {
            return Ok(());
        };
        let mut edges = raw
            .and_then(|text| serde_json::from_str::<PreviewFailure>(&text).ok())
            .filter(|failure| failure.policy == super::THUMBNAIL_POLICY)
            .map(|failure| failure.edges)
            .unwrap_or_default();
        edges.retain(|edge, _| crate::rendition::supported_edge(*edge));
        if let Some(error) = error {
            edges.insert(key.edge, error.chars().take(512).collect());
        } else {
            edges.remove(&key.edge);
        }
        let (state, encoded) = if let Some(message) = edges.values().next().cloned() {
            (
                "unavailable",
                Some(
                    serde_json::to_string(&PreviewFailure {
                        policy: super::THUMBNAIL_POLICY.into(),
                        message,
                        edges,
                    })
                    .map_err(|error| invalid("Invalid preview state.").caused_by(error))?,
                ),
            )
        } else {
            ("ready", None)
        };
        let changed = db.execute(
            "UPDATE assets SET preview_state=?1,preview_error=?2 WHERE id=?3 AND revision=?4 AND (preview_state<>?1 OR preview_error IS NOT ?2)",
            params![state, encoded, key.asset_id, key.revision],
        )?;
        if changed != 0 { bump(db)?; }
        Ok(())
    })
}
#[derive(Clone, Copy)]
pub(super) enum CacheAccess {
    RecordUse,
    ReadOnly,
}

pub(super) fn cache_lookup(
    catalog: &Catalog,
    keys: &[&str],
    access: CacheAccess,
) -> Result<std::collections::HashSet<String>> {
    if keys.len() > super::service::MAX_CACHE_CANDIDATES
        || keys
            .iter()
            .any(|key| key.len() != 64 || !key.bytes().all(|b| b.is_ascii_hexdigit()))
    {
        return Err(invalid("Invalid bounded cache lookup."));
    }
    if keys.is_empty() {
        return Ok(Default::default());
    }
    let encoded = serde_json::to_string(keys).map_err(|_| invalid("Invalid cache candidates."))?;
    catalog.call(move |db| {
        let tx = db.transaction()?;
        let found = tx
            .prepare_cached("SELECT key FROM thumbnail_cache WHERE key IN (SELECT value FROM json_each(?))")?
            .query_map([&encoded], |row| row.get::<_, String>(0))?
            .collect::<rusqlite::Result<std::collections::HashSet<_>>>()?;
        if matches!(access, CacheAccess::RecordUse) && !found.is_empty() {
            tx.execute(
                "UPDATE thumbnail_cache SET last_used=? WHERE key IN (SELECT value FROM json_each(?))",
                params![now(), encoded],
            )?;
        }
        tx.commit()?;
        Ok(found)
    })
}

pub struct PreviewStatus {
    pub revision: String,
    pub presence: String,
    pub metadata_state: String,
    pub root_availability: String,
    error: Option<String>,
}
impl PreviewStatus {
    pub fn failure(&self, edge: u32) -> Option<String> {
        edge_failure(self.error.as_deref(), edge)
    }
}
fn edge_failure(raw: Option<&str>, edge: u32) -> Option<String> {
    raw.and_then(|text| serde_json::from_str::<PreviewFailure>(text).ok())
        .filter(|failure| failure.policy == super::THUMBNAIL_POLICY)
        .and_then(|failure| failure.edges.get(&edge).cloned())
}
pub fn preview_statuses(
    catalog: &Catalog,
    ids: Vec<String>,
) -> Result<std::collections::HashMap<String, PreviewStatus>> {
    if ids.len() > 64 {
        return Err(invalid("Too many preview identities."));
    }
    if ids.is_empty() {
        return Ok(Default::default());
    }
    let encoded =
        serde_json::to_string(&ids).map_err(|_| invalid("Invalid preview identities."))?;
    catalog.call(move|db| {
        Ok(db.prepare("SELECT a.id,a.revision,a.presence,a.metadata_state,a.preview_error,r.availability FROM assets a JOIN roots r ON r.id=a.root_id WHERE a.id IN (SELECT value FROM json_each(?))")?
            .query_map([encoded],|r|Ok((r.get(0)?,PreviewStatus {revision:r.get(1)?,presence:r.get(2)?,metadata_state:r.get(3)?,error:r.get(4)?,root_availability:r.get(5)?})))?
            .collect::<rusqlite::Result<_>>()?)
    })
}

pub fn cache_add(
    catalog: &Catalog,
    key: String,
    id: String,
    revision: String,
    edge: u32,
    bytes: i64,
) -> Result<Vec<String>> {
    const CACHE_BYTES: i64 = 256 * 1024 * 1024;
    catalog.call(move |db| {
        let tx = db.transaction()?;
        tx.execute(
            "INSERT INTO thumbnail_cache VALUES(?,?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET last_used=excluded.last_used",
            params![key, id, revision, edge, bytes, now()],
        )?;
        let mut total: i64 = tx.query_row("SELECT coalesce(sum(bytes),0) FROM thumbnail_cache", [], |r| r.get(0))?;
        let mut removed = Vec::new();
        // Avoid sorting and copying the entire index on every cache insert.
        if total > CACHE_BYTES {
            let mut oldest = tx.prepare("SELECT key,bytes FROM thumbnail_cache ORDER BY last_used,key")?;
            let mut rows = oldest.query([])?;
            while total > CACHE_BYTES {
                let Some(row) = rows.next()? else { break };
                removed.push(row.get::<_, String>(0)?);
                total -= row.get::<_, i64>(1)?;
            }
        }
        for obsolete in &removed {
            tx.execute("DELETE FROM thumbnail_cache WHERE key=?", [obsolete])?;
        }
        tx.commit()?;
        Ok(removed)
})
}
pub fn sample_assets(catalog: &Catalog, root_id: String) -> Result<Vec<(PathBuf, String)>> {
    catalog.call(move|db|{
    let raw=db.prepare("SELECT relative_native,content_digest FROM assets WHERE root_id=? AND presence='present' AND content_digest IS NOT NULL ORDER BY sequence LIMIT 8")?.query_map([root_id],|r|Ok((r.get::<_,Vec<u8>>(0)?,r.get::<_,String>(1)?)))?.collect::<rusqlite::Result<Vec<_>>>()?;
    raw.into_iter().map(|(p,r)|Ok((native::decode_path(&p)?,r))).collect()
})
}

// Cache index remains the durable, retryable ownership list until all file
// removals succeed. These operations never resolve or enumerate an original.
pub fn root_exists(catalog: &Catalog, id: String) -> Result<bool> {
    catalog.call(move |db| {
        Ok(
            db.query_row("SELECT EXISTS(SELECT 1 FROM roots WHERE id=?)", [id], |r| {
                r.get(0)
            })?,
        )
    })
}
pub fn maintenance_preview(
    catalog: &Catalog,
    target: MaintenanceTarget,
) -> Result<(MaintenancePreview, String)> {
    catalog.call(move |db| {
        let root_id = match &target { MaintenanceTarget::Library {root_id} => {
            if uuid::Uuid::parse_str(root_id).is_err() { return Err(invalid("Invalid library identity.")); } Some(root_id.clone())
        }, MaintenanceTarget::PreviewCache => None };
        let (root_label,root_display_path)=if let Some(id)=&root_id {db.query_row("SELECT label,display_path FROM roots WHERE id=?",[id],|r|Ok((Some(r.get::<_,String>(0)?),Some(r.get::<_,String>(1)?))))?} else {(None,None)};
        let asset_count = if let Some(id) = &root_id { db.query_row("SELECT count(*) FROM assets WHERE root_id=?", [id], |r|r.get(0))? } else {0};
        let (cached_previews, cache_bytes) = db.query_row("SELECT count(*),CAST(coalesce(sum(c.bytes),0) AS TEXT) FROM thumbnail_cache c JOIN assets a ON a.id=c.asset_id WHERE (?1 IS NULL OR a.root_id=?1)", [&root_id], |r| Ok((r.get(0)?,r.get(1)?)))?;
        let revision = db.query_row("SELECT CAST(revision AS TEXT) FROM library_state WHERE singleton=1",[],|r|r.get(0))?;
        Ok((MaintenancePreview {id:uuid::Uuid::new_v4().to_string(),target,root_label,root_display_path,asset_count,cached_previews,cache_bytes},revision))
    })
}
pub fn cache_keys(catalog: &Catalog, root: Option<String>, after: String) -> Result<Vec<String>> {
    catalog.call(move|db| Ok(db.prepare("SELECT c.key FROM thumbnail_cache c JOIN assets a ON a.id=c.asset_id WHERE (?1 IS NULL OR a.root_id=?1) AND c.key>?2 ORDER BY c.key LIMIT 256")?.query_map(params![root,after],|r|r.get(0))?.collect::<rusqlite::Result<_>>()?))
}
pub fn finish_maintenance(
    catalog: &Catalog,
    root: Option<String>,
    revision: String,
) -> Result<MaintenanceResult> {
    catalog.call(move |db| {
        let tx=db.transaction()?;
        let current: String=tx.query_row("SELECT CAST(revision AS TEXT) FROM library_state WHERE singleton=1",[],|r|r.get(0))?;
        if current!=revision { return Err(AppError::new(ErrorCode::Conflict,"The catalog changed. Review this action again. Already cleared previews can regenerate.")); }
        let cleared_entries = if let Some(id)=&root {
            if !tx.query_row("SELECT EXISTS(SELECT 1 FROM roots WHERE id=?)",[id],|r|r.get::<_,bool>(0))? {return Err(invalid("Unknown library root."));}
            tx.execute("DELETE FROM selections WHERE id IN (SELECT m.selection_id FROM selection_members m JOIN assets a ON a.id=m.asset_id WHERE a.root_id=?)",[id])?;
            let count=tx.execute("DELETE FROM thumbnail_cache WHERE asset_id IN (SELECT id FROM assets WHERE root_id=?)",[id])?;
            tx.execute("DELETE FROM scan_issues WHERE job_id IN (SELECT id FROM scans WHERE root_id=?)",[id])?;
            tx.execute("DELETE FROM scans WHERE root_id=?",[id])?;
            tx.execute("DELETE FROM directories WHERE root_id=?",[id])?;
            tx.execute("DELETE FROM assets WHERE root_id=?",[id])?;
            tx.execute("DELETE FROM roots WHERE id=?",[id])?;
            tx.execute("UPDATE roots SET is_base=1 WHERE id=(SELECT id FROM roots ORDER BY label,id LIMIT 1) AND NOT EXISTS(SELECT 1 FROM roots WHERE is_base=1)",[])?;
            count
        } else {
            let count=tx.execute("DELETE FROM thumbnail_cache",[])?;
            tx.execute("UPDATE assets SET preview_state='pending',preview_error=NULL WHERE preview_state='ready'",[])?;
            count
        };
        bump(&tx)?;tx.commit()?;
        Ok(MaintenanceResult {removed_root_id:root,cleared_entries:cleared_entries as u32})
    })
}

// Existing durable job rows, namespaced independently from scan UUIDs. No schema
// migration and, critically, no scan reconciliation/last_scan changes.
pub fn begin_thumbnail_job(catalog: &Catalog, root_id: String) -> Result<ScanJob> {
    catalog.call(move |db| {
        let initial = format!("thumbnail:initial:{root_id}");
        let unfinished:bool=db.query_row("SELECT EXISTS(SELECT 1 FROM scans WHERE id=? AND state NOT IN ('completed','partial'))",[&initial],|r|r.get(0))?;
        let id = if unfinished {initial} else {format!("thumbnail:{}", uuid::Uuid::new_v4())};
        db.execute("INSERT INTO scans(id,root_id,state,message,started_at) VALUES(?,?,'queued','Waiting to generate thumbnails',?) ON CONFLICT(id) DO UPDATE SET state='queued',discovered=0,indexed=0,skipped=0,errors=0,message=excluded.message", params![id,root_id,now()])?;
        db.execute("DELETE FROM scan_issues WHERE job_id=?",[&id])?;
        bump(db)?;
        Ok(db.query_row("SELECT * FROM scans WHERE id=?",[id],job_row)?)
    })
}

pub fn stop_initial_preparation(
    catalog: &Catalog,
    root: String,
    state: String,
    message: String,
) -> Result<bool> {
    catalog.call(move|db| {
        let changed=db.execute("UPDATE scans SET state=?,message=? WHERE id='thumbnail:initial:'||? AND state='queued'",params![state,message,root])?;
        if changed!=0 {bump(db)?;}
        Ok(changed!=0)
    })
}

pub fn initial_preparation_job(catalog: &Catalog, root: String) -> Result<Option<ScanJob>> {
    catalog.call(move |db| {
        Ok(db
            .query_row(
                "SELECT * FROM scans WHERE id='thumbnail:initial:'||?",
                [root],
                job_row,
            )
            .optional()?)
    })
}
pub fn thumbnail_inventory(
    catalog: &Catalog,
    root_id: String,
    pending_only: bool,
) -> Result<(i64, u32)> {
    catalog.call(move |db| {
        Ok(db.query_row(
            "SELECT coalesce(max(rowid),0),count(*) FROM assets WHERE root_id=? AND is_media=1 AND presence NOT IN ('excluded','missing') AND (NOT ? OR preview_state='pending')",
            params![root_id,pending_only],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )?)
    })
}
pub fn thumbnail_page(
    catalog: &Catalog,
    root_id: String,
    after: i64,
    high: i64,
    pending_only: bool,
) -> Result<Vec<(i64, ThumbnailKey)>> {
    catalog.call(move |db| Ok(db.prepare("SELECT rowid,id,revision FROM assets WHERE root_id=?1 AND is_media=1 AND presence NOT IN ('excluded','missing') AND rowid>?2 AND rowid<=?3 AND (NOT ?4 OR preview_state='pending') ORDER BY rowid LIMIT 64")?.query_map(params![root_id,after,high,pending_only],|row|Ok((row.get(0)?,ThumbnailKey {asset_id:row.get(1)?,revision:row.get(2)?,edge:256})))?.collect::<rusqlite::Result<_>>()?))
}
pub fn thumbnail_job_state(
    catalog: &Catalog,
    id: String,
    mut state: String,
    mut message: String,
) -> Result<()> {
    if !id.starts_with("thumbnail:") {
        return Err(invalid("Invalid thumbnail job."));
    }
    catalog.call(move |db| {
        if let Some(root)=id.strip_prefix("thumbnail:initial:")
            && matches!(state.as_str(),"completed"|"partial") {
            let pending:bool=db.query_row("SELECT EXISTS(SELECT 1 FROM assets WHERE root_id=? AND is_media=1 AND presence NOT IN ('excluded','missing') AND preview_state IN ('pending','placeholder'))",[root],|r|r.get(0))?;
            if pending {
                state="failed".into();
                message="Photos changed while previews were being prepared. Resume previews to include the remaining photos.".into();
            }
        }
        db.execute(
            "UPDATE scans SET state=?,message=? WHERE id=?",
            params![state, message, id],
        )?;
        bump(db)
    })
}
pub fn preview_dimensions(
    catalog: &Catalog,
    key: ThumbnailKey,
    width: u32,
    height: u32,
) -> Result<()> {
    catalog.call(move |db| { db.execute("UPDATE assets SET width=coalesce(width,?),height=coalesce(height,?) WHERE id=? AND revision=?",params![width,height,key.asset_id,key.revision])?; Ok(()) })
}

#[cfg(test)]
mod preview_policy_tests {
    use super::*;
    #[test]
    fn people_results_survive_reopen_but_never_follow_a_changed_photo_or_policy() {
        let owned = tempfile::tempdir().unwrap();
        let catalog = fixture_catalog(&owned);
        let ids = || vec!["fixture".to_owned()];
        let mut photo = CachedPhoto {
            id: "fixture".into(),
            revision: "revision".into(),
            rotation_version: 0,
            faces: vec![],
        };
        cache_photo(&catalog, photo.clone()).unwrap();
        assert_eq!(cache_hits(&catalog, ids()).unwrap(), ids());
        let empty = cache_page(&catalog, None, None).unwrap();
        assert_eq!(empty.checked, 1);
        assert!(empty.photos.is_empty());
        photo.faces.push(CachedMatch {
            key: uuid::Uuid::new_v4().to_string(),
            region: [0.1, 0.1, 0.2, 0.2],
        });
        cache_photo(&catalog, photo.clone()).unwrap();
        drop(catalog);
        let catalog = Catalog::open(owned.path().join("Fixture.stillharbour")).unwrap();
        let saved = cache_page(&catalog, Some("root".into()), None).unwrap();
        assert_eq!(saved.photos[0].faces[0].key, photo.faces[0].key);
        assert!(saved.photos[0].named_faces.is_empty());
        assert!(
            cache_page(&catalog, Some("other".into()), None)
                .unwrap()
                .photos
                .is_empty()
        );
        photo.rotation_version = 1;
        assert!(cache_photo(&catalog, photo.clone()).is_err());
        photo.rotation_version = 0;
        catalog
            .call(|db| {
                db.execute(
                    "UPDATE people_scan_cache SET policy='tiny416-055-recognition-v1'",
                    [],
                )?;
                Ok(())
            })
            .unwrap();
        assert!(cache_hits(&catalog, ids()).unwrap().is_empty());
        assert_eq!(cache_page(&catalog, None, None).unwrap().checked, 0);
        cache_photo(&catalog, photo.clone()).unwrap();
        catalog
            .call(|db| {
                db.execute("UPDATE assets SET revision='new'", [])?;
                Ok(())
            })
            .unwrap();
        assert!(cache_hits(&catalog, ids()).unwrap().is_empty());
        assert_eq!(cache_page(&catalog, None, None).unwrap().checked, 0);
        assert!(cache_photo(&catalog, photo.clone()).is_err());
        photo.revision = "new".into();
        cache_photo(&catalog, photo.clone()).unwrap();
        photo.faces[0].region[0] = 2.;
        assert!(cache_photo(&catalog, photo).is_err());
        clear_cache(&catalog, Some("root".into())).unwrap();
        assert!(cache_hits(&catalog, ids()).unwrap().is_empty());
        assert_eq!(asset(&catalog, "fixture".into()).unwrap().revision, "new");
    }

    fn fixture_catalog(owned: &tempfile::TempDir) -> Catalog {
        let catalog = Catalog::open(owned.path().join("Fixture.stillharbour")).unwrap();
        catalog.call(|db| {
            db.execute("INSERT INTO roots(id,label,native_path,display_path,mode,is_base,platform,volume,device,inode,availability,filter) VALUES('root','Fixture',x'01','Fixture','referenced',1,'fixture','fixture','fixture','fixture','offline','{}')", [])?;
            db.execute("INSERT INTO assets(id,root_id,relative_native,relative_path,folder_native,folder,name,stem,extension,native_file,bytes,revision,added_at,date,date_source,metadata_state,preview_state,presence,is_media,seen_scan) VALUES('fixture','root',x'01','photo.jpg',x'','','photo.jpg','photo','jpg','fixture',1,'revision','2026-11-02','','unavailable','ready','ready','present',1,'fixture')", [])?;
            Ok(())
        }).unwrap();
        catalog
    }

    #[test]
    fn both_v20_catalogs_retain_photo_data_and_refuse_modified_layouts() {
        for (people, old_view, tampered) in [
            (true, false, false),
            (false, false, false),
            (false, true, false),
            (false, false, true),
        ] {
            let owned = tempfile::tempdir().unwrap();
            let catalog = fixture_catalog(&owned);
            let path = catalog.native_path().to_owned();
            let id = catalog.summary().unwrap().id;
            catalog.call(move |db| {
                if people {
                    db.execute_batch("DROP VIEW photo_locations; DROP VIEW photo_metadata_issues;
                        DROP TABLE photo_corrections; DROP TABLE photo_correction_history;
                        INSERT INTO people_scan_cache VALUES('fixture','revision',0,'saved-policy','[]');")?;
                } else {
                    db.execute_batch(r#"DROP TABLE people_scan_cache;
                        INSERT INTO photo_corrections VALUES('fixture','revision',1,'{"creator":"Retained"}','','unavailable',NULL,NULL);
                        INSERT INTO photo_correction_history VALUES('fixture','revision',1,'{"creator":"Retained"}','now');"#)?;
                    if old_view || tampered {
                        db.execute_batch("DROP VIEW photo_metadata_issues;")?;
                        if tampered {
                            db.execute_batch("CREATE VIEW photo_metadata_issues AS SELECT 1;")?;
                        } else {
                            db.execute_batch(&include_str!("../catalog_v20_metadata_view.sql").replace("\r\n","\n"))?;
                        }
                    }
                }
                db.pragma_update(None, "user_version", 20)?;
                Ok(())
            }).unwrap();
            drop(catalog);
            let file = crate::filesystem::open_readonly(&path).unwrap();
            let identity = crate::filesystem::identity(&file).unwrap();
            let volume = native::volume_token(&file).unwrap();
            drop(file);
            let result = Catalog::open_bound_existing(path.clone(), identity, volume);
            let saved = std::fs::read_dir(owned.path())
                .unwrap()
                .map(|e| e.unwrap().path())
                .find(|p| {
                    p.file_name()
                        .unwrap()
                        .to_string_lossy()
                        .starts_with("pre-migration-v20-")
                });
            if tampered {
                assert!(matches!(result, Err(e) if e.code == ErrorCode::InvalidInput));
                assert!(saved.is_none());
                continue;
            }
            let catalog = result.unwrap();
            assert_eq!(catalog.summary().unwrap().id, id);
            assert_eq!(
                catalog.schema_fingerprint().unwrap(),
                crate::catalog::current_schema_fingerprint().unwrap()
            );
            let check = move |db: &Connection| -> Result<()> {
                if people {
                    let policy: String = db.query_row(
                        "SELECT policy FROM people_scan_cache WHERE asset_id='fixture'",
                        [],
                        |r| r.get(0),
                    )?;
                    assert_eq!(policy, "saved-policy");
                } else {
                    for table in ["photo_corrections", "photo_correction_history"] {
                        let creator: String = db.query_row(&format!("SELECT json_extract(edits,'$.creator') FROM {table} WHERE asset_id='fixture'"),[],|r|r.get(0))?;
                        assert_eq!(creator, "Retained");
                    }
                }
                Ok(())
            };
            let before = Connection::open_with_flags(
                saved.unwrap(),
                rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
            )
            .unwrap();
            check(&before).unwrap();
            catalog.call(move |db| check(db)).unwrap();
        }
    }

    #[test]
    fn rescanning_an_unchanged_file_refreshes_media_eligibility_without_replacing_its_id() {
        let owned = tempfile::tempdir().unwrap();
        let catalog = fixture_catalog(&owned);
        let discover = |media| {
            let item = Discovery {
                relative: "clip.webm".into(),
                revision: "unchanged".into(),
                native_file: "video".into(),
                links: 1,
                bytes: 123,
                modified: None,
                born: None,
                detected: None,
                media,
                placeholder: false,
            };
            discover_batch(&catalog, "root".into(), "scan".into(), vec![item]).unwrap()
        };
        let visible = || {
            catalog
                .call(|db| {
                    Ok(db.query_row(
                        "SELECT is_media FROM assets WHERE name='clip.webm'",
                        [],
                        |r| r.get::<_, bool>(0),
                    )?)
                })
                .unwrap()
        };
        let original = discover(false);
        assert!(!visible());
        let before = revision(&catalog).unwrap();
        assert_eq!(discover(true), original);
        assert!(visible());
        let updated = revision(&catalog).unwrap();
        assert_ne!(updated, before);
        assert_eq!(discover(true), original);
        assert_eq!(revision(&catalog).unwrap(), updated);
    }

    #[test]
    fn cache_keeps_entries_until_full_then_evicts_only_the_oldest_needed() {
        let owned = tempfile::tempdir().unwrap();
        let catalog = fixture_catalog(&owned);
        let add = |key: &str, mib: i64| {
            cache_add(
                &catalog,
                key.into(),
                "fixture".into(),
                "revision".into(),
                256,
                mib * 1024 * 1024,
            )
            .unwrap()
        };
        assert!(add("old", 1).is_empty());
        assert!(add("next", 2).is_empty());
        assert!(add("keep", 253).is_empty());
        catalog.call(|db| {
            db.execute("UPDATE thumbnail_cache SET last_used=CASE key WHEN 'old' THEN '1900' WHEN 'next' THEN '1901' ELSE '1902' END", [])?;
            Ok(())
        }).unwrap();
        assert_eq!(add("new", 2), ["old", "next"]);
        let retained = catalog
            .call(|db| {
                Ok(db.query_row(
                    "SELECT count(*) FROM thumbnail_cache WHERE key IN ('keep','new')",
                    [],
                    |r| r.get::<_, i64>(0),
                )?)
            })
            .unwrap();
        assert_eq!(retained, 2);
    }

    #[test]
    fn legacy_metadata_refresh_is_revision_bound_and_preserves_observations() {
        let owned = tempfile::tempdir().unwrap();
        let catalog = fixture_catalog(&owned);
        for (raw, legacy) in [
            (
                r#"[{"StillharbourMetadataPolicy":"windows-basic-v1"}]"#,
                true,
            ),
            (
                r#"[{"StillharbourMetadataPolicy":"windows-exif-v2"}]"#,
                true,
            ),
            (
                r#"[{"StillharbourMetadataPolicy":"windows-exif-v3"}]"#,
                true,
            ),
            (
                r#"[{"StillharbourMetadataPolicy":"windows-exif-v4"}]"#,
                true,
            ),
            (
                r#"[{"StillharbourMetadataPolicy":"windows-exif-v5"}]"#,
                false,
            ),
            (
                r#"[{"StillharbourMetadataPolicy":"video-v2","FileType":"MOV","VideoCodec":"Unknown"}]"#,
                cfg!(feature = "ffmpeg-probe"),
            ),
            (
                r#"[{"StillharbourMetadataPolicy":"video-v1","FileType":"MP4","VideoCodec":"H.264"}]"#,
                true,
            ),
            (
                r#"[{"StillharbourMetadataPolicy":"video-v2","FileType":"MP4","VideoCodec":"H.264"}]"#,
                false,
            ),
            (
                r#"[{"StillharbourMetadataPolicy":"video-v2","FileType":"AVI","VideoCodec":"Unknown"}]"#,
                false,
            ),
            (
                r#"[{"StillharbourMetadataPolicy":"ffmpeg-hevc-fixture-v1","FileType":"MP4","VideoCodec":"HEVC"}]"#,
                true,
            ),
            (
                r#"[{"StillharbourMetadataPolicy":"ffmpeg-ebml-fixture-v1","FileType":"WebM","VideoCodec":"AV1"}]"#,
                true,
            ),
            (
                r#"[{"StillharbourMetadataPolicy":"ffmpeg-video-fixture-v2","FileType":"WebM","VideoCodec":"AV1"}]"#,
                !cfg!(feature = "ffmpeg-probe"),
            ),
            ("not JSON", false),
        ].into_iter().map(|(raw, legacy)| (raw.to_owned(), legacy)).chain(std::iter::once((serde_json::json!([{"StillharbourMetadataPolicy":"windows-basic-v1","Padding":"x".repeat(1024*1024)}]).to_string(), false))) {
            let before = raw.to_owned();
            catalog
                .call(move |db| {
                    db.execute("UPDATE assets SET raw_metadata=?", [&before])?;
                    Ok(())
                })
                .unwrap();
            assert_eq!(
                legacy_metadata(&catalog, "fixture".into(), "revision".into()).unwrap(),
                legacy
            );
            assert!(legacy_metadata(&catalog, "fixture".into(), "stale".into()).is_err());
            let retained = catalog
                .call(|db| {
                    Ok(db.query_row(
                        "SELECT raw_metadata FROM assets WHERE id='fixture'",
                        [],
                        |r| r.get::<_, String>(0),
                    )?)
                })
                .unwrap();
            assert_eq!(retained, raw);
        }
    }
    #[test]
    fn display_projection_matches_oriented_previews_without_rewriting_legacy_rows() {
        let mut db = Connection::open_in_memory().unwrap();
        migrate(&mut db).unwrap();
        db.execute("INSERT INTO roots(id,label,native_path,display_path,mode,is_base,platform,volume,device,inode,availability,filter) VALUES('root','Fixture',x'01','Fixture','referenced',1,'fixture','fixture','fixture','fixture','offline','{}')", []).unwrap();
        db.execute("INSERT INTO assets(id,root_id,relative_native,relative_path,folder_native,folder,name,stem,extension,native_file,bytes,revision,added_at,date,date_source,metadata_state,preview_state,presence,is_media,seen_scan,width,height) VALUES('fixture','root',x'01','portrait.jpg',x'','','portrait.jpg','portrait','jpg','fixture',1,'revision','2026-10-29','','unavailable','ready','ready','present',1,'fixture',4032,3024)", []).unwrap();
        for orientation in 1..=8 {
            let raw = serde_json::json!([{"ImageWidth":4032,"ImageHeight":3024,"Orientation":orientation}]).to_string();
            db.execute("UPDATE assets SET raw_metadata=?", [&raw])
                .unwrap();
            let changes = db.total_changes();
            let asset = db
                .query_row(
                    &format!("SELECT {ASSET_COLUMNS} FROM assets"),
                    [],
                    asset_row,
                )
                .unwrap();
            let expected = if orientation >= 5 {
                (Some(3024), Some(4032))
            } else {
                (Some(4032), Some(3024))
            };
            assert_eq!(
                (asset.width, asset.height),
                expected,
                "orientation {orientation}"
            );
            assert_eq!(
                db.total_changes(),
                changes,
                "browsing must not rewrite a catalog"
            );
            assert_eq!(
                db.query_row("SELECT width,height FROM assets", [], |r| Ok((
                    r.get::<_, u32>(0)?,
                    r.get::<_, u32>(1)?
                )))
                .unwrap(),
                (4032, 3024)
            );
        }
    }

    #[test]
    fn orientation_projection_retains_unknown_and_already_oriented_geometry() {
        let db = Connection::open_in_memory().unwrap();
        super::super::catalog_metadata::migrate_rotations(&db).unwrap();
        // Exercise the real projection/mapper against bounded, untrusted retained
        // metadata without involving a source path or writable catalog.
        let fields = "'fixture' AS id,'root' AS root_id,'photo.jpg' AS name,'' AS relative_path,'' AS folder,'jpg' AS extension,NULL AS detected_format,1 AS bytes,'' AS date,'unavailable' AS date_source,NULL AS raw_date,NULL AS offset,NULL AS modified_at,NULL AS born_at,'' AS added_at,'revision' AS revision,'present' AS presence,?1 AS width,?2 AS height,NULL AS camera,'ready' AS metadata_state,NULL AS metadata_error,'ready' AS preview_state,NULL AS preview_error,0 AS favorite,0 AS rating,'[]' AS tags,?3 AS raw_metadata";
        for (width, height, raw, expected) in [
            (Some(4032), Some(3024), "not JSON", (Some(4032), Some(3024))),
            (Some(4032), Some(3024), "[]", (Some(4032), Some(3024))),
            (
                Some(4032),
                Some(3024),
                r#"[{"ImageWidth":4032,"ImageHeight":3024,"Orientation":"6bad"}]"#,
                (Some(4032), Some(3024)),
            ),
            (
                Some(4032),
                Some(3024),
                r#"[{"Orientation":6}]"#,
                (Some(4032), Some(3024)),
            ),
            (
                Some(4032),
                Some(3024),
                r#"[{"ImageWidth":"4032","ImageHeight":"3024","Orientation":"6"}]"#,
                (Some(3024), Some(4032)),
            ),
            (
                Some(3024),
                Some(4032),
                r#"[{"ImageWidth":4032,"ImageHeight":3024,"Orientation":6}]"#,
                (Some(3024), Some(4032)),
            ),
            (
                None,
                Some(4032),
                r#"[{"ImageWidth":4032,"ImageHeight":3024,"Orientation":6}]"#,
                (None, Some(4032)),
            ),
        ] {
            let asset = db
                .query_row(
                    &format!("SELECT {ASSET_COLUMNS} FROM (SELECT {fields})"),
                    params![width, height, raw],
                    asset_row,
                )
                .unwrap();
            assert_eq!((asset.width, asset.height), expected, "{raw}");
        }
    }

    #[test]
    fn legacy_failures_retry_but_current_failures_are_suppressed_and_envelope_stays_private() {
        assert_eq!(
            current_preview_state("unavailable".into(), Some("Legacy HEIC unsupported".into())),
            ("pending".into(), None)
        );
        let message = Some("This file cannot be previewed.".to_owned());
        let encoded = encode_preview_error(message.clone()).unwrap();
        assert_eq!(
            current_preview_state("unavailable".into(), encoded),
            ("unavailable".into(), message)
        );
        for policy in [
            "old-policy",
            "p2-v2-bounded-pyramid-srgb8-preview",
            "p2-v8-cr2-embedded-preview",
            "p2-v10-mp4-keyframe-preview",
        ] {
            let other = serde_json::to_string(&PreviewFailure {
                edges: Default::default(),
                policy: policy.into(),
                message: "legacy".into(),
            })
            .unwrap();
            assert_eq!(
                current_preview_state("unavailable".into(), Some(other)),
                ("pending".into(), None)
            );
        }
        assert_eq!(
            current_preview_state("ready".into(), None),
            ("ready".into(), None)
        );
    }
    #[test]
    #[cfg(all(feature = "fixture-probes", target_os = "macos"))]
    fn tier_failures_and_thumbnail_recovery_never_reconcile_scan_inventory() {
        let owned = tempfile::tempdir().unwrap();
        let catalog = Catalog::open(owned.path().join("fixture.stillharbour")).unwrap();
        let fixture =
            super::super::performance_probe::seed_catalog(&catalog, owned.path(), 10_000).unwrap();
        let roots = fixture["rootIds"].as_array().unwrap();
        let root = roots[0].as_str().unwrap().to_owned();
        let asset = asset(&catalog, "70000000-0000-4000-8000-000000000001".into()).unwrap();
        let tiny = ThumbnailKey {
            asset_id: asset.id,
            revision: asset.revision,
            edge: 32,
        };
        let clear = ThumbnailKey {
            edge: 512,
            ..tiny.clone()
        };
        preview_state_for_edge(&catalog, clear.clone(), Some("Clear budget".into())).unwrap();
        assert!(preview_failure(&catalog, tiny.clone()).unwrap().is_none());
        preview_state_for_edge(&catalog, tiny.clone(), None).unwrap();
        assert_eq!(
            preview_failure(&catalog, clear.clone()).unwrap().as_deref(),
            Some("Clear budget")
        );
        preview_state_for_edge(&catalog, tiny.clone(), Some("Tiny failure".into())).unwrap();
        preview_state_for_edge(&catalog, clear.clone(), None).unwrap();
        assert_eq!(
            preview_failure(&catalog, tiny).unwrap().as_deref(),
            Some("Tiny failure")
        );
        assert!(preview_failure(&catalog, clear).unwrap().is_none());
        let before = query(&catalog, AssetQuery::default(), None, 1)
            .unwrap()
            .total;
        let queued = begin_thumbnail_job(&catalog, root.clone()).unwrap();
        let active = begin_thumbnail_job(&catalog, root.clone()).unwrap();
        thumbnail_job_state(&catalog, active.id.clone(), "running".into(), "Test".into()).unwrap();
        assert!(
            finish_job(
                &catalog,
                active.id.clone(),
                "completed".into(),
                "Test".into()
            )
            .is_err()
        );
        assert!(recover_jobs(&catalog).unwrap().is_empty());
        for id in [queued.id, active.id] {
            assert_eq!(job(&catalog, id).unwrap().state, "interrupted");
        }
        assert_eq!(
            query(&catalog, AssetQuery::default(), None, 1)
                .unwrap()
                .total,
            before
        );
        assert!(
            super::root(&catalog, root)
                .unwrap()
                .view
                .last_scan
                .is_none()
        );
    }
}
