//! Opt-in fixture worker. Experimental observations never authorize playback.
use super::*;
use std::ffi::c_void;

pub(super) mod ebml;

pub(super) const HEVC_POLICY: &str = "ffmpeg-hevc-fixture-v1";

pub(super) enum Target<'a> {
    Hevc(&'a Track),
    Ebml(ebml::Container),
    StandaloneIso,
}

#[derive(Default)]
#[repr(C)]
struct Info {
    width: i32,
    height: i32,
    codec: i32,
    thumb_width: i32,
    thumb_height: i32,
    orientation: i32,
    bit_depth: i32,
    duration: f64,
    fps: f64,
}

#[repr(C)]
struct Expected {
    track_id: i32,
    width: i32,
    height: i32,
    orientation: i32,
    offset: i64,
    length: i64,
}

impl Expected {
    fn from_track(track: &Track, poster: bool) -> Result<Self> {
        let (offset, length) = if poster {
            let sample = track.frame.as_ref().ok_or_else(codec)?;
            let length = sample.end - sample.start;
            if length > 16 * 1024 * 1024 {
                return Err(limit());
            }
            (
                i64::try_from(sample.start).map_err(|_| limit())?,
                length as i64,
            )
        } else {
            (0, 0)
        };
        Ok(Self {
            track_id: i32::try_from(track.probe_track_id.ok_or_else(invalid)?)
                .map_err(|_| invalid())?,
            width: i32::try_from(track.width).map_err(|_| limit())?,
            height: i32::try_from(track.height).map_err(|_| limit())?,
            orientation: track.orientation.into(),
            offset,
            length,
        })
    }
}

unsafe extern "C" {
    fn stillharbour_probe(
        source: *mut c_void,
        read: unsafe extern "C" fn(*mut c_void, i64, *mut u8, i32) -> i32,
        size: i64,
        container: i32,
        expected: *const Expected,
        info: *mut Info,
        edge: i32,
        rgba: *mut u8,
    ) -> i32;
}

struct Input<'a> {
    source: &'a mut Source<File>,
    failure: Option<AppError>,
}

