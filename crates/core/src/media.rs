//! Short-lived decoder worker. It accepts only backend-owned handles/paths;
//! process isolation and time/output caps are separate from decoder allocation limits.
use crate::{
    domain::{AppError, ErrorCode, Result},
    jobs::JobScheduler,
};
use image::{ImageDecoder, ImageReader, Limits};
use serde::{Deserialize, Serialize};
use std::{
    io::{Cursor, Read},
    path::Path,
    time::Duration,
};
use tokio::{io::AsyncReadExt, process::Command};
mod color;
mod cr2;
mod video;
pub(crate) use video::MotionIndex;
#[cfg(windows)]
pub use video::avi_viewer_input;
#[cfg(feature = "ffmpeg-probe")]
pub(crate) use video::ffmpeg::COPY_LIMIT;
#[cfg(feature = "ffmpeg-probe")]
pub use video::ffmpeg::{playback_worker, run_probe};
pub fn video_metadata_worker() -> Result<()> {
    metadata::write_result(video::metadata())
}
mod metadata;
pub(crate) use metadata::read_failure as read_metadata_failure;

pub fn metadata_worker() -> Result<()> {
    metadata::worker()
}

pub const MAX_INPUT_BYTES: u64 = 32 * 1024 * 1024;
pub const MAX_NATIVE_FILE_BYTES: u64 = 512 * 1024 * 1024;
pub const MAX_OUTPUT_BYTES: u64 = 2 * 1024 * 1024;
const ICC_POLICY_UNSUPPORTED: &str = "The embedded ICC color profile is invalid, too large or incompatible with the decoded pixels. Try a separate copy exported in sRGB.";
pub(crate) const EMPTY_FILE: &str =
    "This file is empty (0 bytes). Check that it finished copying or downloading.";
pub(crate) const INPUT_TOO_LARGE: &str = "This file is larger than the 32 MiB limit for reading metadata or creating previews here. Try a smaller copy.";
const UNKNOWN_FORMAT: &str = "The file header does not match a supported image format. Check the file type and try opening it in another app.";
const UNSUPPORTED_FORMAT: &str =
    "Stillharbour cannot read this image format here. Try a JPEG, PNG or WebP copy.";
const HEIF_HEADER: &str = "The file has a HEIF or HEIC header. This reader cannot open HEIF or HEIC. Try an exported JPEG copy.";
const VIDEO_HEADER: &str = "The file has an MP4 or QuickTime header but no readable video track. Check that it opens in a video player.";
// File-backed JPEG previews on macOS have a different side limit.
#[cfg(target_os = "macos")]
const IMAGE_LIMIT: &str = "This image exceeds the preview dimension or memory budget.";
#[cfg(not(target_os = "macos"))]
const IMAGE_LIMIT: &str = "The image exceeds the 12,000-pixel width or height limit or needs more than 128 MiB to decode. Try a smaller copy.";
const INVALID_IMAGE: &str = "Stillharbour recognized the image format but could not read the image data. Check that the file finished copying and opens in another app.";

/// Internal worker protocol; derived from catalog filename suffixes, not renderer input.
#[repr(u32)]
#[derive(Clone, Copy)]
pub enum PreviewFormat {
    Auto,
    Cr2,
    Cr3,
    Nef,
    Arw,
    Dng,
    Raf,
    Orf,
    Rw2,
    Crw,
    Pef,
    Video,
}
impl PreviewFormat {
    pub fn from_extension(extension: &str) -> Self {
        if extension.len() > 16 {
            return Self::Auto;
        }
        match extension.to_ascii_lowercase().as_str() {
            "cr2" => Self::Cr2,
            "cr3" => Self::Cr3,
            "nef" => Self::Nef,
            "arw" => Self::Arw,
            "dng" => Self::Dng,
            "raf" => Self::Raf,
            "orf" => Self::Orf,
            "rw2" => Self::Rw2,
            "crw" => Self::Crw,
            "pef" => Self::Pef,
            "mp4" | "m4v" | "mov" | "avi" | "3gp" | "3g2" => Self::Video,
            #[cfg(feature = "ffmpeg-probe")]
            "mkv" | "webm" | "mts" | "m2ts" | "ts" | "mpg" | "mpeg" | "vob" | "wmv" | "asf"
            | "flv" => Self::Video,
            _ => Self::Auto,
        }
    }
    fn from_code(code: u32) -> Result<Self> {
        Ok(match code {
            0 => Self::Auto,
            1 => Self::Cr2,
            2 => Self::Cr3,
            3 => Self::Nef,
            4 => Self::Arw,
            5 => Self::Dng,
            6 => Self::Raf,
            7 => Self::Orf,
            8 => Self::Rw2,
            9 => Self::Crw,
            10 => Self::Pef,
            11 => Self::Video,
            _ => {
                return Err(AppError::new(
                    ErrorCode::InvalidInput,
                    "Unknown preview format hint.",
                ));
            }
        })
    }
}

