//! Restrict the ISO parser to a bounded movie box. Never walk a multi-GiB
//! media payload or follow an external media reference.
use super::*;
use mp4parse::{CodecType, SampleEntry, TrackType, VideoCodecSpecific};

fn creation_time(moov: &[u8]) -> Option<String> {
    let mut bytes = moov;
    while bytes.len() >= 8 {
        let len = u32::from_be_bytes(bytes[..4].try_into().ok()?) as usize;
        if len < 8 {
            break;
        }
        let payload = bytes.get(8..len)?;
        if &bytes[4..8] == b"mvhd" {
            let seconds = match payload.first()? {
                0 => u64::from(u32::from_be_bytes(payload.get(4..8)?.try_into().ok()?)),
                1 => u64::from_be_bytes(payload.get(4..12)?.try_into().ok()?),
                _ => return None,
            };
            if seconds == 0 || seconds == u64::from(u32::MAX) {
                return None;
            }
            let date = chrono::DateTime::from_timestamp(
                i64::try_from(seconds).ok()?.checked_sub(2_082_844_800)?,
                0,
            )?;
            return Some(date.format("%Y:%m:%d %H:%M:%SZ").to_string());
        }
        bytes = &bytes[len..];
    }
    None
}

// stss entries are one-based sample numbers, not chunk numbers. Resolve
// just the first sync sample without expanding a potentially huge index.
fn first_sample(track: &mp4parse::Track, media: &[Range<u64>]) -> Option<Range<u64>> {
    let index = match &track.stss {
        Some(sync) => sync.samples.first()?.checked_sub(1)?,
        None => 0,
    };
    let chunks = &track.stco.as_ref()?.offsets;
    let runs = &track.stsc.as_ref()?.samples;
    let sizes = track.stsz.as_ref()?;
    if runs.first()?.first_chunk != 1 {
        return None;
    }
    let mut remaining = u64::from(index);
    for (i, run) in runs.iter().enumerate() {
        let per_chunk = u64::from(run.samples_per_chunk);
        let first = run.first_chunk.checked_sub(1)? as usize;
        let end = match runs.get(i + 1) {
            Some(next) => next.first_chunk.checked_sub(1)? as usize,
            None => chunks.len(),
        };
        if first >= end || end > chunks.len() || per_chunk == 0 {
            return None;
        }
        let count = (end - first) as u64 * per_chunk;
        if remaining >= count {
            remaining -= count;
            continue;
        }
        if run.sample_description_index != 1 {
            return None;
        }
        let chunk = *chunks.get(first + (remaining / per_chunk) as usize)?;
        let preceding = remaining % per_chunk;
        let (skip, len) = if sizes.sample_size != 0 {
            (preceding * u64::from(sizes.sample_size), sizes.sample_size)
        } else {
            let n = index as usize;
            let previous = sizes
                .sample_sizes
                .get(n.checked_sub(preceding as usize)?..n)?;
            (
                previous.iter().map(|&size| u64::from(size)).sum(),
                *sizes.sample_sizes.get(n)?,
            )
        };
        let start = chunk.checked_add(skip)?;
        let end = start.checked_add(u64::from(len))?;
        return (len > 0
            && media
                .iter()
                .any(|data| chunk >= data.start && end <= data.end))
        .then_some(start..end);
    }
    None
}

