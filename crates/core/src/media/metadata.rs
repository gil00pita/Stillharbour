//! Read-only EXIF parsing inside the bounded, supervised stdin worker.
use super::*;
mod keywords;
use exif::{In, Tag, Value};
use serde_json::{Map, Value as Json};

const INVALID_EXIF: &str = "The image opened, but its EXIF camera details are incomplete or use an unsupported format. Check the metadata in another photo app.";
const INVALID_KEYWORDS: &str = "The image opened, but its embedded keywords are invalid or exceed Stillharbour's limits. Check the tags in another photo app.";

fn invalid() -> AppError {
    AppError::new(ErrorCode::InvalidInput, INVALID_EXIF)
}

// Only known diagnostics from the first-party worker may reach the catalog.
// Never forward arbitrary helper text, paths, or embedded metadata.
pub(crate) fn read_failure(output: &[u8]) -> Option<AppError> {
    if output.len() > 2048 {
        return None;
    }
    let error: AppError = serde_json::from_slice(output).ok()?;
    match (&error.code, error.message.as_str()) {
        (ErrorCode::InvalidInput, INVALID_EXIF | INVALID_KEYWORDS | video::INVALID)
        | (ErrorCode::WorkerFailed, EMPTY_FILE | UNKNOWN_FORMAT | INVALID_IMAGE)
        | (
            ErrorCode::Unsupported,
            UNSUPPORTED_FORMAT
            | cr2::NO_PREVIEW
            | HEIF_HEADER
            | VIDEO_HEADER
            | video::LIMIT
            | video::CODEC
            | ICC_POLICY_UNSUPPORTED
            | IMAGE_LIMIT
            | INPUT_TOO_LARGE,
        ) => Some(error),
        _ => None,
    }
}

