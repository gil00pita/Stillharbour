use super::{RotationDirection, bump, conflict, identity, next, store};
use crate::{domain::Result, library::model::PhotoRotation};
use rusqlite::{Connection, OptionalExtension, params};

pub(crate) fn migrate(db: &Connection) -> Result<()> {
    // Versions are consecutive per asset. Policy 1 applies clockwise quarter
    // turns to the EXIF-oriented view, preserving the decoded colour space.
    db.execute_batch(
        "CREATE TABLE photo_rotations (
            asset_id TEXT NOT NULL, version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 2147483647),
            source_revision TEXT NOT NULL, turns INTEGER NOT NULL CHECK(turns IN (0,1,2,3)),
            basis_width INTEGER, basis_height INTEGER, policy INTEGER NOT NULL CHECK(policy=1),
            recorded_at TEXT NOT NULL, PRIMARY KEY(asset_id,version)
        ) STRICT;
        CREATE TRIGGER rotation_no_update BEFORE UPDATE ON photo_rotations
          BEGIN SELECT RAISE(ABORT,'Retain rotation history'); END;
        CREATE TRIGGER rotation_no_delete BEFORE DELETE ON photo_rotations
          BEGIN SELECT RAISE(ABORT,'Retain rotation history'); END;",
    )?;
    Ok(())
}

pub(super) fn save(
    db: &mut Connection,
    id: &str,
    revision: &str,
    expected_version: u32,
    direction: RotationDirection,
) -> Result<PhotoRotation> {
    identity(id)?;
    let tx = db.transaction()?;
    let asset = tx.query_row(
        &format!("SELECT {} FROM assets WHERE id=? AND revision=? AND is_media=1 AND lower(extension)<>'mp4'", store::ASSET_COLUMNS),
        params![id, revision],
        store::asset_row,
    ).optional()?.ok_or_else(conflict)?;
    let current = asset.rotation.unwrap_or(PhotoRotation {
        version: 0,
        turns: 0,
        source_changed: false,
    });
    if expected_version != current.version {
        return Err(conflict());
    }
    let delta = match direction {
        RotationDirection::Left => 3,
        RotationDirection::Right => 1,
    };
    let rotation = PhotoRotation {
        version: next(current.version)?,
        turns: (current.turns + delta) % 4,
        source_changed: false,
    };
    tx.execute(
        "INSERT INTO photo_rotations(asset_id,version,source_revision,turns,basis_width,basis_height,policy,recorded_at)
         VALUES(?,?,?,?,?,?,1,?)",
        params![id, rotation.version, revision, rotation.turns, asset.width, asset.height, store::now()],
    )?;
    bump(&tx)?;
    tx.commit()?;
    Ok(rotation)
}
