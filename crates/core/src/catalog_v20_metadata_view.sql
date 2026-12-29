CREATE VIEW photo_metadata_issues AS
      WITH observations AS (
        SELECT a.id AS asset_id,a.sequence AS seq,a.tags,a.camera,a.date_source,a.raw_date,
          a.metadata_state,a.metadata_error,a.extension,
          CASE WHEN json_valid(a.raw_metadata) THEN a.raw_metadata ELSE '[]' END AS raw,
          coalesce(c.edits,'{}') AS edits
        FROM assets a LEFT JOIN photo_corrections c ON a.id=c.asset_id AND a.revision=c.revision
        WHERE a.is_media=1
      ), fields AS (
        SELECT *, (metadata_state='ready' AND metadata_error IS NULL AND json_type(raw,'$[0]') IS 'object'
          AND coalesce(json_extract(raw,'$[0].ExifPartial'),0)=0
          AND extension NOT IN ('mp4','mov','avi','m4v','3gp','3g2')) AS known,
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
        (metadata_state='ready' AND ((NOT dated AND nullif(trim(raw_date),'') IS NOT NULL) OR
          (observed_gps AND json_extract(edits,'$.latitude') IS NULL AND NOT EXISTS(SELECT 1 FROM asset_locations p WHERE p.sequence=seq)))) AS invalid,
        NOT known OR NOT coalesce(attribution_read,0) AS unknown
      FROM fields