#[derive(Debug, Serialize, Deserialize)]
pub struct MediaReport {
    pub source_width: u32,
    pub source_height: u32,
    pub thumbnail_width: u32,
    pub thumbnail_height: u32,
    pub orientation_applied: bool,
    pub color_policy: String,
    pub png: Vec<u8>,
    #[serde(default)]
    pub display_dimensions: Option<(u32, u32)>,
    #[serde(default)]
    pub input_read_bytes: u64,
}

pub fn decode_thumbnail(path: &Path) -> Result<MediaReport> {
    let mut file = crate::filesystem::open_readonly(path)?;
    if !file.metadata()?.is_file() || file.metadata()?.len() > MAX_INPUT_BYTES {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            "Image exceeds the fixture decoder input limit.",
        ));
    }
    let mut bytes = Vec::new();
    Read::by_ref(&mut file)
        .take(MAX_INPUT_BYTES + 1)
        .read_to_end(&mut bytes)?;
    decode_bytes(
        &bytes,
        256,
        PreviewFormat::from_extension(
            path.extension()
                .and_then(|s| s.to_str())
                .unwrap_or_default(),
        ),
    )
}

fn baseline_format(format: Option<image::ImageFormat>) -> bool {
    matches!(
        format,
        Some(image::ImageFormat::Jpeg | image::ImageFormat::Png | image::ImageFormat::WebP)
    )
}

fn image_reader(bytes: &[u8]) -> Result<ImageReader<Cursor<&[u8]>>> {
    if bytes.is_empty() {
        return Err(AppError::new(ErrorCode::WorkerFailed, EMPTY_FILE));
    }
    let reader = ImageReader::new(Cursor::new(bytes)).with_guessed_format()?;
    #[cfg(not(target_os = "macos"))]
    if !baseline_format(reader.format()) {
        // Describe only the observed container signature. It does not prove
        // what tracks are present or that the rest of the file is intact.
        if bytes.get(4..8) == Some(b"ftyp") {
            let message = match bytes.get(8..12) {
                Some(b"heic" | b"heix" | b"hevc" | b"hevx" | b"mif1" | b"msf1") => {
                    Some(HEIF_HEADER)
                }
                Some(b"mp41" | b"mp42" | b"qt  " | b"M4V ") => Some(VIDEO_HEADER),
                _ => None,
            };
            if let Some(message) = message {
                return Err(AppError::new(ErrorCode::Unsupported, message));
            }
        }
    }
    Ok(reader)
}

fn decode_bytes(bytes: &[u8], edge: u32, hint: PreviewFormat) -> Result<MediaReport> {
    if bytes.len() as u64 > MAX_INPUT_BYTES || !crate::rendition::supported_edge(edge) {
        return Err(AppError::new(
            ErrorCode::Unsupported,
            "Preview exceeds its input or size budget.",
        ));
    }
    if matches!(hint, PreviewFormat::Video) {
        return video::poster(Cursor::new(bytes), edge);
    }
    #[cfg(not(target_os = "macos"))]
    if cr2::matches(bytes) {
        let (preview, orientation) = cr2::preview(bytes)?;
        return decode_reader(image_reader(preview)?, edge, orientation);
    }
    let reader = image_reader(bytes)?;
    #[cfg(target_os = "macos")]
    if !baseline_format(reader.format()) {
        return crate::native_preview::decode(bytes, edge, hint);
    }
    let result = decode_reader(reader, edge, None);
    // Only an explicit unsupported color policy may use the native color
    // transform. Never bypass malformed-image or allocation-limit failures.
    #[cfg(target_os = "macos")]
    if matches!(&result,Err(error) if error.code == ErrorCode::Unsupported && error.message == ICC_POLICY_UNSUPPORTED)
    {
        let mut decoder = ImageReader::new(Cursor::new(bytes))
            .with_guessed_format()?
            .into_decoder()
            .map_err(decode_error)?;
        let valid = decoder
            .icc_profile()
            .map_err(decode_error)?
            .as_deref()
            .is_some_and(crate::native_preview::valid_icc);
        if !valid {
            return Err(AppError::new(
                ErrorCode::Unsupported,
                "The embedded color profile is invalid or exceeds the preview profile budget.",
            ));
        }
        return crate::native_preview::decode(bytes, edge, PreviewFormat::Auto);
    }
    result
}

