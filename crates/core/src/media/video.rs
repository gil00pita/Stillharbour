//! Seek only within the inherited original. No paths, external tracks, or playback.
//! Metadata reads skip frame payloads. Posters read at most one video sample.
use super::*;
use image::metadata::Orientation;
use serde_json::{Value, json};
use std::{
    fs::File,
    io::{Seek, SeekFrom},
    ops::Range,
};
mod avc;
mod avi;
pub(crate) use avi::MotionIndex;
#[cfg(feature = "ffmpeg-probe")]
pub(super) mod ffmpeg;
mod hdr;
mod iso;
mod sample;

pub(super) const INVALID: &str = "No readable video track was found. The video may be incomplete or use an unsupported container.";
pub(super) const LIMIT: &str =
    "This video exceeds the header, frame or resolution limit for previews.";
#[cfg(not(feature = "ffmpeg-probe"))]
pub(super) const CODEC: &str = "No still frame available. Open the video to try playback.";
#[cfg(feature = "ffmpeg-probe")]
pub(super) const CODEC: &str = "No compatible independent video frame was found for this preview.";
fn invalid() -> AppError {
    AppError::new(ErrorCode::InvalidInput, INVALID)
}
fn limit() -> AppError {
    AppError::new(ErrorCode::Unsupported, LIMIT)
}
fn codec() -> AppError {
    AppError::new(ErrorCode::Unsupported, CODEC)
}