fn text(exif: &exif::Exif, tag: Tag) -> Result<Option<String>> {
    let Some(field) = exif.get_field(tag, In::PRIMARY) else {
        return Ok(None);
    };
    let camera = matches!(tag, Tag::Make | Tag::Model | Tag::LensMake | Tag::LensModel);
    let bytes = match &field.value {
        Value::Ascii(parts) if !parts.is_empty() && parts[1..].iter().all(Vec::is_empty) => {
            &parts[0]
        }
        Value::Undefined(data, _) | Value::Byte(data) if camera => data,
        _ => return Err(invalid()),
    };
    if bytes.len() > 4096 {
        return Err(invalid());
    }
    let text = match std::str::from_utf8(bytes) {
        Ok(s) => s.to_owned(),
        Err(_) if camera => bytes.iter().map(|&b| char::from(b)).collect(),
        Err(_) => return Err(invalid()),
    };
    let value = text.trim_matches(|c: char| c.is_whitespace() || c == '\0');
    if value.chars().any(char::is_control) {
        return Err(invalid());
    }
    Ok((!value.is_empty()).then(|| value.to_owned()))
}
fn coordinate(
    exif: &exif::Exif,
    tag: Tag,
    reference: Tag,
    positive: &str,
    negative: &str,
) -> Result<Option<f64>> {
    let Some(field) = exif.get_field(tag, In::PRIMARY) else {
        return Ok(None);
    };
    let Some(reference) = text(exif, reference)? else {
        return Err(invalid());
    };
    let sign = if reference == positive {
        1.0
    } else if reference == negative {
        -1.0
    } else {
        return Err(invalid());
    };
    let Value::Rational(parts) = &field.value else {
        return Err(invalid());
    };
    if parts.len() != 3 || parts.iter().any(|p| p.denom == 0) {
        return Err(invalid());
    }
    let numbers: Vec<f64> = parts
        .iter()
        .map(|p| f64::from(p.num) / f64::from(p.denom))
        .collect();
    if numbers[1] >= 60.0 || numbers[2] >= 60.0 {
        return Err(invalid());
    }
    Ok(Some(
        sign * (numbers[0] + numbers[1] / 60.0 + numbers[2] / 3600.0),
    ))
}
fn extract(bytes: &[u8]) -> Result<Json> {
    if bytes.len() as u64 > MAX_INPUT_BYTES {
        return Err(AppError::new(ErrorCode::Unsupported, INPUT_TOO_LARGE));
    }
    // Indexing observes the unrotated header dimensions. Leave pixel decoding,
    // rotation and rendering to the separate preview job.
    let canon = cr2::matches(bytes);
    let reader = image_reader(if canon { cr2::preview(bytes)?.0 } else { bytes })?;
    let mut decoder = checked_decoder(reader)?;
    let (width, height) = decoder.dimensions();
    let mut value = Map::new();
    if canon {
        value.insert("FileType".into(), "CR2".into());
    }
    value.insert("ImageWidth".into(), width.into());
    value.insert("ImageHeight".into(), height.into());
    value.insert(
        "StillharbourMetadataPolicy".into(),
        "windows-exif-v5".into(),
    );
    match color::embedded(&mut decoder) {
        Ok(Some(profile)) => {
            value.insert(
                "ProfileDescription".into(),
                color::description(&profile).into(),
            );
        }
        Ok(None) => {}
        Err(_) => {
            value.insert(
                "ICCProfileStatus".into(),
                "Invalid or unsupported ICC profile".into(),
            );
        }
    }
    let mut partial = false;
    let exif = match exif::Reader::new()
        .continue_on_error(true)
        .read_from_container(&mut Cursor::new(bytes))
        .or_else(|error| error.distill_partial_result(|_| partial = true))
    {
        Ok(exif) => Some(exif),
        Err(exif::Error::NotFound(_)) => None,
        Err(_) => return Err(invalid()),
    };
    let keywords = keywords::extract(&mut decoder, exif.as_ref())
        .map_err(|_| AppError::new(ErrorCode::InvalidInput, INVALID_KEYWORDS))?;
    if partial
        && exif
            .as_ref()
            .is_none_or(|exif| exif.fields().next().is_none())
    {
        return Err(invalid());
    }
    if !keywords.is_empty() {
        value.insert(
            "Keywords".into(),
            serde_json::to_value(keywords).map_err(|_| invalid())?,
        );
    }
    if let Some(exif) = exif {
        for (key, tag) in [
            ("Artist", Tag::Artist),
            ("Copyright", Tag::Copyright),
            ("Make", Tag::Make),
            ("Model", Tag::Model),
            ("LensMake", Tag::LensMake),
            ("LensModel", Tag::LensModel),
            ("SubSecTimeOriginal", Tag::SubSecTimeOriginal),
            ("SubSecTimeDigitized", Tag::SubSecTimeDigitized),
            ("OffsetTimeDigitized", Tag::OffsetTimeDigitized),
            ("DateTimeOriginal", Tag::DateTimeOriginal),
            ("CreateDate", Tag::DateTimeDigitized),
            ("OffsetTimeOriginal", Tag::OffsetTimeOriginal),
        ] {
            match text(&exif, tag) {
                Ok(Some(text)) => {
                    value.insert(key.into(), text.into());
                }
                Ok(None) => {}
                Err(_) => partial = true,
            }
        }
        for (key, tag) in [
            ("FNumber", Tag::FNumber),
            ("FocalLength", Tag::FocalLength),
            ("ExposureTime", Tag::ExposureTime),
        ] {
            if let Some(field) = exif.get_field(tag, In::PRIMARY) {
                match &field.value {
                    Value::Rational(r) if r.len() == 1 && r[0].num > 0 && r[0].denom > 0 => {
                        value.insert(key.into(), r[0].to_f64().into());
                    }
                    _ => partial = true,
                }
            }
        }
        let uint = |tag| {
            exif.get_field(tag, In::PRIMARY)
                .and_then(|f| f.value.get_uint(0))
        };
        if let Some(iso) = uint(Tag::ISOSpeed)
            .filter(|n| *n > 0)
            .or_else(|| uint(Tag::PhotographicSensitivity).filter(|n| (1..65535).contains(n)))
        {
            value.insert("ISO".into(), iso.into());
        }
        if let Some(space) = uint(Tag::ColorSpace) {
            value.insert("ColorSpace".into(), space.into());
        }
        for (key, tag, reference, positive, negative) in [
            (
                "GPSLatitude",
                Tag::GPSLatitude,
                Tag::GPSLatitudeRef,
                "N",
                "S",
            ),
            (
                "GPSLongitude",
                Tag::GPSLongitude,
                Tag::GPSLongitudeRef,
                "E",
                "W",
            ),
        ] {
            match coordinate(&exif, tag, reference, positive, negative) {
                Ok(Some(number)) => {
                    value.insert(key.into(), Json::from(number));
                }
                Ok(None) => {}
                Err(_) => partial = true,
            }
        }
        if let Some(orientation) = exif
            .get_field(Tag::Orientation, In::PRIMARY)
            .and_then(|f| f.value.get_uint(0))
        {
            value.insert("Orientation".into(), orientation.into());
        }
    }
    if partial {
        value.insert("ExifPartial".into(), true.into());
    }
    Ok(Json::Array(vec![Json::Object(value)]))
}

