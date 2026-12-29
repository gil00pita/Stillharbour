//! RIFF AVI, with bounded iteration over LISTs and word-aligned chunks.
use super::*;

fn le(data: &[u8], i: usize) -> u32 {
    u32::from_le_bytes(data[i..i + 4].try_into().unwrap())
}
struct Chunk {
    id: [u8; 4],
    payload: Range<u64>,
}

fn next<R: Read + Seek>(source: &mut Source<R>, range: &mut Range<u64>) -> Result<Chunk> {
    if range.end - range.start < 8 {
        return Err(invalid());
    }
    let head = source.bytes(range.start, 8)?;
    let size = u64::from(le(&head, 4));
    let start = range.start + 8;
    if size > range.end - start {
        return Err(invalid());
    }
    range.start = (start + size + (size & 1)).min(range.end);
    let mut id = head[..4].try_into().unwrap();
    let mut payload = start..start + size;
    if &id == b"LIST" {
        if size < 4 {
            return Err(invalid());
        }
        id = source.bytes(start, 4)?.try_into().unwrap();
        payload.start += 4;
    }
    Ok(Chunk { id, payload })
}

fn stream<R: Read + Seek>(source: &mut Source<R>, mut range: Range<u64>) -> Result<Option<Track>> {
    let mut timing = None;
    let mut format = None;
    while !range.is_empty() {
        let Chunk { id, payload } = next(source, &mut range)?;
        let len = payload.end - payload.start;
        match &id {
            b"strh" if len >= 36 => {
                let data = source.bytes(payload.start, 36)?;
                if &data[..4] != b"vids" {
                    return Ok(None);
                }
                let scale = le(&data, 20);
                let rate = le(&data, 24);
                let frames = le(&data, 32);
                if rate > 0 && scale > 0 {
                    timing = Some((f64::from(rate) / f64::from(scale), frames));
                }
            }
            b"strf" if len >= 20 => {
                let data = source.bytes(payload.start, 20)?;
                if le(&data, 0) < 40 || u64::from(le(&data, 0)) > len {
                    return Err(invalid());
                }
                let width = le(&data, 4);
                let height = (le(&data, 8) as i32).unsigned_abs();
                let codec = match &data[16..20] {
                    b"MJPG" | b"mjpg" | b"JPEG" | b"jpeg" => "Motion JPEG".into(),
                    code if code.iter().all(u8::is_ascii_graphic) => {
                        String::from_utf8_lossy(code).into_owned()
                    }
                    [0, 0, 0, 0] => "Uncompressed".into(),
                    _ => "Unknown".into(),
                };
                format = Some((width, height, codec));
            }
            _ => {}
        }
    }
    let Some((fps, frames)) = timing else {
        return Ok(None);
    };
    let (width, height, codec) = format.ok_or_else(invalid)?;
    Ok(Some(Track {
        sample_entry: None,
        #[cfg(feature = "ffmpeg-probe")]
        probe_track_id: None,
        container: "AVI",
        codec,
        audio_codec: None,
        width,
        height,
        duration: Some(f64::from(frames) / fps),
        fps: Some(fps),
        created: None,
        orientation: 1,
        frame: None,
        config: None,
    }))
}

fn sample<R: Read + Seek>(
    source: &mut Source<R>,
    mut range: Range<u64>,
    stream: &[u8],
    nested: bool,
) -> Result<Option<Range<u64>>> {
    while !range.is_empty() {
        let Chunk { id, payload } = next(source, &mut range)?;
        if id[..2] == *stream && matches!(&id[2..], b"dc" | b"db") && !payload.is_empty() {
            return Ok(Some(payload));
        }
        if !nested
            && &id == b"rec "
            && let Some(frame) = sample(source, payload, stream, true)?
        {
            return Ok(Some(frame));
        }
    }
    Ok(None)
}

fn layout<R: Read + Seek>(source: &mut Source<R>, head: &[u8]) -> Result<(u32, Track, Range<u64>)> {
    let end = 8 + u64::from(le(head, 4));
    if end > source.size || end < 12 {
        return Err(invalid());
    }
    let mut range = 12..end;
    let mut movie = None;
    let mut video = None;
    while !range.is_empty() {
        let Chunk { id, mut payload } = next(source, &mut range)?;
        if &id == b"hdrl" {
            let mut index = 0;
            while !payload.is_empty() {
                let chunk = next(source, &mut payload)?;
                if &chunk.id == b"strl" {
                    if let Some(track) = stream(source, chunk.payload)? {
                        video = Some((index, track));
                        break;
                    }
                    index += 1;
                }
            }
        } else if &id == b"movi" {
            movie = Some(payload);
        }
    }
    let (index, track) = video.ok_or_else(invalid)?;
    let movie = movie
        .filter(|range| !range.is_empty())
        .ok_or_else(invalid)?;
    Ok((index, track, movie))
}

