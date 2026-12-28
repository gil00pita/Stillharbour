//! Revision-bound catalog edits. The embedded observation remains in raw_metadata.
use super::*;

pub(crate) fn migrate(db: &Connection) -> Result<()> {
    db.execute_batch(r#"
    CREATE TABLE photo_corrections (
      asset_id TEXT PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
      revision TEXT NOT NULL, version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 2147483647),
      edits TEXT NOT NULL CHECK(json_valid(edits) AND length(edits)<=8192),
      base_date TEXT NOT NULL, base_source TEXT NOT NULL, base_offset TEXT, base_camera TEXT
    ) STRICT;
    CREATE TABLE photo_correction_history (
      asset_id TEXT NOT NULL, revision TEXT NOT NULL, version INTEGER NOT NULL,
      edits TEXT NOT NULL CHECK(json_valid(edits)), recorded_at TEXT NOT NULL,
      PRIMARY KEY(asset_id,version)
    ) STRICT;
    CREATE TRIGGER correction_history_no_update BEFORE UPDATE ON photo_correction_history
      BEGIN SELECT RAISE(ABORT,'Retain correction history'); END;
    CREATE TRIGGER correction_history_no_delete BEFORE DELETE ON photo_correction_history
      BEGIN SELECT RAISE(ABORT,'Retain correction history'); END;
    CREATE VIEW photo_locations AS
      SELECT p.sequence,p.latitude,p.longitude,s.min_lat,s.max_lat,s.min_lon,s.max_lon FROM asset_locations p JOIN asset_spatial s ON s.sequence=p.sequence
      WHERE NOT EXISTS(SELECT 1 FROM assets a JOIN photo_corrections c ON c.asset_id=a.id AND c.revision=a.revision
        WHERE a.sequence=p.sequence AND json_extract(c.edits,'$.latitude') IS NOT NULL)
      UNION ALL
      SELECT a.sequence,json_extract(c.edits,'$.latitude'),CASE json_extract(c.edits,'$.longitude')
        WHEN 180 THEN -180 ELSE json_extract(c.edits,'$.longitude') END,
        json_extract(c.edits,'$.latitude'),json_extract(c.edits,'$.latitude'),
        CASE json_extract(c.edits,'$.longitude') WHEN 180 THEN -180 ELSE json_extract(c.edits,'$.longitude') END,
        CASE json_extract(c.edits,'$.longitude') WHEN 180 THEN -180 ELSE json_extract(c.edits,'$.longitude') END
      FROM photo_corrections c JOIN assets a ON a.id=c.asset_id AND a.revision=c.revision
      WHERE json_extract(c.edits,'$.latitude') IS NOT NULL;
    "#)?;
    create_issue_view(db)
}