pub(super) fn track<R: Read + Seek>(source: &mut Source<R>, head: &[u8]) -> Result<Track> {
    let mut container = match &head[4..8] {
        b"ftyp" => "MP4",
        b"wide" | b"mdat" | b"moov" | b"free" => "MOV",
        _ => return Err(invalid()),
    };
    let mut movie = None;
    let mut media = Vec::new();
    let mut start = 0;
    while start < source.size {
        let header = source.bytes(start, 8)?;
        let (len, header_len) = match u32::from_be_bytes(header[..4].try_into().unwrap()) {
            0 => (source.size - start, 8),
            1 => (
                u64::from_be_bytes(source.bytes(start + 8, 8)?.try_into().unwrap()),
                16,
            ),
            len => (u64::from(len), 8),
        };
        if len < header_len || len > source.size - start {
            return Err(invalid());
        }
        match &header[4..] {
            b"moov" if movie.is_none() => {
                movie = Some((source.bytes(start, len)?, header_len as usize))
            }
            b"moov" => return Err(invalid()),
            b"ftyp" if len >= header_len + 4 => {
                container = match source.bytes(start + header_len, 4)?.as_slice() {
                    b"qt  " => "MOV",
                    b"M4V " => "M4V",
                    [b'3', b'g', b'p', _] => "3GP",
                    [b'3', b'g', b'2', _] => "3G2",
                    _ => "MP4",
                };
            }
            b"mdat" => media.push(start + header_len..start + len),
            _ => {}
        }
        start += len;
    }
    let (moov, offset) = movie.ok_or_else(invalid)?;
    if media.is_empty() {
        return Err(invalid());
    }
    let context = mp4parse::read_mp4(&mut moov.as_slice()).map_err(|_| invalid())?;
    let track = context
        .tracks
        .iter()
        .find(|t| t.track_type == TrackType::Video && !t.tkhd.as_ref().is_some_and(|h| h.disabled))
        .ok_or_else(invalid)?;
    let header = track.tkhd.as_ref().ok_or_else(invalid)?;
    let m = &header.matrix;
    let orientation = match (m.a, m.b, m.c, m.d) {
        (0, 65536, -65536, 0) => 6,
        (0, -65536, 65536, 0) => 8,
        (-65536, 0, 0, -65536) => 3,
        _ => 1,
    };
    let mut width = header.width >> 16;
    let mut height = header.height >> 16;
    let mut config = None;
    let mut name = "Unknown".to_owned();
    if let Some(SampleEntry::Video(video)) =
        track.stsd.as_ref().and_then(|s| s.descriptions.first())
    {
        width = u32::from(video.width);
        height = u32::from(video.height);
        name = format!("{:?}", video.codec_type);
        if let VideoCodecSpecific::AVCConfig(avcc) = &video.codec_specific
            && video.protection_info.is_empty()
            && avcc.len() <= 65536
        {
            name = "H.264".into();
            config = Some(avcc.to_vec());
        }
    }
    let duration = track
        .duration
        .as_ref()
        .zip(track.timescale.as_ref())
        .filter(|(d, s)| d.0 > 0 && s.0 > 0)
        .map(|(d, s)| d.0 as f64 / s.0 as f64);
    let count = track.stts.as_ref().map(|s| {
        s.samples
            .iter()
            .map(|sample| u64::from(sample.sample_count))
            .sum::<u64>()
    });
    let fps = duration.zip(count).map(|(d, n)| n as f64 / d);
    // Describe the first enabled sound track only. A sample description
    // identifies a codec, but does not establish decodability or audibility.
    let audio_codec = context
        .tracks
        .iter()
        .find(|t| t.track_type == TrackType::Audio && !t.tkhd.as_ref().is_some_and(|h| h.disabled))
        .and_then(|t| t.stsd.as_ref()?.descriptions.first())
        .and_then(|entry| {
            let SampleEntry::Audio(audio) = entry else {
                return None;
            };
            if !audio.protection_info.is_empty() {
                return None;
            }
            match audio.codec_type {
                CodecType::AAC => Some("AAC"),
                CodecType::MP3 => Some("MP3"),
                CodecType::FLAC => Some("FLAC"),
                CodecType::Opus => Some("Opus"),
                _ => None,
            }
        });
    let sample_entry = track
        .track_id
        .and_then(|id| super::sample::description(&moov[offset..], id, width, height));
    Ok(Track {
        sample_entry,
        #[cfg(feature = "ffmpeg-probe")]
        probe_track_id: track
            .track_id
            .filter(|id| *id > 0 && name == "Unknown" && matches!(container, "MOV" | "MP4")),
        container,
        codec: name,
        audio_codec,
        width,
        height,
        duration,
        fps,
        created: creation_time(&moov[offset..]),
        orientation,
        config,
        frame: first_sample(track, &media),
    })
}
