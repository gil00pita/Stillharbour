//! Give the optional desktop decoder exactly one indexed sample. Build a
//! self-contained input with no original paths, references, edits or audio.
//! The movie matrix is identity because the caller applies rotation once.
use super::hdr;

pub(super) struct Description {
    pub bytes: Vec<u8>,
    pub hdr: Option<hdr::Config>,
}

fn next_box<'a>(bytes: &mut &'a [u8]) -> Option<(&'a [u8], &'a [u8])> {
    let len = u32::from_be_bytes(bytes.get(..4)?.try_into().ok()?) as usize;
    let tag = bytes.get(4..8)?;
    let payload = bytes.get(8..len)?;
    *bytes = bytes.get(len..)?;
    Some((tag, payload))
}

fn child<'a>(mut bytes: &'a [u8], tag: &[u8; 4]) -> Option<&'a [u8]> {
    while !bytes.is_empty() {
        let (kind, body) = next_box(&mut bytes)?;
        if kind == tag {
            return Some(body);
        }
    }
    None
}

pub(super) fn description(
    mut movie: &[u8],
    id: u32,
    width: u32,
    height: u32,
) -> Option<Description> {
    let mut selected = None;
    while !movie.is_empty() {
        let (kind, track) = next_box(&mut movie)?;
        if kind != b"trak" {
            continue;
        }
        let header = child(track, b"tkhd")?;
        let offset = match header.first()? {
            0 => 12,
            1 => 20,
            _ => return None,
        };
        if header.get(offset..offset + 4)? == id.to_be_bytes() && selected.replace(track).is_some()
        {
            return None;
        }
    }
    let media = child(selected?, b"mdia")?;
    let info = child(media, b"minf")?;
    let references = child(child(info, b"dinf")?, b"dref")?;
    let (kind, flags) = next_box(&mut references.get(8..)?)?;
    if kind != b"url " || flags != [0, 0, 0, 1] {
        return None;
    }
    let descriptions = child(child(info, b"stbl")?, b"stsd")?;
    let (code, entry) = next_box(&mut descriptions.get(8..)?)?;
    let config = match code {
        b"avc1" | b"avc3" => b"avcC",
        b"hvc1" | b"hev1" => b"hvcC",
        b"mp4v" => b"esds",
        _ => return None,
    };
    if entry.get(6..8)? != [0, 1]
        || u32::from(u16::from_be_bytes(entry.get(24..26)?.try_into().ok()?)) != width
        || u32::from(u16::from_be_bytes(entry.get(26..28)?.try_into().ok()?)) != height
    {
        return None;
    }
    let mut boxes = entry.get(78..)?;
    let mut configuration = None;
    let mut colr = None;
    while !boxes.is_empty() {
        let (kind, contents) = next_box(&mut boxes)?;
        if matches!(kind, b"sinf" | b"dvcC" | b"dvvC" | b"dvwC")
            || (kind == config && configuration.replace(contents).is_some())
            || (kind == b"colr" && colr.replace(contents).is_some())
        {
            return None;
        }
    }
    let data = configuration?;
    if data.is_empty() || data.len() > 65536 {
        return None;
    }
    let hdr = if config == b"hvcC" {
        if data.first()? != &1 {
            return None;
        }
        match (data.get(17)? & 7, data.get(18)? & 7) {
            (0, 0) => None,
            (2, 2) => Some(hdr::Config::parse(data, colr, width, height)?),
            _ => return None,
        }
    } else {
        None
    };
    if hdr.is_none()
        && let Some(tag) = colr
        && matches!(tag.get(..4), Some(b"nclx" | b"nclc"))
        && matches!(tag.get(6..8), Some([0, 16 | 18]))
    {
        return None;
    }
    let mut visual = entry.get(..78)?.to_vec();
    visual[42..74].fill(0); // discard the encoder name
    let mut description = Vec::new();
    atom(&mut description, code, |bytes| {
        bytes.extend(visual);
        atom(bytes, config, |bytes| bytes.extend_from_slice(data));
    });
    Some(Description {
        bytes: description,
        hdr,
    })
}

// Only fixed-size fields, a <= 64 KiB configuration and a <= 16 MiB
// sample enter this private, in-memory movie. All box sizes fit in u32.
fn atom(out: &mut Vec<u8>, tag: &[u8], body: impl FnOnce(&mut Vec<u8>)) {
    let start = out.len();
    out.extend_from_slice(&[0; 4]);
    out.extend_from_slice(tag);
    body(out);
    let size = (out.len() - start) as u32;
    out[start..start + 4].copy_from_slice(&size.to_be_bytes());
}

fn words(out: &mut Vec<u8>, values: &[u32]) {
    for value in values {
        out.extend(value.to_be_bytes());
    }
}

pub(super) fn movie(entry: &[u8], sample: &[u8], width: u32, height: u32) -> Vec<u8> {
    let mut out = Vec::with_capacity(sample.len() + entry.len() + 1024);
    atom(&mut out, b"ftyp", |b| {
        b.extend_from_slice(b"isom\0\0\0\x01isommp42")
    });
    let offset = out.len() as u32 + 8;
    atom(&mut out, b"mdat", |b| b.extend_from_slice(sample));
    let identity = [65536, 0, 0, 0, 65536, 0, 0, 0, 1 << 30];
    atom(&mut out, b"moov", |b| {
        atom(b, b"mvhd", |b| {
            words(b, &[0, 0, 0, 1000, 1000, 65536, 1 << 24, 0, 0]);
            words(b, &identity);
            words(b, &[0, 0, 0, 0, 0, 0, 2]);
        });
        atom(b, b"trak", |b| {
            atom(b, b"tkhd", |b| {
                words(b, &[3, 0, 0, 1, 0, 1000, 0, 0, 0, 0]);
                words(b, &identity);
                words(b, &[width << 16, height << 16]);
            });
            atom(b, b"mdia", |b| {
                atom(b, b"mdhd", |b| words(b, &[0, 0, 0, 1000, 1000, 0x55c40000]));
                atom(b, b"hdlr", |b| {
                    b.extend_from_slice(b"\0\0\0\0\0\0\0\0vide\0\0\0\0\0\0\0\0\0\0\0\0\0")
                });
                atom(b, b"minf", |b| {
                    atom(b, b"vmhd", |b| words(b, &[1, 0, 0]));
                    atom(b, b"dinf", |b| {
                        atom(b, b"dref", |b| {
                            words(b, &[0, 1]);
                            atom(b, b"url ", |b| words(b, &[1]));
                        })
                    });
                    atom(b, b"stbl", |b| {
                        sample_table(b, entry, sample.len() as u32, offset)
                    });
                });
            });
        });
    });
    out
}

fn sample_table(out: &mut Vec<u8>, entry: &[u8], size: u32, offset: u32) {
    atom(out, b"stsd", |b| {
        words(b, &[0, 1]);
        b.extend_from_slice(entry);
    });
    // LibVLC 3 may wait for the next timestamp before displaying HEVC.
    // Both chunks refer to the same keyframe. No second sample is read
    // from the original or copied into the in-memory media payload.
    atom(out, b"stts", |b| words(b, &[0, 1, 2, 500]));
    atom(out, b"stsc", |b| words(b, &[0, 1, 1, 1, 1]));
    atom(out, b"stsz", |b| words(b, &[0, size, 2]));
    atom(out, b"stco", |b| words(b, &[0, 2, offset, offset]));
}