// Share header, color and resource checks without requiring a pixel decode
// when the caller only needs dimensions and embedded metadata.
fn checked_decoder<'a, R: std::io::BufRead + std::io::Seek + 'a>(
    mut reader: ImageReader<R>,
) -> Result<impl ImageDecoder + 'a> {
    if reader.format().is_none() {
        return Err(AppError::new(ErrorCode::WorkerFailed, UNKNOWN_FORMAT));
    }
    if !baseline_format(reader.format()) {
        return Err(AppError::new(ErrorCode::Unsupported, UNSUPPORTED_FORMAT));
    }
    let mut limits = Limits::default();
    limits.max_image_width = Some(12000);
    limits.max_image_height = Some(12000);
    limits.max_alloc = Some(128 * 1024 * 1024);
    reader.limits(limits);
    reader.into_decoder().map_err(decode_error)
}

fn decode_reader<R: std::io::BufRead + std::io::Seek>(
    reader: ImageReader<R>,
    edge: u32,
    outer_orientation: Option<image::metadata::Orientation>,
) -> Result<MediaReport> {
    let decode_start = crate::performance::clock();
    if !crate::rendition::supported_edge(edge) {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            "Unknown rendition tier.",
        ));
    }
    let mut decoder = checked_decoder(reader)?;
    #[cfg(target_os = "macos")]
    if decoder.icc_profile().map_err(decode_error)?.is_some() {
        // Keep the validated ImageIO / ColorSync path for tagged images.
        return Err(AppError::new(
            ErrorCode::Unsupported,
            ICC_POLICY_UNSUPPORTED,
        ));
    }
    #[cfg(not(target_os = "macos"))]
    let profile = color::embedded(&mut decoder)?;
    let orientation = match outer_orientation {
        Some(value) => value,
        None => decoder.orientation().map_err(decode_error)?,
    };
    let image = image::DynamicImage::from_decoder(decoder).map_err(decode_error)?;
    crate::performance::since(
        crate::performance::Metric::Decode,
        crate::performance::Endpoint::Worker,
        decode_start,
        0,
    );
    #[cfg(target_os = "macos")]
    let profile = None;
    render(image, edge, orientation, profile)
}

fn render(
    mut image: image::DynamicImage,
    edge: u32,
    orientation: image::metadata::Orientation,
    profile: Option<moxcms::ColorProfile>,
) -> Result<MediaReport> {
    let (width, height) = (image.width(), image.height());
    let resize_start = crate::performance::clock();
    image.apply_orientation(orientation);
    let thumbnail = if image.width() <= edge && image.height() <= edge {
        image
    } else {
        image.thumbnail(edge, edge)
    };
    crate::performance::since(
        crate::performance::Metric::Resize,
        crate::performance::Endpoint::Worker,
        resize_start,
        0,
    );
    let encode_start = crate::performance::clock();
    let mut output = Cursor::new(Vec::new());
    let color_policy = if profile.is_some() {
        "Embedded ICC converted to sRGB"
    } else {
        "Untagged RGB assumed sRGB"
    };
    #[cfg(not(target_os = "macos"))]
    let thumbnail = match profile {
        Some(profile) => color::srgb(thumbnail, &profile)?,
        None => thumbnail.into_rgba8(),
    };
    #[cfg(target_os = "macos")]
    let thumbnail = thumbnail.into_rgba8();
    thumbnail
        .write_to(&mut output, image::ImageFormat::Png)
        .map_err(decode_error)?;
    crate::performance::since(
        crate::performance::Metric::Encode,
        crate::performance::Endpoint::Worker,
        encode_start,
        output.get_ref().len() as u64,
    );
    Ok(MediaReport {
        source_width: width,
        source_height: height,
        thumbnail_width: thumbnail.width(),
        thumbnail_height: thumbnail.height(),
        orientation_applied: orientation != image::metadata::Orientation::NoTransforms,
        color_policy: color_policy.into(),
        png: output.into_inner(),
        display_dimensions: None,
        input_read_bytes: 0,
    })
}