pub(crate) fn create_issue_view(db: &Connection) -> Result<()> {
    db.execute_batch(r#"
    CREATE VIEW photo_metadata_issues AS
      WITH observations AS (
        SELECT a.id AS asset_id,a.sequence AS seq,a.tags,a.camera,a.date_source,a.raw_date,
          a.metadata_state,a.metadata_error,a.extension,
          CASE WHEN length(CAST(a.raw_metadata AS BLOB))<=1048576 AND json_valid(a.raw_metadata) THEN a.raw_metadata ELSE '[]' END AS raw,
          coalesce(c.edits,'{}') AS edits
        FROM assets a LEFT JOIN photo_corrections c ON a.id=c.asset_id AND a.revision=c.revision
        WHERE a.is_media=1
      ), fields AS (
        SELECT *, (metadata_state='ready' AND metadata_error IS NULL AND json_type(raw,'$[0]') IS 'object'
          AND coalesce(json_extract(raw,'$[0].ExifPartial'),0)=0
          AND coalesce(json_extract(raw,'$[0].StillharbourMetadataPolicy'),'') IN
             ('windows-exif-v2','windows-exif-v3','windows-exif-v4','windows-exif-v5','exiftool-v2')
          AND extension NOT IN ('mp4','mov','avi','m4v','3gp','3g2','webm','mkv')) AS known,
          json_extract(raw,'$[0].GPSLatitude') IS NOT NULL OR json_extract(raw,'$[0].GPSLongitude') IS NOT NULL AS observed_gps,
          date_source IN ('embedded_original','embedded_created','catalog','capture') AS dated,
          json_extract(raw,'$[0].StillharbourMetadataPolicy') IN ('windows-exif-v5','exiftool-v2') AS attribution_read
        FROM observations
      )
      SELECT asset_id,
        known AND NOT observed_gps AND json_extract(edits,'$.latitude') IS NULL AS location,
        known AND NOT dated AND nullif(trim(raw_date),'') IS NULL AS capture,
        known AND nullif(trim(camera),'') IS NULL AS camera,
        json_array_length(tags)=0 AS tags,
        known AND attribution_read AND coalesce(nullif(trim(json_extract(edits,'$.creator')),''),nullif(trim(json_extract(raw,'$[0].Creator')),''),nullif(trim(json_extract(raw,'$[0].Artist')),'')) IS NULL AS creator,
        known AND attribution_read AND coalesce(nullif(trim(json_extract(edits,'$.copyright')),''),nullif(trim(json_extract(raw,'$[0].Copyright')),''),nullif(trim(json_extract(raw,'$[0].Rights')),'')) IS NULL AS copyright,
        (known AND ((NOT dated AND nullif(trim(raw_date),'') IS NOT NULL) OR
          (observed_gps AND json_extract(edits,'$.latitude') IS NULL AND NOT EXISTS(SELECT 1 FROM asset_locations p WHERE p.sequence=seq)))) AS invalid,
        NOT known OR NOT coalesce(attribution_read,0) AS unknown
      FROM fields;
    "#)?;
    Ok(())
}

const ISSUES: [(MetadataIssue, &str); 8] = [
    (MetadataIssue::Location, "location"),
    (MetadataIssue::Capture, "capture"),
    (MetadataIssue::Camera, "camera"),
    (MetadataIssue::Tags, "tags"),
    (MetadataIssue::Creator, "creator"),
    (MetadataIssue::Copyright, "copyright"),
    (MetadataIssue::Invalid, "invalid"),
    (MetadataIssue::Unknown, "unknown"),
];

pub(super) fn filter(query: &AssetQuery, sql: &mut String, values: &mut Vec<Value>) -> Result<()> {
    if let Some(issue) = query.metadata_issue {
        let column = ISSUES
            .iter()
            .find(|x| x.0 == issue)
            .ok_or_else(|| invalid("Unknown issue."))?
            .1;
        sql.push_str(&format!(
            " AND assets.id IN (SELECT asset_id FROM photo_metadata_issues WHERE {column})"
        ));
    }
    if let Some(camera) = query.camera.as_deref().filter(|s| !s.is_empty()) {
        if camera.len() > 512 || camera.chars().any(char::is_control) {
            return Err(invalid("Invalid camera filter."));
        }
        sql.push_str(" AND assets.camera LIKE ? ESCAPE '\\'");
        values.push(format!("%{}%", store::escape_like(camera)).into());
    }
    Ok(())
}

pub(crate) fn detail(db: &Connection, id: &str, revision: &str) -> Result<CorrectionDetail> {
    let (version,edits):(u32,Option<String>)=db.query_row(
        "SELECT coalesce(c.version,0),CASE WHEN c.revision=a.revision THEN c.edits END FROM assets a
         LEFT JOIN photo_corrections c ON c.asset_id=a.id WHERE a.id=? AND a.revision=?",
        params![id,revision],|r|Ok((r.get(0)?,r.get(1)?))).optional()?.ok_or_else(conflict)?;
    let values = edits
        .map(|s| serde_json::from_str(&s).map_err(|_| invalid("Unreadable catalog edits.")))
        .transpose()?
        .unwrap_or_default();
    let issues = db.query_row(
        "SELECT * FROM photo_metadata_issues WHERE asset_id=?",
        [id],
        |row| {
            let mut issues = vec![];
            for (issue, column) in ISSUES {
                if row.get::<_, Option<bool>>(column)?.unwrap_or(false) {
                    issues.push(issue);
                }
            }
            Ok(issues)
        },
    )?;
    let album_ids=db.prepare("SELECT m.collection_id FROM catalog_collection_members m JOIN catalog_collections c ON m.collection_id=c.id WHERE m.asset_id=? AND c.archived=0 AND c.kind='album' LIMIT 200")?
        .query_map([id],|row|row.get(0))?.collect::<rusqlite::Result<_>>()?;
    Ok(CorrectionDetail {
        version,
        values,
        issues,
        album_ids,
    })
}

pub(crate) fn restore(db: &Connection, id: &str, revision: &str) -> Result<()> {
    db.execute("UPDATE assets AS a SET date=c.base_date,date_source=c.base_source,offset=c.base_offset,camera=c.base_camera
        FROM photo_corrections c WHERE a.id=? AND a.revision=? AND c.asset_id=a.id AND c.revision=a.revision",params![id,revision])?;
    Ok(())
}
pub(crate) fn reapply(db: &Connection, id: &str, revision: &str) -> Result<()> {
    db.execute("UPDATE photo_corrections AS c SET base_date=a.date,base_source=a.date_source,base_offset=a.offset,base_camera=a.camera
        FROM assets a WHERE a.id=? AND a.revision=? AND c.asset_id=a.id AND c.revision=a.revision",params![id,revision])?;
    db.execute("UPDATE assets AS a SET date=coalesce(json_extract(c.edits,'$.capturedAt'),a.date),
        date_source=CASE WHEN json_extract(c.edits,'$.capturedAt') IS NOT NULL THEN 'catalog' ELSE a.date_source END,
        offset=CASE WHEN json_extract(c.edits,'$.capturedAt') IS NULL THEN a.offset END,
        camera=coalesce(json_extract(c.edits,'$.camera'),a.camera)
        FROM photo_corrections c WHERE a.id=? AND a.revision=? AND c.asset_id=a.id AND c.revision=a.revision",params![id,revision])?;
    Ok(())
}

pub(super) fn save(
    db: &mut Connection,
    id: &str,
    revision: &str,
    expected: u32,
    mut values: PhotoCorrections,
    tags: Option<PhotoTagChange>,
    album: Option<PhotoAlbumChange>,
) -> Result<CorrectionDetail> {
    identity(id)?;
    for text in [
        &mut values.camera,
        &mut values.creator,
        &mut values.copyright,
    ]
    .into_iter()
    .flatten()
    {
        *text = text.trim().to_owned();
        if text.is_empty() || text.len() > 512 || text.chars().any(char::is_control) {
            return Err(invalid("Use 1–512 bytes of plain text per field."));
        }
    }
    if let Some(stamp) = &values.captured_at {
        let format = "%Y-%m-%dT%H:%M:%S";
        if stamp.len() != 19
            || stamp.starts_with("0000")
            || !chrono::NaiveDateTime::parse_from_str(stamp, format)
                .is_ok_and(|date| date.format(format).to_string() == *stamp)
        {
            return Err(invalid("Enter a valid local capture date and time."));
        }
    }
    match (values.latitude, values.longitude) {
        (None, None) => {}
        (Some(lat), Some(lon))
            if (-90.0..=90.0).contains(&lat) && (-180.0..=180.0).contains(&lon) => {}
        _ => {
            return Err(invalid(
                "Enter both latitude (−90 to 90) and longitude (−180 to 180).",
            ));
        }
    }
    let edits = serde_json::to_string(&values).map_err(|_| invalid("Invalid edits."))?;
    let tx = db.transaction()?;
    let current = detail(&tx, id, revision)?;
    if current.version != expected {
        return Err(conflict());
    }
    if let Some(change) = tags {
        let stored: String =
            tx.query_row("SELECT tags FROM assets WHERE id=?", [id], |row| row.get(0))?;
        if serde_json::from_str::<Vec<String>>(&stored).ok().as_ref() != Some(&change.expected) {
            return Err(conflict());
        }
        tx.execute(
            "UPDATE assets SET tags=? WHERE id=?",
            params![store::encode_tags(change.tags)?, id],
        )?;
    }
    if let Some(change) = album {
        match change {
            PhotoAlbumChange::Create { name } => {
                let album = create_collection_in(&tx, CollectionKind::Album, name, None)?;
                tx.execute(
                    "INSERT INTO catalog_collection_members VALUES(?,?)",
                    params![album.id, id],
                )?;
            }
            PhotoAlbumChange::Membership {
                id: album_id,
                expected_version,
                remove,
            } => {
                members_in(
                    &tx,
                    &album_id,
                    expected_version,
                    1,
                    AssetSelection::Ids {
                        ids: vec![id.to_owned()],
                    },
                    remove,
                )?;
            }
        }
    }
    let version = next(expected)?;
    restore(&tx, id, revision)?;
    tx.execute("INSERT INTO photo_corrections(asset_id,revision,version,edits,base_date,base_source,base_offset,base_camera)
      SELECT id,revision,?3,?4,date,date_source,offset,camera FROM assets WHERE id=?1 AND revision=?2 AND is_media=1
      ON CONFLICT(asset_id) DO UPDATE SET version=excluded.version,revision=excluded.revision,edits=excluded.edits",
      params![id,revision,version,edits])?;
    tx.execute(
        "INSERT INTO photo_correction_history VALUES(?,?,?,?,?)",
        params![id, revision, version, edits, store::now()],
    )?;
    reapply(&tx, id, revision)?;
    bump(&tx)?;
    let result = detail(&tx, id, revision)?;
    tx.commit()?;
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn correct_issues_filter_and_restore_without_changing_raw_fields() {
        let (_temp, catalog, ids) = super::super::tests::fixture();
        let id = ids[0].clone();
        let copy = id.clone();
        catalog
            .call(move |db| {
                db.execute(
                    "UPDATE assets SET folder='Summer',date_source='modified',tags='[]',raw_metadata=? WHERE id=?",
                    params![
                        r#"[{"StillharbourMetadataPolicy":"windows-exif-v5"}]"#,
                        copy
                    ],
                )?;
                Ok(())
            })
            .unwrap();
        let before = store::detail(&catalog, id.clone()).unwrap();
        let issues = &before.corrections.as_ref().unwrap().issues;
        assert_eq!(
            issues,
            &[
                MetadataIssue::Location,
                MetadataIssue::Capture,
                MetadataIssue::Camera,
                MetadataIssue::Tags,
                MetadataIssue::Creator,
                MetadataIssue::Copyright
            ]
        );
        let query = |issue, camera: &str| {
            store::query(
                &catalog,
                AssetQuery {
                    metadata_issue: Some(issue),
                    camera: Some(camera.into()),
                    extension: "jpg".into(),
                    name: id.clone(),
                    folder: "Summer".into(),
                    from_date: "2024-02-29".into(),
                    through_date: "2026-11-02".into(),
                    ..Default::default()
                },
                None,
                10,
            )
            .unwrap()
            .assets
        };
        assert_eq!(query(MetadataIssue::Capture, "").len(), 1);
        let save = |expected_version, values| {
            request(
                &catalog,
                CatalogMetadataRequest::SaveCorrections {
                    asset_id: id.clone(),
                    expected_revision: "original-revision".into(),
                    expected_version,
                    values,
                    tags: None,
                    album: None,
                },
            )
        };
        let values = PhotoCorrections {
            captured_at: Some("2024-02-29T12:34:56".into()),
            camera: Some("Canon EOS".into()),
            creator: Some("Jane".into()),
            copyright: Some("Jane 2024".into()),
            latitude: Some(0.),
            longitude: Some(0.),
        };
        assert!(
            save(
                0,
                PhotoCorrections {
                    longitude: None,
                    ..values.clone()
                }
            )
            .is_err()
        );
        assert!(
            save(
                0,
                PhotoCorrections {
                    captured_at: Some("2023-02-29T12:34:56".into()),
                    ..values.clone()
                }
            )
            .is_err()
        );
        save(0, values).unwrap();
        assert!(save(0, PhotoCorrections::default()).is_err());
        assert!(query(MetadataIssue::Capture, "").is_empty());
        assert_eq!(
            query(MetadataIssue::Tags, "canon")[0].date,
            "2024-02-29T12:34:56"
        );
        let changed = store::detail(&catalog, id.clone()).unwrap();
        assert_eq!(changed.raw_metadata, before.raw_metadata);
        assert_eq!(changed.corrections.unwrap().issues, [MetadataIssue::Tags]);
        let located = store::query(
            &catalog,
            AssetQuery {
                location: Some(crate::library::geography::LocationFilter::Known),
                ..Default::default()
            },
            None,
            10,
        )
        .unwrap();
        assert_eq!(located.assets.len(), 1);
        save(1, PhotoCorrections::default()).unwrap();
        let reverted = store::detail(&catalog, id).unwrap();
        assert_eq!(reverted.asset.date, before.asset.date);
        assert_eq!(reverted.corrections.unwrap().issues, *issues);
    }

    #[test]
    fn single_photo_tags_album_and_edits_are_atomic() {
        let (_temp, catalog, ids) = super::super::tests::fixture();
        let id = ids[0].clone();
        let change = |version, expected: &str, album| {
            request(
                &catalog,
                CatalogMetadataRequest::SaveCorrections {
                    asset_id: id.clone(),
                    expected_revision: "original-revision".into(),
                    expected_version: version,
                    values: PhotoCorrections {
                        creator: Some("Lee".into()),
                        ..Default::default()
                    },
                    tags: Some(PhotoTagChange {
                        expected: vec![expected.into()],
                        tags: vec!["Portrait".into(), "Lee".into()],
                    }),
                    album: Some(album),
                },
            )
        };
        let new_album = PhotoAlbumChange::Create {
            name: "Portraits".into(),
        };
        assert!(change(0, "wrong", new_album.clone()).is_err());
        assert!(change(0, "Family", PhotoAlbumChange::Create { name: " ".into() }).is_err());
        assert_eq!(
            store::detail(&catalog, id.clone()).unwrap().asset.tags,
            ["Family"]
        );
        change(0, "Family", new_album).unwrap();
        let detail = store::detail(&catalog, id.clone()).unwrap();
        assert_eq!(detail.asset.tags, ["Lee", "Portrait"]);
        let album = detail.corrections.unwrap().album_ids[0].clone();
        let edit = |version| {
            request(
                &catalog,
                CatalogMetadataRequest::SaveCorrections {
                    asset_id: id.clone(),
                    expected_revision: "original-revision".into(),
                    expected_version: 1,
                    values: PhotoCorrections::default(),
                    tags: None,
                    album: Some(PhotoAlbumChange::Membership {
                        id: album.clone(),
                        expected_version: version,
                        remove: true,
                    }),
                },
            )
        };
        assert!(edit(2).is_err());
        assert_eq!(
            store::detail(&catalog, id.clone())
                .unwrap()
                .corrections
                .unwrap()
                .values
                .creator
                .as_deref(),
            Some("Lee")
        );
        edit(1).unwrap();
        assert!(
            store::detail(&catalog, id)
                .unwrap()
                .corrections
                .unwrap()
                .album_ids
                .is_empty()
        );
        assert_eq!(
            store::detail(&catalog, ids[1].clone()).unwrap().asset.tags,
            ["Travel"]
        );
    }

    #[test]
    fn unreadable_is_not_missing_and_invalid_is_not_guessed() {
        let (_temp, catalog, ids) = super::super::tests::fixture();
        let copy = ids.clone();
        catalog.call(move|db|{
            db.execute("UPDATE assets SET metadata_state='unavailable',raw_metadata=NULL WHERE id=?",[&copy[0]])?;
            db.execute("UPDATE assets SET date_source='modified',raw_date='not a date',raw_metadata=? WHERE id=?",params![r#"[{"GPSLatitude":91,"GPSLongitude":0,"Artist":"Jo","StillharbourMetadataPolicy":"windows-exif-v5"}]"#,copy[1]])?;
            Ok(())
        }).unwrap();
        assert_eq!(
            store::detail(&catalog, ids[0].clone())
                .unwrap()
                .corrections
                .unwrap()
                .issues,
            [MetadataIssue::Unknown]
        );
        assert_eq!(
            store::detail(&catalog, ids[1].clone())
                .unwrap()
                .corrections
                .unwrap()
                .issues,
            [
                MetadataIssue::Camera,
                MetadataIssue::Copyright,
                MetadataIssue::Invalid
            ]
        );
    }
}