unsafe extern "C" fn read_at(ctx: *mut c_void, offset: i64, out: *mut u8, count: i32) -> i32 {
    // SAFETY: stillharbour_probe borrows Input exclusively and calls us
    // synchronously with the writable AVIO buffer for exactly count bytes.
    let input = unsafe { &mut *ctx.cast::<Input<'_>>() };
    if input.failure.is_some() || offset < 0 || count <= 0 || out.is_null() {
        return 0;
    }
    match input.source.bytes(offset as u64, count as u64) {
        Ok(bytes) => {
            // SAFETY: The newly allocated Vec cannot alias the AVIO buffer.
            unsafe { std::ptr::copy_nonoverlapping(bytes.as_ptr(), out, bytes.len()) };
            1
        }
        Err(error) => {
            input.failure = Some(error);
            0
        }
    }
}

fn probe(
    source: &mut Source<File>,
    edge: Option<u32>,
    target: Target<'_>,
) -> Result<(Info, Vec<u8>)> {
    let (container, expected) = match target {
        Target::Hevc(track) => (0, Some(Expected::from_track(track, edge.is_some())?)),
        Target::Ebml(kind) => (kind as i32, None),
        Target::StandaloneIso if source.bytes(4, 4)? == b"ftyp" => (0, None),
        Target::StandaloneIso => return Err(invalid()),
    };
    let size = i64::try_from(source.size).map_err(|_| limit())?;
    let mut input = Input {
        source,
        failure: None,
    };
    let mut info = Info::default();
    let mut rgba = match edge {
        Some(edge) if crate::rendition::supported_edge(edge) && edge <= 2048 => {
            vec![0; (edge * edge * 4) as usize + 64]
        }
        Some(_) => return Err(limit()),
        None => Vec::new(),
    };
    // SAFETY: all pointers live until the synchronous call returns. The C
    // bridge writes at most edge rows at stride edge * 4, plus SIMD padding.
    let success = unsafe {
        stillharbour_probe(
            std::ptr::from_mut(&mut input).cast(),
            read_at,
            size,
            container,
            expected
                .as_ref()
                .map_or(std::ptr::null(), std::ptr::from_ref),
            &mut info,
            edge.unwrap_or_default() as i32,
            if edge.is_some() {
                rgba.as_mut_ptr()
            } else {
                std::ptr::null_mut()
            },
        )
    };
    if let Some(error) = input.failure {
        return Err(error);
    }
    match success {
        1 => Ok((info, rgba)),
        -1 => Err(codec()),
        -2 => Err(AppError::new(
            ErrorCode::Unsupported,
            "HDR video previews require tone mapping, which is unavailable in this build.",
        )),
        _ => Err(invalid()),
    }
}

pub(super) fn is_hevc(source: &mut Source<File>, track: &Track) -> Result<bool> {
    let (info, _) = probe(source, None, Target::Hevc(track))?;
    Ok(info.codec == 2)
}

pub(super) fn metadata(
    source: &mut Source<File>,
    container: Option<ebml::Container>,
) -> Result<Value> {
    let (family, policy) = match container {
        Some(ebml::Container::Matroska) => ("MKV", "ffmpeg-ebml-fixture-v1"),
        Some(ebml::Container::WebM) => ("WebM", "ffmpeg-ebml-fixture-v1"),
        None => ("ISO BMFF/QuickTime", "ffmpeg-fixture-v1"),
    };
    let target = container.map_or(Target::StandaloneIso, Target::Ebml);
    let (info, _) = probe(source, None, target)?;
    let codec = match info.codec {
        1 => "H.264",
        2 => "HEVC",
        3 => "VP9",
        4 => "VP8",
        5 => "AV1",
        _ => return Err(invalid()),
    };
    let mut tags = json!({
        "StillharbourMetadataPolicy":policy,
        "FileType":family,"VideoCodec":codec,"ImageWidth":info.width,"ImageHeight":info.height
    });
    if info.orientation != 0 {
        tags["Orientation"] = info.orientation.into();
    }
    if info.duration.is_finite() && info.duration > 0.0 {
        tags["Duration"] = info.duration.into();
    }
    if info.fps > 0.0 && info.fps <= 1000.0 {
        tags["VideoFrameRate"] = info.fps.into();
    }
    Ok(json!([tags]))
}

pub(super) fn poster(
    mut source: Source<File>,
    edge: u32,
    target: Target<'_>,
) -> Result<MediaReport> {
    let (info, data) = probe(&mut source, Some(edge), target)?;
    if !(1..=edge as i32).contains(&info.thumb_width)
        || !(1..=edge as i32).contains(&info.thumb_height)
    {
        return Err(limit());
    }
    let image =
        image::RgbaImage::from_fn(info.thumb_width as u32, info.thumb_height as u32, |x, y| {
            let start = (y * edge + x) as usize * 4;
            image::Rgba(data[start..start + 4].try_into().unwrap())
        });
    let orientation = Orientation::from_exif(info.orientation as u8).ok_or_else(invalid)?;
    let mut result = render(image.into(), edge, orientation, None)?;
    result.source_width = info.width as u32;
    result.source_height = info.height as u32;
    result.input_read_bytes = source.read;
    result.color_policy = match info.bit_depth {
        8 => "FFmpeg fixture, 8-bit YUV 4:2:0 SDR approximation",
        10 => "FFmpeg fixture, 10-bit BT.709 YUV 4:2:0 SDR to 8-bit RGBA",
        _ => return Err(invalid()),
    }
    .into();
    Ok(result)
}

fn fixture_metadata() -> Result<Value> {
    #[cfg(windows)]
    let _budget = memory_budget()?;
    let mut source = Source::new(inherited()?)?;
    let container = ebml::identify(&mut source)?;
    metadata(&mut source, container)
}

fn fixture_poster() -> Result<MediaReport> {
    #[cfg(windows)]
    let _budget = memory_budget()?;
    let mut source = Source::new(inherited()?)?;
    let target = ebml::identify(&mut source)?.map_or(Target::StandaloneIso, Target::Ebml);
    poster(source, 256, target)
}

pub fn run_probe(want_poster: bool) -> Result<()> {
    if want_poster {
        crate::rendition::write_frame(std::io::stdout().lock(), fixture_poster(), 256)
    } else {
        super::super::metadata::write_result(fixture_metadata())
    }
}