pub fn worker_stdin_arguments(
    edge: &std::ffi::OsStr,
    hint: Option<&std::ffi::OsStr>,
) -> Result<()> {
    let (edge, hint) = worker_options(edge, hint)?;
    worker_stdin(edge, hint)
}

pub fn worker_file_arguments(edge: &std::ffi::OsStr, hint: Option<&std::ffi::OsStr>) -> Result<()> {
    let (edge, hint) = worker_options(edge, hint)?;
    if edge > 512 {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            "Use the versioned rendition protocol for larger tiers.",
        ));
    }
    let report = file_report(edge, hint, None);
    serde_json::to_writer(std::io::stdout().lock(), &report).map_err(|e| {
        AppError::new(ErrorCode::WorkerFailed, "Could not return preview data.").caused_by(e)
    })
}

/// Transfer signalled for a limited-range BT.2020 non-constant luminance poster.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HdrTransfer {
    Pq,
    Hlg,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ChromaLocation {
    Left,
    TopLeft,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct HdrSignal {
    pub transfer: HdrTransfer,
    pub chroma: ChromaLocation,
}

/// Optional isolated desktop adapter. Receives one self-contained sample
/// and the bounded destination dimensions, never a source handle or path.
pub type VideoPosterDecoder = fn(Vec<u8>, u32, u32, Option<HdrSignal>) -> Option<image::RgbaImage>;

pub fn worker_v2_arguments(
    edge: &std::ffi::OsStr,
    hint: Option<&std::ffi::OsStr>,
    file_backed: bool,
    video_decoder: Option<VideoPosterDecoder>,
) -> Result<()> {
    let (edge, hint) = worker_options(edge, hint)?;
    let report = if file_backed {
        file_report(edge, hint, video_decoder)
    } else {
        stdin_report(edge, hint)
    };
    crate::rendition::write_frame(std::io::stdout().lock(), report, edge)
}

fn file_report(
    edge: u32,
    hint: PreviewFormat,
    video_decoder: Option<VideoPosterDecoder>,
) -> Result<MediaReport> {
    if matches!(hint, PreviewFormat::Video) {
        return video::file_poster(edge, video_decoder);
    }
    #[cfg(target_os = "macos")]
    {
        use std::os::fd::FromRawFd;
        // SAFETY: this dedicated worker owns stdin; the native bridge verifies
        // that the inherited original handle is read-only and a regular file.
        let file = unsafe { std::fs::File::from_raw_fd(0) };
        crate::native_preview::decode_file(&file, edge, hint)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (edge, hint);
        Err(AppError::new(
            ErrorCode::Unsupported,
            "File-backed native previews require the macOS adapter.",
        ))
    }
}

fn worker_options(
    edge: &std::ffi::OsStr,
    hint: Option<&std::ffi::OsStr>,
) -> Result<(u32, PreviewFormat)> {
    let edge = edge
        .to_str()
        .and_then(|s| s.parse().ok())
        .ok_or_else(|| AppError::new(ErrorCode::InvalidInput, "Invalid preview size."))?;
    if !crate::rendition::supported_edge(edge) {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            "Unknown rendition tier.",
        ));
    }
    let hint = match hint {
        Some(value) => {
            PreviewFormat::from_code(value.to_str().and_then(|s| s.parse().ok()).ok_or_else(
                || AppError::new(ErrorCode::InvalidInput, "Invalid preview format hint."),
            )?)?
        }
        None => PreviewFormat::Auto,
    };
    Ok((edge, hint))
}