// Run only in a dedicated child. Container table counts can be much larger
// than the encoded header. Bound committed memory before invoking the parser.
#[cfg(windows)]
fn memory_budget() -> Result<std::os::windows::io::OwnedHandle> {
    use std::os::windows::io::{FromRawHandle, OwnedHandle};
    use windows_sys::Win32::System::{JobObjects::*, Threading::GetCurrentProcess};
    let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
    limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_PROCESS_MEMORY;
    limits.ProcessMemoryLimit = 512 * 1024 * 1024;
    // SAFETY: The unnamed job is privately owned. The SDK struct and handle
    // stay live for both calls. Only this worker joins the constrained job.
    unsafe {
        let raw = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if raw.is_null() {
            return Err(limit());
        }
        let job = OwnedHandle::from_raw_handle(raw);
        if SetInformationJobObject(
            raw,
            JobObjectExtendedLimitInformation,
            (&limits as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast(),
            std::mem::size_of_val(&limits) as u32,
        ) == 0
            || AssignProcessToJobObject(raw, GetCurrentProcess()) == 0
        {
            return Err(limit());
        }
        Ok(job)
    }
}

fn inherited() -> Result<File> {
    #[cfg(windows)]
    let handle =
        std::os::windows::io::AsHandle::as_handle(&std::io::stdin()).try_clone_to_owned()?;
    #[cfg(unix)]
    let handle = std::os::fd::AsFd::as_fd(&std::io::stdin()).try_clone_to_owned()?;
    let file = File::from(handle);
    if !file.metadata()?.is_file() {
        return Err(invalid());
    }
    Ok(file)
}

struct Source<R> {
    input: R,
    size: u64,
    read: u64,
    requests: u32,
}
impl<R: Read + Seek> Source<R> {
    fn new(mut input: R) -> Result<Self> {
        let size = input.seek(SeekFrom::End(0))?;
        Ok(Self {
            input,
            size,
            read: 0,
            requests: 0,
        })
    }
    fn bytes(&mut self, start: u64, len: u64) -> Result<Vec<u8>> {
        if start > self.size || len > self.size - start {
            return Err(invalid());
        }
        if len > 16 * 1024 * 1024 || self.read + len > MAX_INPUT_BYTES || self.requests >= 4096 {
            return Err(limit());
        }
        self.requests += 1;
        self.read += len;
        self.input.seek(SeekFrom::Start(start))?;
        let mut bytes = vec![0; len as usize];
        self.input.read_exact(&mut bytes)?;
        Ok(bytes)
    }
    fn track(&mut self, poster: bool) -> Result<Track> {
        let head = self.bytes(0, 12)?;
        let track = if &head[..4] == b"RIFF" && &head[8..] == b"AVI " {
            avi::track(self, &head, poster)?
        } else {
            iso::track(self, &head)?
        };
        if track.width == 0 || track.height == 0 {
            return Err(invalid());
        }
        Ok(track)
    }
}

struct Track {
    sample_entry: Option<sample::Description>,
    #[cfg(feature = "ffmpeg-probe")]
    probe_track_id: Option<u32>,
    container: &'static str,
    codec: String,
    audio_codec: Option<&'static str>,
    width: u32,
    height: u32,
    duration: Option<f64>,
    fps: Option<f64>,
    created: Option<String>,
    orientation: u8,
    frame: Option<Range<u64>>,
    config: Option<Vec<u8>>,
}

/// For the isolated AVI viewer only. Verify the inherited descriptor and
/// use the visible track dimensions, excluding any decoder row padding.
#[cfg(windows)]
pub fn avi_viewer_input() -> Result<(std::os::windows::io::OwnedHandle, u32, u32)> {
    let budget = memory_budget()?;
    let mut source = Source::new(inherited()?)?;
    let head = source.bytes(0, 12)?;
    if &head[..4] != b"RIFF" || &head[8..] != b"AVI " {
        return Err(invalid());
    }
    let track = avi::track(&mut source, &head, false)?;
    source.input.rewind()?;
    Ok((budget, track.width, track.height))
}

pub(super) fn metadata() -> Result<Value> {
    #[cfg(windows)]
    let _budget = memory_budget()?;
    let mut source = Source::new(inherited()?)?;
    #[cfg(feature = "ffmpeg-probe")]
    if let Some(container) = ffmpeg::identify(&mut source)? {
        return ffmpeg::metadata(&mut source, Some(container));
    }
    let track = source.track(false)?;
    let mut raw = json!({
        "StillharbourMetadataPolicy":"video-v2","FileType":track.container,
        "ImageWidth":track.width, "ImageHeight":track.height, "Orientation":track.orientation,
        "VideoCodec":track.codec
    });
    if let Some(audio) = track.audio_codec {
        raw["AudioCodec"] = audio.into();
    }
    #[cfg(feature = "ffmpeg-probe")]
    if track.probe_track_id.is_some() {
        ffmpeg::enrich_track(&mut source, &track, &mut raw)?;
    }
    if let Some(t) = track.duration.filter(|v| v.is_finite() && *v > 0.0) {
        raw["Duration"] = t.into();
    }
    if let Some(f) = track
        .fps
        .filter(|v| v.is_finite() && *v > 0.0 && *v <= 1000.0)
    {
        raw["VideoFrameRate"] = f.into();
    }
    if let Some(d) = track.created {
        raw["CreateDate"] = d.into();
    }
    Ok(json!([raw]))
}

pub(super) fn file_poster(edge: u32, decoder: Option<VideoPosterDecoder>) -> Result<MediaReport> {
    #[cfg(windows)]
    let _budget = memory_budget()?;
    let mut source = poster_source(inherited()?, edge)?;
    // Only the supervised file worker can enter the native fallback.
    #[cfg(feature = "ffmpeg-probe")]
    if let Some(container) = ffmpeg::identify(&mut source)? {
        return ffmpeg::poster(source, edge, ffmpeg::Target::Container(container));
    }
    let track = source.track(true)?;
    #[cfg(feature = "ffmpeg-probe")]
    if track.probe_track_id.is_some() {
        return ffmpeg::poster(source, edge, ffmpeg::Target::Selected(&track));
    }
    decode_poster(source, track, edge, decoder)
}
pub(super) fn poster(input: impl Read + Seek, edge: u32) -> Result<MediaReport> {
    let mut source = poster_source(input, edge)?;
    let track = source.track(true)?;
    decode_poster(source, track, edge, None)
}

fn poster_source<R: Read + Seek>(input: R, edge: u32) -> Result<Source<R>> {
    if !crate::rendition::supported_edge(edge) {
        return Err(limit());
    }
    Source::new(input)
}

fn decode_poster(
    mut source: Source<impl Read + Seek>,
    track: Track,
    edge: u32,
    decoder: Option<VideoPosterDecoder>,
) -> Result<MediaReport> {
    let range = track.frame.as_ref().ok_or_else(codec)?;
    if track.width > 8192
        || track.height > 8192
        || u64::from(track.width) * u64::from(track.height) > 16_777_216
    {
        return Err(limit());
    }
    let bytes = source.bytes(range.start, range.end - range.start)?;
    let mut report = if track.container != "AVI" {
        let frame = track.config.as_deref().map_or_else(
            || Err(codec()),
            |config| avc::decode(config, &bytes, (track.width, track.height)),
        );
        let orientation = Orientation::from_exif(track.orientation).ok_or_else(invalid)?;
        match frame {
            Ok(image) => {
                let mut report = render(image, edge, orientation, None)?;
                report.color_policy =
                    "H.264 poster, limited range SDR, BT.709 HD or BT.601 SD".into();
                report
            }
            Err(error) if error.message == CODEC => {
                let decoder = decoder.ok_or_else(codec)?;
                let entry = track.sample_entry.as_ref().ok_or_else(codec)?;
                let signal = if let Some(hdr) = &entry.hdr {
                    hdr.check_picture(&bytes).ok_or_else(codec)?;
                    Some(hdr.signal)
                } else {
                    None
                };
                let movie = sample::movie(&entry.bytes, &bytes, track.width, track.height);
                let longest = track.width.max(track.height);
                let scale = |side: u32| ((side * edge.min(longest) + longest / 2) / longest).max(1);
                let (width, height) = (scale(track.width), scale(track.height));
                let image = decoder(movie, width, height, signal).ok_or_else(codec)?;
                if image.dimensions() != (width, height) {
                    return Err(invalid());
                }
                let mut report = render(image.into(), edge, orientation, None)?;
                report.source_width = track.width;
                report.source_height = track.height;
                report.color_policy = match signal.map(|s| s.transfer) {
                    Some(HdrTransfer::Pq) => "10-bit BT.2020 PQ, Hable tone mapping to sRGB",
                    Some(HdrTransfer::Hlg) => "10-bit BT.2020 HLG, Hable tone mapping to sRGB",
                    None => "System video decoder, approximate SDR poster",
                }
                .into();
                report
            }
            Err(error) => return Err(error),
        }
    } else if track.codec == "Motion JPEG" && bytes.starts_with(&[0xff, 0xd8]) {
        let reader = image_reader(&bytes)?;
        let dimensions = checked_decoder(reader)?.dimensions();
        if dimensions != (track.width, track.height) {
            return Err(invalid());
        }
        decode_bytes(&bytes, edge, PreviewFormat::Auto)?
    } else {
        return Err(codec());
    };
    report.input_read_bytes = source.read;
    Ok(report)
}

#[cfg(test)]
mod tests {
    #[cfg(all(windows, feature = "ffmpeg-probe"))]
    #[test]
    fn playback_worker_enforces_private_memory_limit() {
        // Attaching the test runner to the job would constrain unrelated tests.
        const CHILD: &str = "STILLHARBOUR_TEST_MEMORY_CHILD";
        if std::env::var_os(CHILD).is_some() {
            let _budget = super::memory_budget().unwrap();
            let mut buffer = Vec::<u8>::new();
            assert!(buffer.try_reserve_exact(513 * 1024 * 1024).is_err());
            return;
        }
        let child = std::process::Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "media::video::tests::playback_worker_enforces_private_memory_limit",
            ])
            .env(CHILD, "1")
            .output()
            .unwrap();
        assert!(child.status.success());
        assert!(String::from_utf8_lossy(&child.stdout).contains("1 passed"));
    }

    use super::*;
    const AVC: &[u8] = include_bytes!("../../tests/fixtures/generated-avc.mp4");
    const MJPEG: &[u8] = include_bytes!("../../tests/fixtures/generated-mjpeg.avi");
    #[test]
    fn mobile_clips_use_the_movie_brand_and_decode_an_independent_frame() {
        let clips: [(&str, &[u8]); 3] = [
            (
                "M4V",
                include_bytes!("../../tests/fixtures/generated-avc.m4v"),
            ),
            (
                "3GP",
                include_bytes!("../../tests/fixtures/generated-avc.3gp"),
            ),
            (
                "3G2",
                include_bytes!("../../tests/fixtures/generated-avc.3g2"),
            ),
        ];
        for (brand, bytes) in clips {
            let track = Source::new(Cursor::new(bytes))
                .unwrap()
                .track(false)
                .unwrap();
            assert_eq!(track.container, brand);
            assert_eq!(track.codec, "H.264");
            assert_eq!(track.duration, Some(1.0));
            let frame = poster(Cursor::new(bytes), 32).unwrap();
            crate::rendition::validate(&frame, 32).unwrap();
            assert_eq!((frame.thumbnail_width, frame.thumbnail_height), (32, 24));
        }
    }
    #[test]
    fn posters_are_real_frames_at_gallery_and_viewer_tiers() {
        for bytes in [AVC, MJPEG] {
            let mut source = Source::new(Cursor::new(bytes)).unwrap();
            let info = source.track(false).unwrap();
            assert_eq!(
                (info.width, info.height, info.duration, info.fps),
                (64, 48, Some(1.0), Some(2.0))
            );
            assert!(source.read < source.size);
            for edge in [32, 256, 2048] {
                let report = poster(Cursor::new(bytes), edge).unwrap();
                crate::rendition::validate(&report, edge).unwrap();
                assert_eq!(report.thumbnail_width, edge.min(64));
                let pixels = image::load_from_memory(&report.png).unwrap().into_rgb8();
                assert!(pixels.pixels().any(|p| p[0] > 150 && p[1] < 100));
                assert!(pixels.pixels().any(|p| p[2] > 150 && p[0] < 100));
            }
        }
    }
    #[test]
    fn sync_sample_after_a_leading_delta_frame_produces_the_same_poster() {
        let mut bytes = AVC.to_vec();
        let field = |tag: &[u8; 4]| AVC.windows(4).position(|s| s == tag).unwrap();
        let read = |at: usize| u32::from_be_bytes(AVC[at..at + 4].try_into().unwrap()) as usize;
        let sizes = field(b"stsz") + 16;
        let (first, second) = (read(sizes), read(sizes + 4));
        let start = read(field(b"stco") + 12);
        bytes[start..start + first + second].rotate_left(first);
        bytes[sizes..sizes + 8].rotate_left(4);
        let sync = field(b"stss") + 12;
        bytes[sync..sync + 4].copy_from_slice(&2u32.to_be_bytes());
        assert_eq!(
            poster(Cursor::new(&bytes), 256).unwrap().png,
            poster(Cursor::new(AVC), 256).unwrap().png
        );
        for bad in [0, 3, u32::MAX] {
            bytes[sync..sync + 4].copy_from_slice(&bad.to_be_bytes());
            assert!(poster(Cursor::new(&bytes), 256).is_err());
        }
    }

    #[test]
    fn desktop_decoder_gets_only_one_local_sample_and_rotation_is_applied_once() {
        let input = include_bytes!("../../tests/fixtures/generated-portrait-hevc.mp4");
        let mut source = Source::new(Cursor::new(input)).unwrap();
        let track = source.track(true).unwrap();
        let report = decode_poster(
            source,
            track,
            256,
            Some(|movie, width, height, signal| {
                assert_eq!(signal, None);
                let mut sample = Source::new(Cursor::new(&movie)).unwrap();
                let track = sample.track(true).unwrap();
                assert_eq!(track.orientation, 1);
                assert_eq!(track.fps, Some(2.0));
                assert_eq!(track.audio_codec, None);
                assert_eq!((width, height), (256, 192));
                let range = track.frame.unwrap();
                let original = include_bytes!("../../tests/fixtures/generated-portrait-hevc.mp4");
                let original_range = Source::new(Cursor::new(original))
                    .unwrap()
                    .track(true)
                    .unwrap()
                    .frame
                    .unwrap();
                assert_eq!(
                    &movie[range.start as usize..range.end as usize],
                    &original[original_range.start as usize..original_range.end as usize]
                );
                assert_eq!(
                    &movie[range.end as usize + 4..range.end as usize + 8],
                    b"moov"
                );
                Some(image::RgbaImage::new(width, height))
            }),
        )
        .unwrap();
        assert_eq!(
            (report.thumbnail_width, report.thumbnail_height),
            (192, 256)
        );
        assert!(report.orientation_applied);
        crate::rendition::validate(&report, 256).unwrap();
    }

    #[test]
    fn external_protected_and_out_of_range_samples_never_reach_the_desktop_decoder() {
        let input = include_bytes!("../../tests/fixtures/generated-portrait-hevc.mp4");
        for (tag, offset, replacement) in [
            (b"url ", 7, 0u8),
            (b"hvc1", 0, b'x'),
            (b"stco", 12, 0xff),
            (b"hvcC", 21, 0xfa),
        ] {
            let mut bytes = input.to_vec();
            let position = bytes.windows(4).position(|s| s == tag).unwrap();
            bytes[position + offset] = replacement;
            let mut source = Source::new(Cursor::new(&bytes)).unwrap();
            if let Ok(track) = source.track(true) {
                assert!(
                    decode_poster(
                        source,
                        track,
                        256,
                        Some(|_, _, _, _| panic!("unsafe fallback"))
                    )
                    .is_err()
                );
            }
        }
    }

    #[test]
    fn skips_large_payloads_and_applies_movie_rotation() {
        use std::io::Write;
        let mut bytes = AVC.to_vec();
        let tkhd = bytes.windows(4).position(|s| s == b"tkhd").unwrap();
        let matrix = tkhd + 44;
        for (i, n) in [0i32, -65536, 0, 65536, 0].into_iter().enumerate() {
            bytes[matrix + i * 4..matrix + i * 4 + 4].copy_from_slice(&n.to_be_bytes());
        }
        let moov = bytes.windows(4).position(|s| s == b"moov").unwrap() - 4;
        let mut file = tempfile::tempfile().unwrap();
        file.write_all(&bytes[..moov]).unwrap();
        file.write_all(&(64u32 << 20).to_be_bytes()).unwrap();
        file.write_all(b"free").unwrap();
        file.seek(SeekFrom::Start(moov as u64 + (64 << 20)))
            .unwrap();
        file.write_all(&bytes[moov..]).unwrap();
        let report = poster(file, 2048).unwrap();
        assert_eq!((report.thumbnail_width, report.thumbnail_height), (48, 64));
        assert!(report.orientation_applied);
        assert!(report.input_read_bytes < 4096);
    }
    #[test]
    fn broken_headers_wrong_streams_and_overruns_do_not_produce_frames() {
        for data in [AVC, MJPEG] {
            for n in [0, 7, 12, 28, data.len() / 2, data.len() - 1] {
                assert!(poster(Cursor::new(&data[..n]), 256).is_err());
            }
        }
        let mut avi = MJPEG.to_vec();
        let position = avi.windows(4).position(|s| s == b"strf").unwrap() + 24;
        avi[position..position + 4].copy_from_slice(b"DIVX");
        assert_eq!(
            Source::new(Cursor::new(&avi))
                .unwrap()
                .track(false)
                .unwrap()
                .codec,
            "DIVX"
        );
        assert_eq!(poster(Cursor::new(avi), 256).unwrap_err().message, CODEC);
        let mut avc = AVC.to_vec();
        let offset = avc.windows(4).position(|s| s == b"stco").unwrap() + 12;
        avc[offset..offset + 4].copy_from_slice(&0u32.to_be_bytes());
        assert!(poster(Cursor::new(avc), 256).is_err());
    }
}