pub(super) fn track<R: Read + Seek>(
    source: &mut Source<R>,
    head: &[u8],
    poster: bool,
) -> Result<Track> {
    let (index, mut track, movie) = layout(source, head)?;
    #[cfg(feature = "ffmpeg-probe")]
    if matches!(
        track.codec.as_str(),
        "FMP4" | "XVID" | "DIVX" | "DX50" | "H264" | "X264"
    ) {
        track.probe_track_id = Some(index + 1);
    }
    if poster && (track.codec == "Motion JPEG" || cfg!(feature = "ffmpeg-probe")) {
        track.frame = sample(source, movie, format!("{index:02}").as_bytes(), false)?;
    }
    Ok(track)
}

// One bounded table of offsets, never a decoded movie. Reuse the poster
// parser's limits on header reads and on nesting of interleaved records.
pub(crate) struct MotionIndex {
    frames: Vec<Range<u64>>,
    fps: f64,
    sound: bool,
}

impl MotionIndex {
    pub(crate) fn read(input: impl Read + Seek) -> Result<Self> {
        let mut source = Source::new(input)?;
        let head = source.bytes(0, 12)?;
        if &head[..4] != b"RIFF" || &head[8..] != b"AVI " {
            return Err(invalid());
        }
        let (stream, track, movie) = layout(&mut source, &head)?;
        let fps = track.fps.ok_or_else(codec)?;
        if track.codec != "Motion JPEG"
            || !(0.1..=60.).contains(&fps)
            || stream > 99
            || u64::from(le(&head, 4)) + 8 != source.size
        {
            return Err(codec());
        }
        let mut index = Self {
            frames: Vec::new(),
            fps,
            sound: false,
        };
        index.collect(&mut source, movie, format!("{stream:02}").as_bytes(), false)?;
        let expected = track.duration.ok_or_else(codec)? * fps;
        if index.frames.is_empty() || (expected - index.frames.len() as f64).abs() > 0.01 {
            return Err(invalid());
        }
        Ok(index)
    }

    fn collect<R: Read + Seek>(
        &mut self,
        source: &mut Source<R>,
        mut range: Range<u64>,
        stream: &[u8],
        nested: bool,
    ) -> Result<()> {
        while !range.is_empty() {
            let Chunk { id, payload } = next(source, &mut range)?;
            if &id == b"rec " && !nested {
                self.collect(source, payload, stream, true)?;
            } else if &id[2..] == b"wb" {
                self.sound = true;
            } else if id[..2] == *stream && matches!(&id[2..], b"dc" | b"db") {
                if payload.is_empty() || payload.end - payload.start > 2 * 1024 * 1024 {
                    return Err(limit());
                }
                self.frames.push(payload);
            }
        }
        Ok(())
    }

    pub(crate) fn batch(
        &self,
        input: impl Read + Seek,
        start: u32,
        encode: impl Fn(&[u8]) -> String,
    ) -> Result<crate::library::model::AviFrames> {
        let mut source = Source::new(input)?;
        let mut images = Vec::new();
        for range in self.frames.iter().skip(start as usize).take(12) {
            let len = range.end - range.start;
            if source.read + len > 2 * 1024 * 1024 {
                break;
            }
            let bytes = source.bytes(range.start, len)?;
            if !bytes.starts_with(&[0xff, 0xd8, 0xff]) {
                return Err(codec());
            }
            images.push(encode(&bytes));
        }
        if images.is_empty() {
            return Err(invalid());
        }
        Ok(crate::library::model::AviFrames {
            images,
            fps: self.fps,
            count: self.frames.len() as u32,
            has_audio: self.sound,
        })
    }
}

#[cfg(test)]
mod motion_tests {
    use super::*;
    const AVI: &[u8] = include_bytes!("../../../tests/fixtures/generated-mjpeg.avi");

    #[test]
    fn rejects_other_codecs_truncated_movies_and_missing_frames() {
        let mpeg4 = include_bytes!("../../../tests/fixtures/generated-mpeg4.avi");
        assert!(MotionIndex::read(Cursor::new(mpeg4)).is_err());
        assert!(MotionIndex::read(Cursor::new(&AVI[..AVI.len() - 1])).is_err());
        let mut wrong = AVI.to_vec();
        let header = wrong.windows(4).position(|s| s == b"strh").unwrap();
        wrong[header + 40..header + 44].copy_from_slice(&99u32.to_le_bytes());
        assert!(MotionIndex::read(Cursor::new(wrong)).is_err());
    }

    #[test]
    fn indexes_complete_motion_jpeg_and_seeks_without_replaying_prior_frames() {
        let index = MotionIndex::read(Cursor::new(AVI)).unwrap();
        let batch = |start| index.batch(Cursor::new(AVI), start, |b| blake3::hash(b).to_string());
        let first = batch(0).unwrap();
        assert_eq!((first.count, first.fps, first.has_audio), (2, 2., false));
        assert_ne!(first.images[0], first.images[1]);
        assert_eq!(batch(1).unwrap().images, first.images[1..]);
        assert!(batch(u32::MAX).is_err());
    }
}
