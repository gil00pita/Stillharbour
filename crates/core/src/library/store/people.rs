//! Explicitly reviewed names only. Neither the matcher nor its descriptors are persisted.
use super::*;

pub(super) fn migrate(db: &Connection) -> Result<()> {
    db.execute_batch(
        "CREATE TABLE photo_face_names (
            asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
            source_revision TEXT NOT NULL, label TEXT NOT NULL CHECK(length(CAST(label AS BLOB)) BETWEEN 1 AND 128),
            x INTEGER NOT NULL, y INTEGER NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL,
            CHECK(x>=0 AND y>=0 AND w>0 AND h>0 AND x+w<=1000000 AND y+h<=1000000),
            PRIMARY KEY(asset_id,label), UNIQUE(asset_id,x,y,w,h)
        ) STRICT;
        CREATE TRIGGER retire_face_names AFTER UPDATE OF tags,revision ON assets
        WHEN NEW.revision<>OLD.revision OR NEW.tags<>OLD.tags
        BEGIN
          DELETE FROM photo_face_names WHERE asset_id=NEW.id AND (
            source_revision<>NEW.revision OR label NOT IN (SELECT value FROM json_each(NEW.tags))
          );
        END;",
    )?;
    Ok(())
}

// Millionths of the centred square around the EXIF-oriented preview. Quarter
// turns are exact, including for a face touching the edge of a portrait.
const SIDE: i64 = 1_000_000;
type Rect = [i64; 4];

fn rotate(mut rect: Rect, turns: u8) -> Rect {
    for _ in 0..turns {
        let [x, y, w, h] = rect;
        rect = [SIDE - y - h, x, h, w];
    }
    rect
}

pub(super) fn position(region: [f64; 4]) -> Result<Rect> {
    let [x, y, w, h] = region;
    if region
        .iter()
        .any(|n| !n.is_finite() || !(0.0..=1.0).contains(n))
        || x + w > 1.0 + 1e-9
        || y + h > 1.0 + 1e-9
    {
        return Err(invalid("Invalid face position."));
    }
    let units = |v: f64| (v * SIDE as f64).round() as i64;
    let (left, top) = (units(x), units(y));
    let (width, height) = (units(x + w) - left, units(y + h) - top);
    if width == 0 || height == 0 {
        return Err(invalid("Empty face position."));
    }
    Ok([left, top, width, height])
}

fn turns(asset: &AssetSummary) -> u8 {
    asset.rotation.as_ref().map_or(0, |r| r.turns)
}

pub(super) fn named_faces(db: &Connection, asset: &AssetSummary) -> Result<Vec<NamedFace>> {
    let mut query = db.prepare_cached(
        "SELECT label,x,y,w,h FROM photo_face_names WHERE asset_id=? AND source_revision=?
         ORDER BY label LIMIT 65",
    )?;
    let rows = query.query_map(params![asset.id, asset.revision], |r| {
        let rect = [r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?];
        Ok(NamedFace {
            name: r.get(0)?,
            region: rotate(rect, turns(asset)).map(|v| v as f64 / SIDE as f64),
        })
    })?;
    let faces = rows.collect::<rusqlite::Result<Vec<_>>>()?;
    if faces.len() > 64
        || faces
            .iter()
            .any(|face| !asset.tags.contains(&face.name) || position(face.region).is_err())
    {
        return Err(invalid("Invalid saved face positions."));
    }
    Ok(faces)
}

fn conflict() -> AppError {
    AppError::new(
        ErrorCode::Conflict,
        "The photo, name or face position changed. Review the photo again.",
    )
}

// A slightly shifted detection must not silently give the same face a second name.
fn overlaps([x, y, w, h]: Rect, [a, b, c, d]: Rect) -> bool {
    let area = ((x + w).min(a + c) - x.max(a)).max(0) * ((y + h).min(b + d) - y.max(b)).max(0);
    area * 2 >= w * h + c * d - area
}

