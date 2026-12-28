//! Read-only, seekable video delivery for the desktop media element.
use super::*;
use std::io::{Seek, SeekFrom};
use std::ops::Range;

pub const VIDEO_PLAYBACK_POLICY: &str = "playback-v1";
const MAX_CHUNK: u64 = 2 * 1024 * 1024;

#[derive(Debug)]
pub struct VideoChunk {
    pub mime: &'static str,
    pub total: u64,
    /// An exclusive end, or None for an unsatisfiable range.
    pub span: Option<Range<u64>>,
    pub bytes: Vec<u8>,
}

fn number(value: &str) -> Option<u64> {
    value
        .bytes()
        .all(|b| b.is_ascii_digit())
        .then(|| value.parse().ok())
        .flatten()
}

// Accept a single HTTP byte range. Media elements may probe the beginning,
// seek to the end for the movie index, and then issue open-ended reads.
fn requested_span(header: Option<&str>, size: u64) -> Option<Range<u64>> {
    let Some(header) = header else {
        return Some(0..size.min(MAX_CHUNK));
    };
    let (unit, spec) = header.split_once('=')?;
    if !unit.eq_ignore_ascii_case("bytes") || spec.len() > 41 {
        return None;
    }
    let (first, last) = spec.split_once('-')?;
    let (start, end) = if first.is_empty() {
        (size.saturating_sub(number(last)?), size)
    } else {
        let end = if last.is_empty() {
            size
        } else {
            number(last)?.saturating_add(1).min(size)
        };
        (number(first)?, end)
    };
    (start < end).then(|| start..end.min(start.saturating_add(MAX_CHUNK)))
}

fn video_mime(kind: &str, header: &[u8; 12]) -> Result<&'static str> {
    match kind {
        "AVI" if &header[..4] == b"RIFF" && &header[8..] == b"AVI " => Ok("video/x-msvideo"),
        "MP4" | "M4V" if &header[4..8] == b"ftyp" => Ok("video/mp4"),
        "3GP" if &header[4..11] == b"ftyp3gp" => Ok("video/3gpp"),
        "3G2" if &header[4..11] == b"ftyp3g2" => Ok("video/3gpp2"),
        "MOV"
            if matches!(
                &header[4..8],
                b"ftyp" | b"wide" | b"mdat" | b"moov" | b"free"
            ) =>
        {
            Ok("video/quicktime")
        }
        _ => Err(AppError::new(
            ErrorCode::Unsupported,
            "Unsupported video container.",
        )),
    }
}

impl Library {
    /// Only the native player adapter receives this read-only handle. Do not
    /// expose paths, renderer-picked applications or shell arguments.
    pub fn avi_handle(&self, id: &str, revision: &str) -> Result<fs::File> {
        self.with_video_source(id, revision, false, &self.maintenance, |file, kind| {
            check_avi(file, kind)?;
            Ok(file.try_clone()?)
        })
    }

    /// An explicitly requested external viewer only receives an already
    /// authorized video handle and a fixed, header-checked container type.
    pub fn external_video(&self, id: &str, revision: &str) -> Result<(fs::File, &'static str)> {
        self.with_video_source(id, revision, false, &self.maintenance, |file, kind| {
            let mut header = [0; 12];
            file.read_exact(&mut header)?;
            let mime = video_mime(kind, &header)?;
            file.rewind()?;
            Ok((file.try_clone()?, mime))
        })
    }

    pub fn avi_frames(
        &self,
        id: &str,
        revision: &str,
        start: u32,
        encode: impl Fn(&[u8]) -> String,
    ) -> Result<Option<AviFrames>> {
        self.with_video_source(id, revision, false, &self.maintenance, |file, kind| {
            check_avi(file, kind)?;
            let mut slot = self.motion_index.lock().map_err(|_| lock_error())?;
            if !slot
                .as_ref()
                .is_some_and(|(asset, rev, _)| asset == id && rev == revision)
            {
                let index = match crate::media::MotionIndex::read(&mut *file) {
                    Ok(index) => index,
                    Err(error)
                        if matches!(
                            error.code,
                            ErrorCode::Unsupported | ErrorCode::InvalidInput
                        ) =>
                    {
                        return Ok(None);
                    }
                    Err(error) => return Err(error),
                };
                *slot = Some((id.to_owned(), revision.to_owned(), index));
            }
            let (_, _, index) = slot.as_ref().ok_or_else(lock_error)?;
            match index.batch(file, start, encode) {
                Ok(batch) => Ok(Some(batch)),
                Err(error) if error.code == ErrorCode::Unsupported => Ok(None),
                Err(error) => Err(error),
            }
        })
    }