fn stdin_report(edge: u32, hint: PreviewFormat) -> Result<MediaReport> {
    let mut bytes = Vec::new();
    std::io::stdin()
        .lock()
        .take(MAX_INPUT_BYTES + 1)
        .read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MAX_INPUT_BYTES {
        return Err(AppError::new(ErrorCode::Unsupported, INPUT_TOO_LARGE));
    }
    decode_bytes(&bytes, edge, hint)
}
fn worker_stdin(edge: u32, hint: PreviewFormat) -> Result<()> {
    if edge > 512 {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            "Use the versioned rendition protocol for larger tiers.",
        ));
    }
    let report = stdin_report(edge, hint);
    serde_json::to_writer(std::io::stdout().lock(), &report).map_err(|e| {
        AppError::new(ErrorCode::WorkerFailed, "Could not return preview output.").caused_by(e)
    })
}

pub(crate) fn decode_error(error: image::ImageError) -> AppError {
    let (code, message) = if matches!(error, image::ImageError::Limits(_)) {
        (ErrorCode::Unsupported, IMAGE_LIMIT)
    } else {
        (ErrorCode::WorkerFailed, INVALID_IMAGE)
    };
    AppError::new(code, message).caused_by(error)
}

pub struct MediaWorker {
    scheduler: JobScheduler,
    timeout: Duration,
}

impl MediaWorker {
    pub fn new(timeout: Duration) -> Result<Self> {
        Ok(Self {
            scheduler: JobScheduler::new(1)?,
            timeout,
        })
    }

    pub async fn thumbnail(
        &self,
        executable: &Path,
        input: &Path,
        working_directory: &Path,
    ) -> Result<MediaReport> {
        let _permit = self.scheduler.try_start()?;
        let mut child = Command::new(executable)
            .arg("--media-worker")
            .arg(input)
            .current_dir(working_directory)
            .env_clear()
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::null())
            .kill_on_drop(true)
            .spawn()?;
        let mut stdout = child.stdout.take().ok_or_else(|| {
            AppError::new(ErrorCode::WorkerFailed, "Decoder stdout was unavailable.")
        })?;
        let pid = child
            .id()
            .ok_or_else(|| AppError::new(ErrorCode::WorkerFailed, "Missing decoder identity."))?;
        let processing = async {
            let mut bytes = Vec::new();
            (&mut stdout)
                .take(MAX_OUTPUT_BYTES + 1)
                .read_to_end(&mut bytes)
                .await?;
            if bytes.len() as u64 > MAX_OUTPUT_BYTES {
                return Err(AppError::new(
                    ErrorCode::WorkerFailed,
                    "Decoder exceeded its output budget.",
                ));
            }
            let exit = child.wait().await?;
            if !exit.success() {
                return Err(AppError::new(
                    ErrorCode::WorkerFailed,
                    "Decoder exited unsuccessfully; a new worker may retry the next item.",
                ));
            }
            serde_json::from_slice(&bytes).map_err(|error| {
                AppError::new(ErrorCode::WorkerFailed, "Decoder returned invalid data.")
                    .caused_by(error)
            })
        };
        let outcome = tokio::time::timeout(self.timeout, async {
            tokio::select! {
                result=processing=>result,
                error=watch_decoder(pid)=>Err(error),
            }
        })
        .await;
        match outcome {
            Ok(Ok(report)) => Ok(report),
            Ok(Err(error)) => {
                let _ = child.kill().await;
                Err(error)
            }
            Err(_) => {
                let _ = child.kill().await;
                Err(AppError::new(
                    ErrorCode::WorkerTimeout,
                    "Decoder timed out; the original is unchanged.",
                ))
            }
        }
    }
}

/// Sample only the just-spawned decoder child. This is not an OS sandbox or an
/// instantaneous memory quota; the existing time/input/pixel/output limits stay.
pub(crate) async fn watch_decoder(pid: u32) -> AppError {
    #[cfg(target_os = "macos")]
    {
        watch_decoder_limit(pid, 512 * 1024 * 1024).await
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = pid;
        std::future::pending().await
    }
}