pub(in crate::library) fn save_person(
    catalog: &Catalog,
    photos: Vec<ReviewedFace>,
    previous: Option<String>,
    name: Option<String>,
) -> Result<u32> {
    if photos.is_empty() || photos.len() > 5000 || previous.as_ref().is_some_and(|s| s.len() > 128)
    {
        return Err(invalid("Invalid person review."));
    }
    let photos = photos
        .into_iter()
        .map(|photo| MergeFace {
            photo,
            previous: previous.clone(),
        })
        .collect();
    save_review(catalog, photos, name, false)
}

pub(in crate::library) fn merge_people(
    catalog: &Catalog,
    photos: Vec<MergeFace>,
    name: String,
) -> Result<u32> {
    save_review(catalog, photos, Some(name), true)
}

fn save_review(
    catalog: &Catalog,
    photos: Vec<MergeFace>,
    name: Option<String>,
    merging: bool,
) -> Result<u32> {
    if photos.is_empty() || photos.len() > 5000 {
        return Err(invalid("Select between one and 5,000 photos."));
    }
    let invalid_name =
        |s: &str| s.is_empty() || s.trim() != s || s.len() > 128 || s.chars().any(char::is_control);
    if photos.iter().any(|item| {
        (item.previous.is_none() && name.is_none())
            || item.previous.as_deref().is_some_and(invalid_name)
    }) || name.as_deref().is_some_and(invalid_name)
    {
        return Err(invalid("Use a nonempty person name of up to 128 bytes."));
    }
    catalog.call(move |db| {
        let tx = db.transaction()?;
        let formats = still_extensions();
        let mut ids = std::collections::HashSet::new();
        let mut check = tx.prepare(&format!(
            "SELECT {ASSET_COLUMNS} FROM assets WHERE id=? AND revision=? AND is_media=1 AND presence='present'"
        ))?;
        for MergeFace { photo, previous } in &photos {
            if photo.id.len() > 64 || photo.revision.len() > 256 {
                return Err(invalid("Invalid photo reference."));
            }
            let rect = position(photo.region)?;
            let asset = check.query_row(params![photo.id, photo.revision], asset_row).optional()?.ok_or_else(conflict)?;
            if !ids.insert(&photo.id)
                || asset.rotation.as_ref().map_or(0, |r| r.version) != photo.rotation_version
                || !formats.contains(&asset.extension.to_ascii_lowercase().as_str())
                || asset.detected_format.as_ref().is_some_and(|kind| !formats.contains(&kind.to_ascii_lowercase().as_str()))
                || previous.as_ref().is_some_and(|old| !asset.tags.contains(old))
            {
                return Err(conflict());
            }
            let expected = previous.as_ref().or(name.as_ref());
            let mut matched = false;
            for saved in named_faces(&tx, &asset)? {
                let existing = position(saved.region)?;
                if Some(&saved.name) == expected {
                    matched = true;
                    if rect != existing {
                        return Err(conflict());
                    }
                } else if Some(&saved.name) == name.as_ref() || overlaps(rect, existing) {
                    return Err(conflict());
                }
            }
            // A stale merge must never replace a whole-photo tag that lost its face link.
            if merging && previous.is_some() && !matched {
                return Err(conflict());
            }
            let [x,y,w,h] = rotate(rect, (4 - turns(&asset)) % 4);
            let mut tags = asset.tags;
            tags.retain(|tag| Some(tag) != previous.as_ref());
            tags.extend(name.iter().cloned());
            tags.sort();
            tags.dedup();
            if tags.len() > 64 {
                return Err(invalid("Adding these tags would exceed the 64-tag limit. No tags were changed."));
            }
            let json = serde_json::to_string(&tags).map_err(|e| invalid("Invalid tags.").caused_by(e))?;
            // The trigger retires the old name. Any failed insert rolls back
            // the entire review, including ordinary tag history and overrides.
            tx.prepare_cached("UPDATE assets SET tags=? WHERE id=?")?.execute(params![json, photo.id])?;
            if let Some(label) = &name {
                tx.prepare_cached(
                    "INSERT INTO photo_face_names(asset_id,source_revision,label,x,y,w,h)
                     VALUES(?,?,?,?,?,?,?) ON CONFLICT(asset_id,label) DO NOTHING",
                )?.execute(params![photo.id, photo.revision, label, x,y,w,h])?;
            }
        }
        drop(check);
        bump(&tx)?;
        tx.commit()?;
        Ok(photos.len() as u32)
    })
}
