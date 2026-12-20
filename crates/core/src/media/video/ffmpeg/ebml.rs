//! Matroska and WebM share a demuxer. Read only the EBML header to
//! distinguish them, never the filename, a tag string or the video codec.
use super::*;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(i32)]
pub enum Container {
    Matroska = 1,
    WebM = 2,
}

const MAX_HEADER: u64 = 64 * 1024;

// RFC 8794 §§4–6. Element IDs retain the width marker. Size fields
// discard it and reserve all-one data bits for an unknown length.
fn vint(bytes: &mut &[u8], id: bool) -> Result<u64> {
    let first = *bytes.first().ok_or_else(invalid)?;
    let width = first.leading_zeros() as usize + 1;
    let max_width = if id { 4 } else { 8 };
    if width > max_width {
        return Err(invalid());
    }
    let (encoded, rest) = bytes.split_at_checked(width).ok_or_else(invalid)?;
    *bytes = rest;
    let value = encoded.iter().fold(0u64, |n, b| n << 8 | u64::from(*b));
    let marker = 1u64 << (7 * width);
    let data = value ^ marker;
    if data == marker - 1 || (id && (data == 0 || (width > 1 && data < (marker >> 7) - 1))) {
        return Err(invalid());
    }
    Ok(if id { value } else { data })
}

fn document_type(mut header: &[u8]) -> Result<Container> {
    let mut kind = None;
    while !header.is_empty() {
        let id = vint(&mut header, true)?;
        let len = usize::try_from(vint(&mut header, false)?).map_err(|_| limit())?;
        let (value, rest) = header.split_at_checked(len).ok_or_else(invalid)?;
        header = rest;
        if id == 0x4282 {
            if kind.is_some() {
                return Err(invalid());
            }
            kind = Some(match value {
                b"matroska" => Container::Matroska,
                b"webm" => Container::WebM,
                _ => return Err(invalid()),
            });
        }
    }
    kind.ok_or_else(invalid)
}

pub fn identify(source: &mut Source<File>) -> Result<Option<Container>> {
    let head = source.bytes(0, 12)?;
    if !head.starts_with(b"\x1a\x45\xdf\xa3") {
        return Ok(None);
    }
    let mut size = &head[4..];
    let length = vint(&mut size, false)?;
    if length > MAX_HEADER {
        return Err(limit());
    }
    let start = (head.len() - size.len()) as u64;
    document_type(&source.bytes(start, length)?).map(Some)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_exactly_one_document_type_and_skips_opaque_values() {
        let header = b"\xec\x87\x42\x82\x84webm\x42\x82\x40\x08matroska";
        assert_eq!(document_type(header).unwrap(), Container::Matroska);
        for n in 0..header.len() {
            assert!(document_type(&header[..n]).is_err());
        }
        assert_eq!(document_type(b"\x42\x82\x84webm").unwrap(), Container::WebM);
        for bytes in [
            b"\x42\x82\xffwebm".as_slice(),
            b"\x42\x82\x00webm",
            b"\x42\x82\x84webm\x42\x82\x84webm",
            b"\x42\x82\x84weBM",
            b"\x42\x82\x88matroska\x00",
            b"\x42\x82\x01\xff\xff\xff\xff\xff\xff\xff",
            b"\x42\x82\x01\xff\xff\xff\xff\xff\xff\xfe",
        ] {
            assert!(document_type(bytes).is_err());
        }
    }
}
