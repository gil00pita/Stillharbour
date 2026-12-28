//! Disposable detection geometry. This never creates a confirmed name or tag.
use super::*;

// Bump when the preview geometry, detector or grouping policy changes.
const POLICY: &str = "tiny416-055-recognition-v1";
const VALID: &str = "c.policy=?1 AND c.revision=a.revision AND a.is_media=1
 AND a.presence='present' AND c.rotation_version=coalesce((SELECT version FROM photo_rotations
 WHERE asset_id=a.id ORDER BY version DESC LIMIT 1),0)";

pub(super) fn migrate(db: &Connection) -> Result<()> {
    db.execute_batch(
        "CREATE TABLE people_scan_cache (
        asset_id TEXT PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
        revision TEXT NOT NULL, rotation_version INTEGER NOT NULL,
        policy TEXT NOT NULL,
        faces TEXT NOT NULL CHECK(length(CAST(faces AS BLOB))<=8192 AND json_valid(faces)
          AND json_type(faces)='array' AND json_array_length(faces)<=16)
    ) STRICT;",
    )?;
    Ok(())
}

fn validate(faces: &[CachedMatch]) -> Result<()> {
    if faces.len() > 16 {
        return Err(invalid("Too many face positions."));
    }
    for face in faces {
        uuid::Uuid::parse_str(&face.key).map_err(|_| invalid("Invalid face group."))?;
        people::position(face.region)?;
    }
    Ok(())
}

pub(in crate::library) fn cache_photo(catalog: &Catalog, photo: CachedPhoto) -> Result<()> {
    validate(&photo.faces)?;
    if photo.id.len() > 128 || photo.revision.len() > 512 {
        return Err(invalid("Invalid face scan photo."));
    }
    let faces = serde_json::to_string(&photo.faces).map_err(|_| invalid("Invalid face scan."))?;
    catalog.call(move |db| {
        let changed = db.execute("INSERT INTO people_scan_cache(asset_id,revision,rotation_version,policy,faces)
            SELECT a.id,a.revision,?3,?4,?5 FROM assets a WHERE a.id=?1 AND a.revision=?2
            AND a.is_media=1 AND a.presence='present' AND ?3=coalesce((SELECT version FROM photo_rotations
            WHERE asset_id=a.id ORDER BY version DESC LIMIT 1),0)
            ON CONFLICT(asset_id) DO UPDATE SET revision=excluded.revision,
            rotation_version=excluded.rotation_version,policy=excluded.policy,faces=excluded.faces",
            params![photo.id,photo.revision,photo.rotation_version,POLICY,faces])?;
        if changed == 0 { return Err(AppError::new(ErrorCode::Conflict,"This photo changed during the face scan. Scan changes to try again.")); }
        Ok(())
    })
}

pub(in crate::library) fn cache_hits(catalog: &Catalog, ids: Vec<String>) -> Result<Vec<String>> {
    if ids.len() > 240 || ids.iter().any(|id| id.len() > 128) {
        return Err(invalid("Invalid face scan page."));
    }
    let ids = serde_json::to_string(&ids).map_err(|_| invalid("Invalid face scan page."))?;
    catalog.call(move |db| {
        let sql = format!(
            "SELECT a.id FROM assets a JOIN people_scan_cache c ON c.asset_id=a.id
            WHERE {VALID} AND a.id IN (SELECT value FROM json_each(?2))"
        );
        let mut query = db.prepare_cached(&sql)?;
        let rows = query.query_map(params![POLICY, ids], |row| row.get(0))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    })
}

pub(in crate::library) fn cache_page(
    catalog: &Catalog,
    root: Option<String>,
    after: Option<String>,
) -> Result<PeopleCachePage> {
    if root.as_ref().is_some_and(|id| id.len() > 128)
        || after.as_ref().is_some_and(|id| id.len() > 128)
    {
        return Err(invalid("Invalid face scan scope."));
    }
    catalog.call(move |db| {
        let source = format!(
            "FROM people_scan_cache c JOIN assets a ON a.id=c.asset_id
            WHERE {VALID} AND (?2 IS NULL OR a.root_id=?2)"
        );
        let checked = if after.is_none() {
            db.query_row(
                &format!("SELECT count(*) {source}"),
                params![POLICY, root],
                |row| row.get(0),
            )?
        } else {
            0
        };
        let mut query = db.prepare_cached(&format!(
            "SELECT c.asset_id,c.faces {source}
            AND c.asset_id>?3 AND c.faces<>'[]' ORDER BY c.asset_id LIMIT 65"
        ))?;
        let mut assets =
            db.prepare_cached(&format!("SELECT {ASSET_COLUMNS} FROM assets WHERE id=?"))?;
        let mut photos = Vec::new();
        let mut next = None;
        let mut rows = query.query(params![POLICY, root, after.unwrap_or_default()])?;
        while let Some(row) = rows.next()? {
            if photos.len() == 64 {
                next = photos
                    .last()
                    .map(|photo: &CachedPersonPhoto| photo.asset.id.clone());
                break;
            }
            let id: String = row.get(0)?;
            let raw: String = row.get(1)?;
            if raw.len() > 8192 {
                return Err(invalid("Invalid cached faces."));
            }
            let faces: Vec<CachedMatch> =
                serde_json::from_str(&raw).map_err(|_| invalid("Invalid cached faces."))?;
            validate(&faces)?;
            let asset = assets.query_row([id], asset_row)?;
            let named_faces = people::named_faces(db, &asset)?;
            photos.push(CachedPersonPhoto {
                asset,
                named_faces,
                faces,
            });
        }
        Ok(PeopleCachePage {
            checked,
            photos,
            next,
        })
    })
}

pub(in crate::library) fn clear_cache(catalog: &Catalog, root: Option<String>) -> Result<()> {
    catalog.call(move |db| {
        db.execute("DELETE FROM people_scan_cache WHERE ?1 IS NULL OR asset_id IN (SELECT id FROM assets WHERE root_id=?1)",[root])?;
        Ok(())
    })
}