#[cfg(target_os = "macos")]
async fn watch_decoder_limit(pid: u32, budget: u64) -> AppError {
    loop {
        let mut info = std::mem::MaybeUninit::<libc::proc_taskinfo>::uninit();
        let size = std::mem::size_of::<libc::proc_taskinfo>() as i32;
        // SAFETY: libproc writes at most the supplied SDK-defined struct size.
        // Read no fields unless its return confirms the complete structure.
        let count = unsafe {
            libc::proc_pidinfo(
                pid as i32,
                libc::PROC_PIDTASKINFO,
                0,
                info.as_mut_ptr().cast(),
                size,
            )
        };
        if count == size {
            // SAFETY: checked full initialization by the kernel above.
            let rss = unsafe { info.assume_init() }.pti_resident_size;
            crate::performance::record(
                crate::performance::Metric::WorkerRss,
                crate::performance::Endpoint::Worker,
                0,
                rss,
            );
            if rss > budget {
                return AppError::new(
                    ErrorCode::WorkerFailed,
                    "The preview decoder exceeded its memory budget; the original is unchanged.",
                );
            }
        } else if std::io::Error::last_os_error().raw_os_error() != Some(libc::ESRCH) {
            return AppError::new(
                ErrorCode::WorkerFailed,
                "The preview resource monitor is unavailable; decoding stopped.",
            );
        }
        // ESRCH means this owned process already exited: let its output/wait
        // future report the outcome rather than inventing a decoder failure.
        tokio::time::sleep(Duration::from_millis(25)).await;
    }
}