pub(super) fn worker() -> Result<()> {
    let mut bytes = Vec::new();
    std::io::stdin()
        .lock()
        .take(MAX_INPUT_BYTES + 1)
        .read_to_end(&mut bytes)?;
    write_result(extract(&bytes))
}

pub(super) fn write_result(result: Result<Json>) -> Result<()> {
    let value = match result {
        Ok(value) => value,
        Err(error) => {
            // Keep the nonzero exit and the success array unchanged. AppError
            // omits private decoder diagnostics from the failure response.
            serde_json::to_writer(std::io::stdout().lock(), &error).map_err(|_| invalid())?;
            return Err(error);
        }
    };
    serde_json::to_writer(std::io::stdout().lock(), &value).map_err(|_| invalid())?;
    Ok(())
}

#[cfg(all(test, feature = "fixture-probes"))]
mod tests {
    use super::*;
    #[test]
    fn tagged_generated_jpegs_expose_multiple_keywords_without_source_changes() {
        let fixture = crate::library_fixture::LibraryFixture::generate_tagged().unwrap();
        let count = fixture.verify_unchanged().unwrap();
        let raw = extract(&std::fs::read(fixture.path().join("Coast/Generated-00.jpg")).unwrap())
            .unwrap();
        assert_eq!(raw[0]["Keywords"], serde_json::json!(["Coast", "Outdoors"]));
        assert_eq!(fixture.verify_unchanged().unwrap(), count);
    }
    #[test]
    fn source_geometry_and_capture_offset_are_observations_not_double_rotation() {
        let fixture = crate::library_fixture::LibraryFixture::generate().unwrap();
        let original_count = fixture.verify_unchanged().unwrap();
        let raw = extract(&std::fs::read(fixture.path().join("Coast/Generated-06.jpg")).unwrap())
            .unwrap();
        assert_eq!(raw[0]["ImageWidth"], 600);
        assert_eq!(raw[0]["ImageHeight"], 450);
        assert_eq!(raw[0]["Orientation"], 6);
        let raw = extract(&std::fs::read(fixture.path().join("Coast/Generated-00.jpg")).unwrap())
            .unwrap();
        assert_eq!(raw[0]["DateTimeOriginal"], "1964:02:29 13:15:20");
        assert_eq!(raw[0]["OffsetTimeOriginal"], "+05:30");
        assert_eq!(fixture.verify_unchanged().unwrap(), original_count);
    }
    #[test]
    fn cr2_dimensions_and_orientation_are_read_without_decoding_sensor_data() {
        let bytes = cr2::fixture();
        let raw = extract(&bytes).unwrap();
        assert_eq!(raw[0]["ImageWidth"], 4);
        assert_eq!(raw[0]["ImageHeight"], 3);
        assert_eq!(raw[0]["Orientation"], 6);
        assert_eq!(raw[0]["FileType"], "CR2");
        assert_eq!(extract(&bytes[..48]).unwrap_err().message, cr2::NO_PREVIEW);
    }
    #[test]
    fn generated_exif_gps_preserves_zero_reference_signs_and_originals() {
        let fixture = crate::library_fixture::LibraryFixture::generate_geographic().unwrap();
        for (name, latitude, longitude) in [
            ("Zero.jpg", 0.0, 0.0),
            ("West.jpg", 5.0, -179.75),
            ("South.jpg", -33.5, -70.7),
        ] {
            let bytes = std::fs::read(fixture.path().join(name)).unwrap();
            let raw = extract(&bytes).unwrap();
            assert!((raw[0]["GPSLatitude"].as_f64().unwrap() - latitude).abs() < 0.00001);
            assert!((raw[0]["GPSLongitude"].as_f64().unwrap() - longitude).abs() < 0.00001);
            assert_eq!(raw[0]["ImageWidth"], 360);
        }
        let missing = extract(&std::fs::read(fixture.path().join("Unknown.jpg")).unwrap()).unwrap();
        assert!(missing[0].get("GPSLatitude").is_none());
        let invalid = extract(&std::fs::read(fixture.path().join("Invalid.jpg")).unwrap()).unwrap();
        assert_eq!(invalid[0]["GPSLatitude"], 91.0);
        assert_eq!(fixture.verify_unchanged().unwrap(), 9);
    }
    #[test]
    fn bad_optional_exposure_keeps_camera_lens_and_other_observations() {
        let fixture = crate::library_fixture::LibraryFixture::generate_media().unwrap();
        let mut jpeg = std::fs::read(fixture.path().join("Camera.jpg")).unwrap();
        let start = jpeg.windows(6).position(|s| s == b"Exif\0\0").unwrap() + 6;
        jpeg[start + 140..start + 144].fill(0);
        let raw = extract(&jpeg).unwrap();
        assert_eq!(raw[0]["Make"], "Canon");
        assert_eq!(raw[0]["LensModel"], "Prime 50mm");
        assert_eq!(raw[0]["ExifPartial"], true);
        assert!(raw[0].get("ExposureTime").is_none());
        assert_eq!(fixture.verify_unchanged().unwrap(), 3);
    }
    #[test]
    fn malformed_metadata_and_input_overflow_are_explicit_failures() {
        assert!(extract(b"not a photograph").is_err());
        assert!(extract(&vec![0; MAX_INPUT_BYTES as usize + 1]).is_err());
    }
    #[test]
    fn invalid_gps_reference_and_zero_denominator_never_create_coordinates() {
        let fixture = crate::library_fixture::LibraryFixture::generate_geographic().unwrap();
        let bytes = std::fs::read(fixture.path().join("South.jpg")).unwrap();
        let original = exif::Reader::new()
            .read_from_container(&mut Cursor::new(&bytes))
            .unwrap();
        let mut raw = original.buf().to_vec();
        assert_eq!(raw[36], b'S');
        raw[36] = b'X';
        let parsed = exif::Reader::new().read_raw(raw).unwrap();
        assert!(coordinate(&parsed, Tag::GPSLatitude, Tag::GPSLatitudeRef, "N", "S").is_err());
        let mut raw = original.buf().to_vec();
        assert_eq!(&raw[84..88], &1u32.to_le_bytes());
        raw[84..88].fill(0);
        let parsed = exif::Reader::new().read_raw(raw).unwrap();
        assert!(coordinate(&parsed, Tag::GPSLatitude, Tag::GPSLatitudeRef, "N", "S").is_err());
        assert_eq!(fixture.verify_unchanged().unwrap(), 9);
    }
}