    pub fn video_chunk(
        &self,
        asset_id: &str,
        revision: &str,
        policy: &str,
        range: Option<&str>,
        head: bool,
    ) -> Result<VideoChunk> {
        let copy = cfg!(feature = "ffmpeg-probe") && policy == playback_copy::POLICY;
        if !copy && policy != VIDEO_PLAYBACK_POLICY {
            return Err(invalid("Invalid video policy."));
        }
        self.with_video_source(asset_id, revision, copy, &self.maintenance, |file, kind| {
            #[cfg(feature = "ffmpeg-probe")]
            if copy {
                let data = self.playback_bytes(asset_id, revision)?;
                return chunk(
                    &mut std::io::Cursor::new(&data[..]),
                    data.len() as u64,
                    "video/mp4",
                    range,
                    head,
                );
            }
            let mut header = [0; 12];
            file.read_exact(&mut header)?;
            let mime = video_mime(kind, &header)?;
            chunk(file, file.metadata()?.len(), mime, range, head)
        })
    }

    // Keep the original authorization and identity checks around both reads
    // and preparation, even when satisfying a range entirely from memory.
    pub(super) fn with_video_source<T>(
        &self,
        asset_id: &str,
        revision: &str,
        copy: bool,
        cancel: &AtomicBool,
        read: impl FnOnce(&mut fs::File, &str) -> Result<T>,
    ) -> Result<T> {
        if asset_id.len() != 36
            || uuid::Uuid::parse_str(asset_id).is_err()
            || revision.len() != 64
            || !revision.bytes().all(|b| b.is_ascii_hexdigit())
        {
            return Err(invalid("Invalid video identity or policy."));
        }
        let _admission = self.playback_gate.try_start()?;
        let _cache = self.cache_gate.read().map_err(|_| lock_error())?;
        if self.maintenance.load(Ordering::Acquire) {
            return Err(AppError::new(
                ErrorCode::Busy,
                "Library maintenance is running.",
            ));
        }
        let source =
            || store::playback_source(&self.catalog, asset_id.into(), revision.into(), copy);
        let expected = source()?;
        let (root_id, relative, kind) = &expected;
        let root = store::root(&self.catalog, root_id.clone())?;
        let open = || native::open_asset(&root.path, &root.identity, &root.volume, relative);
        let mut file = open()?;
        let _lease = self.resources.acquire(
            filesystem::identity(&file)?.volume,
            Class::Interactive,
            Work::Rendition,
            cancel,
        )?;
        let changed = || AppError::new(ErrorCode::Conflict, "Video changed. Rescan the folder.");
        if native::revision(&file)? != revision {
            return Err(changed());
        }
        let result = read(&mut file, kind)?;
        if native::revision(&file)? != revision
            || native::revision(&open()?)? != revision
            || source()? != expected
            || self.maintenance.load(Ordering::Acquire)
        {
            return Err(changed());
        }
        Ok(result)
    }
}

fn check_avi(file: &mut fs::File, kind: &str) -> Result<()> {
    let mut header = [0; 12];
    file.read_exact(&mut header)?;
    if video_mime(kind, &header)? != "video/x-msvideo" {
        return Err(invalid("Only AVI videos can use this player."));
    }
    file.rewind()?;
    Ok(())
}

fn chunk(
    file: &mut (impl Read + Seek),
    total: u64,
    mime: &'static str,
    range: Option<&str>,
    head: bool,
) -> Result<VideoChunk> {
    let span = if head {
        Some(0..total)
    } else {
        requested_span(range, total)
    };
    let mut bytes = Vec::new();
    if !head && let Some(bounds) = &span {
        file.seek(SeekFrom::Start(bounds.start))?;
        bytes.resize((bounds.end - bounds.start) as usize, 0);
        file.read_exact(&mut bytes)?;
    }
    Ok(VideoChunk {
        mime,
        total,
        span,
        bytes,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mobile_containers_must_match_the_current_file_header() {
        let gp = b"\0\0\0 ftyp3gp6";
        let g2 = b"\0\0\0 ftyp3g2b";
        assert_eq!(video_mime("3GP", gp).unwrap(), "video/3gpp");
        assert_eq!(video_mime("3G2", g2).unwrap(), "video/3gpp2");
        assert!(video_mime("3GP", g2).is_err());
        assert!(video_mime("3G2", gp).is_err());
    }

    #[test]
    fn handles_probes_seeks_suffixes_and_bounds_large_reads() {
        assert_eq!(requested_span(Some("bytes=0-1"), 10), Some(0..2));
        assert_eq!(requested_span(Some("bytes=7-"), 10), Some(7..10));
        assert_eq!(requested_span(Some("bytes=-3"), 10), Some(7..10));
        assert_eq!(requested_span(Some("bytes=-20"), 10), Some(0..10));
        assert_eq!(
            requested_span(Some("bytes=2-18446744073709551615"), 10),
            Some(2..10)
        );
        assert_eq!(requested_span(None, u64::MAX), Some(0..MAX_CHUNK));
        assert_eq!(
            requested_span(Some("bytes=8-"), u64::MAX),
            Some(8..MAX_CHUNK + 8)
        );
    }

    #[test]
    fn rejects_invalid_or_multiple_ranges() {
        for value in [
            "bytes=10-",
            "bytes=7-4",
            "bytes=-0",
            "bytes=-",
            "bytes=+1-2",
            "bytes=0-1,5-7",
            "bytes=18446744073709551616-",
            "bytes=1--2",
            "items=0-1",
        ] {
            assert_eq!(requested_span(Some(value), 10), None, "{value}");
        }
    }
}