pub fn worker_main(path: &Path) -> Result<()> {
    let report = decode_thumbnail(path)?;
    serde_json::to_writer(std::io::stdout().lock(), &report).map_err(|error| {
        AppError::new(ErrorCode::WorkerFailed, "Could not return decoder output.").caused_by(error)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn byte_path_dimension_limits_do_not_enter_the_icc_fallback() {
        let mut bytes = Cursor::new(Vec::new());
        image::RgbaImage::from_pixel(1, 12001, image::Rgba([20, 60, 130, 255]))
            .write_to(&mut bytes, image::ImageFormat::Png)
            .unwrap();
        let error = decode_bytes(bytes.get_ref(), 32, PreviewFormat::Auto).unwrap_err();
        assert_eq!(error.code, ErrorCode::Unsupported);
        assert_eq!(error.message, IMAGE_LIMIT);
    }

    use image::ImageEncoder;

    #[tokio::test]
    #[cfg(target_os = "macos")]
    async fn owned_child_rss_watchdog_detects_growth_and_child_is_reaped() {
        let mut child = Command::new("/usr/bin/perl")
            .args(["-e", "$a=\"x\"x(32*1024*1024);sleep 5"])
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .kill_on_drop(true)
            .spawn()
            .unwrap();
        let result = tokio::time::timeout(
            Duration::from_secs(3),
            watch_decoder_limit(child.id().unwrap(), 16 * 1024 * 1024),
        )
        .await;
        child.kill().await.unwrap();
        child.wait().await.unwrap();
        let error = result.unwrap();
        assert_eq!(error.code, ErrorCode::WorkerFailed);
        assert!(error.message.contains("memory budget"));
    }
    #[test]
    fn worker_hint_protocol_rejects_arbitrary_types_and_unknown_codes_before_reading_input() {
        use std::ffi::OsStr;
        for hint in ["public.tiff", "../../file", "9999"] {
            assert_eq!(
                worker_stdin_arguments(OsStr::new("256"), Some(OsStr::new(hint)))
                    .unwrap_err()
                    .code,
                ErrorCode::InvalidInput
            );
        }
        assert_eq!(
            worker_stdin_arguments(OsStr::new("12000"), None)
                .unwrap_err()
                .code,
            ErrorCode::InvalidInput
        );
    }
    #[test]
    #[cfg(target_os = "macos")]
    fn native_orientation_matches_independent_rust_transform_for_all_eight_exif_values() {
        for orientation in 1..=8 {
            let mut bytes = Vec::new();
            let pixels = image::RgbImage::from_fn(24, 12, |x, y| {
                if x < 12 && y < 6 {
                    image::Rgb([220, 20, 10])
                } else if y < 6 {
                    image::Rgb([10, 180, 30])
                } else {
                    image::Rgb([10, 30, 220])
                }
            });
            let mut encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut bytes, 100);
            encoder
                .set_exif_metadata(vec![
                    73,
                    73,
                    42,
                    0,
                    8,
                    0,
                    0,
                    0,
                    1,
                    0,
                    18,
                    1,
                    3,
                    0,
                    1,
                    0,
                    0,
                    0,
                    orientation,
                    0,
                    0,
                    0,
                    0,
                    0,
                    0,
                    0,
                ])
                .unwrap();
            encoder
                .write_image(pixels.as_raw(), 24, 12, image::ExtendedColorType::Rgb8)
                .unwrap();
            let expected = decode_reader(
                ImageReader::new(Cursor::new(&bytes))
                    .with_guessed_format()
                    .unwrap(),
                256,
                None,
            )
            .unwrap();
            let native = crate::native_preview::decode(&bytes, 256, PreviewFormat::Auto).unwrap();
            assert_eq!(
                (native.thumbnail_width, native.thumbnail_height),
                (expected.thumbnail_width, expected.thumbnail_height),
                "orientation {orientation}"
            );
            let a = image::load_from_memory(&expected.png).unwrap().to_rgb8();
            let b = image::load_from_memory(&native.png).unwrap().to_rgb8();
            for (a, b) in a.pixels().zip(b.pixels()) {
                for (a, b) in a.0.into_iter().zip(b.0) {
                    assert!(
                        a.abs_diff(b) <= 10,
                        "orientation {orientation}: color/coordinate mismatch"
                    );
                }
            }
        }
    }
    #[test]
    fn exif_rotation_is_applied_and_malformed_icc_is_refused() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("oriented.jpg");
        let pixels = image::RgbImage::from_pixel(4, 2, image::Rgb([20, 80, 50]));
        let mut encoded = Vec::new();
        let mut encoder = image::codecs::jpeg::JpegEncoder::new(&mut encoded);
        // Little-endian TIFF with one SHORT Orientation=6 entry (90° clockwise).
        encoder
            .set_exif_metadata(vec![
                73, 73, 42, 0, 8, 0, 0, 0, 1, 0, 18, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0,
            ])
            .unwrap();
        encoder
            .write_image(pixels.as_raw(), 4, 2, image::ExtendedColorType::Rgb8)
            .unwrap();
        std::fs::write(&path, &encoded).unwrap();
        let report = decode_thumbnail(&path).unwrap();
        assert_eq!((report.thumbnail_width, report.thumbnail_height), (2, 4));
        assert!(report.orientation_applied);
        assert_eq!(std::fs::read(&path).unwrap(), encoded);

        let mut encoded = Vec::new();
        let mut encoder = image::codecs::jpeg::JpegEncoder::new(&mut encoded);
        encoder.set_icc_profile(vec![0; 128]).unwrap();
        encoder
            .write_image(pixels.as_raw(), 4, 2, image::ExtendedColorType::Rgb8)
            .unwrap();
        std::fs::write(&path, &encoded).unwrap();
        assert_eq!(
            decode_thumbnail(&path).unwrap_err().code,
            ErrorCode::Unsupported
        );
        assert_eq!(std::fs::read(&path).unwrap(), encoded);
    }
    #[test]
    fn generated_image_is_bounded_and_source_bytes_survive() {
        let temp = tempfile::tempdir().unwrap();
        let name = if cfg!(windows) {
            "-weird%港📷.png"
        } else {
            "-weird\"%\n港📷.png"
        };
        let path = temp.path().join(name);
        image::RgbImage::from_pixel(640, 320, image::Rgb([30, 130, 90]))
            .save(&path)
            .unwrap();
        let before = std::fs::read(&path).unwrap();
        let report = decode_thumbnail(&path).unwrap();
        assert_eq!((report.source_width, report.source_height), (640, 320));
        assert_eq!(
            (report.thumbnail_width, report.thumbnail_height),
            (256, 128)
        );
        assert_eq!(std::fs::read(&path).unwrap(), before);
        std::fs::write(&path, b"malformed").unwrap();
        assert_eq!(
            decode_thumbnail(&path).unwrap_err().code,
            ErrorCode::WorkerFailed
        );
        assert_eq!(std::fs::read(&path).unwrap(), b"malformed");
    }
}
