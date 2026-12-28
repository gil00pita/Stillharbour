//! Canon CR2 v2: a single JPEG strip in IFD0, never sensor data in IFD3.
use super::*;
use image::metadata::Orientation;

pub(super) const NO_PREVIEW: &str = "Stillharbour could not read an embedded JPEG preview in this Canon CR2 file. Try a separate JPEG export from your RAW editor.";

pub(super) fn matches(bytes: &[u8]) -> bool {
    bytes.starts_with(b"II*\0") && bytes.get(8..12) == Some(b"CR\x02\0")
}

pub(super) fn preview(bytes: &[u8]) -> Result<(&[u8], Option<Orientation>)> {
    let unsupported = || AppError::new(ErrorCode::Unsupported, NO_PREVIEW);
    let read = |index: usize| -> Result<u32> {
        let data = bytes.get(index..index + 4).ok_or_else(unsupported)?;
        Ok(u32::from_le_bytes(
            data.try_into().map_err(|_| unsupported())?,
        ))
    };
    let ifd = read(4)? as usize;
    if ifd < 16 || ifd >= bytes.len() {
        return Err(unsupported());
    }
    let count = (read(ifd)? & 0xffff) as usize;
    if count > 512 {
        return Err(unsupported());
    }
    let mut start = None;
    let mut length = None;
    let mut orientation = None;
    for n in 0..count {
        let pos = ifd + 2 + n * 12;
        let field = read(pos)?;
        let tag = field & 0xffff;
        if !matches!(tag, 0x111 | 0x112 | 0x117) {
            continue;
        }
        if read(pos + 4)? != 1 {
            return Err(unsupported());
        }
        let value = match field >> 16 {
            3 => read(pos + 8)? & 0xffff,
            4 => read(pos + 8)?,
            _ => return Err(unsupported()),
        };
        match tag {
            0x111 if start.is_none() => start = Some(value as usize),
            0x117 if length.is_none() => length = Some(value as usize),
            0x112 if orientation.is_none() && (1..=8).contains(&value) => {
                orientation = Orientation::from_exif(value as u8)
            }
            _ => return Err(unsupported()),
        }
    }
    let start = start.ok_or_else(unsupported)?;
    if start < ifd + 2 + count * 12 + 4 {
        return Err(unsupported());
    }
    let end = start
        .checked_add(length.ok_or_else(unsupported)?)
        .ok_or_else(unsupported)?;
    let jpeg = bytes
        .get(start..end)
        .filter(|data| data.starts_with(&[0xff, 0xd8, 0xff]))
        .ok_or_else(unsupported)?;
    Ok((jpeg, orientation))
}

#[cfg(test)]
pub(super) fn fixture() -> Vec<u8> {
    let mut jpeg = Vec::new();
    image::codecs::jpeg::JpegEncoder::new(&mut jpeg)
        .encode(&[77; 36], 4, 3, image::ExtendedColorType::Rgb8)
        .unwrap();
    let mut bytes = b"II*\0\x10\0\0\0CR\x02\0\0\0\0\0\x03\0".to_vec();
    for (tag, kind, value) in [
        (0x111u16, 4u16, 58u32),
        (0x112, 3, 6),
        (0x117, 4, jpeg.len() as u32),
    ] {
        bytes.extend(tag.to_le_bytes());
        bytes.extend(kind.to_le_bytes());
        bytes.extend(1u32.to_le_bytes());
        bytes.extend(value.to_le_bytes());
    }
    bytes.extend([0; 4]);
    bytes.extend(jpeg);
    bytes
}

#[test]
fn bounded_strip_and_orientation() {
    let mut bytes = fixture();
    assert!(matches(&bytes));
    #[cfg(not(target_os = "macos"))]
    {
        let report = decode_bytes(&bytes, 256, PreviewFormat::Cr2).unwrap();
        assert_eq!((report.thumbnail_width, report.thumbnail_height), (3, 4));
    }
    for n in 0..bytes.len() {
        assert!(preview(&bytes[..n]).is_err());
    }
    bytes[26..30].copy_from_slice(&u32::MAX.to_le_bytes());
    assert!(preview(&bytes).is_err());
}
