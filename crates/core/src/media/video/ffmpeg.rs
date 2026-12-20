//! Opt-in fixture worker. Experimental observations never authorize playback.
use super::*;
use std::ffi::c_void;

mod ebml;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(i32)]
pub(super) enum Container {
    Matroska = 1,
    WebM = 2,
    Transport = 3,
    M2ts = 4,
    Program = 5,
    Asf = 6,
    Flv = 7,
    Avi = 8,
}

pub(super) fn identify(source: &mut Source<File>) -> Result<Option<Container>> {
    let head = source.bytes(0, 12)?;
    if head.starts_with(b"\x1a\x45\xdf\xa3") {
        return ebml::identify(source, &head).map(Some);
    }
    if head.starts_with(b"FLV\x01") && head[4] & !5 == 0 && head[5..9] == [0, 0, 0, 9] {
        return Ok(Some(Container::Flv));
    }
    if head.starts_with(b"\0\0\x01\xba") {
        return Ok(Some(Container::Program));
    }
    if head.starts_with(b"\x30\x26\xb2\x75")
        && source.bytes(4, 12)? == b"\x8e\x66\xcf\x11\xa6\xd9\x00\xaa\x00\x62\xce\x6c"
    {
        return Ok(Some(Container::Asf));
    }
    for (start, stride, container) in [(0, 188, Container::Transport), (4, 192, Container::M2ts)] {
        if head[start] == 0x47 && source.size > (start + 2 * stride) as u64 {
            let packets = source.bytes((start + stride) as u64, (stride + 1) as u64)?;
            if packets[0] == 0x47 && packets[stride] == 0x47 {
                return Ok(Some(container));
            }
        }
    }
    Ok(None)
}

pub(super) enum Target<'a> {
    Selected(&'a Track),
    Container(Container),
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
    transfer: i32,
    audio: i32,
    primaries: i32,
    space: i32,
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
    fn stillharbour_playback(
        source: *mut c_void,
        read: unsafe extern "C" fn(*mut c_void, i64, *mut u8, i32) -> i32,
        size: i64,
        container: i32,
        mp4: *mut u8,
        capacity: i32,
    ) -> i32;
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
        Target::Selected(track) => (
            if track.container == "AVI" {
                Container::Avi as i32
            } else {
                0
            },
            Some(Expected::from_track(track, edge.is_some())?),
        ),
        Target::Container(kind) => (kind as i32, None),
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
            "This HDR profile cannot be mapped to a reliable preview.",
        )),
        _ => Err(invalid()),
    }
}

fn stream_tags(tags: &mut Value, info: &Info) {
    let audio = match info.audio {
        1 => Some("AAC"),
        2 => Some("Opus"),
        3 => Some("Vorbis"),
        4 => Some("MP3"),
        5 => Some("AC-3"),
        6 => Some("E-AC-3"),
        7 => Some("FLAC"),
        _ => None,
    };
    if let Some(codec) = audio {
        tags["AudioCodec"] = codec.into();
    }
    // Only expose known labels. Missing container tags stay unknown until
    // decode and must never be inferred from a bit depth or filename.
    for (key, name) in [
        (
            "ColorPrimaries",
            match info.primaries {
                1 => Some("BT.709"),
                9 => Some("BT.2020"),
                _ => None,
            },
        ),
        (
            "MatrixCoefficients",
            match info.space {
                1 => Some("BT.709"),
                9 => Some("BT.2020 NCL"),
                _ => None,
            },
        ),
        (
            "TransferCharacteristics",
            match info.transfer {
                1 => Some("BT.709"),
                16 => Some("PQ"),
                18 => Some("HLG"),
                _ => None,
            },
        ),
    ] {
        if let Some(name) = name {
            tags[key] = name.into();
        }
    }
}

pub(super) fn enrich_track(
    source: &mut Source<File>,
    track: &Track,
    tags: &mut Value,
) -> Result<()> {
    let (info, _) = probe(source, None, Target::Selected(track))?;
    if info.codec != 0 {
        tags["StillharbourMetadataPolicy"] = "ffmpeg-video-fixture-v2".into();
        tags["VideoCodec"] = codec_name(info.codec)?.into();
        stream_tags(tags, &info);
    }
    Ok(())
}

fn codec_name(codec: i32) -> Result<&'static str> {
    Ok(match codec {
        1 => "H.264",
        2 => "HEVC",
        3 => "VP9",
        4 => "VP8",
        5 => "AV1",
        6 => "MPEG-2",
        7 => "WMV2",
        8 => "MPEG-4 Part 2",
        9 => "ProRes",
        10 => "MPEG-1",
        11 => "WMV3",
        12 => "VC-1",
        13 => "FLV1",
        _ => return Err(invalid()),
    })
}

pub(super) fn metadata(source: &mut Source<File>, container: Option<Container>) -> Result<Value> {
    let family = match container {
        Some(Container::Matroska) => "MKV",
        Some(Container::WebM) => "WebM",
        Some(Container::Transport) => "MPEG-TS",
        Some(Container::M2ts) => "M2TS",
        Some(Container::Program) => "MPEG-PS",
        Some(Container::Asf) => "ASF",
        Some(Container::Flv) => "FLV",
        Some(Container::Avi) => "AVI",
        None => "ISO BMFF/QuickTime",
    };
    let policy = if container.is_some() {
        "ffmpeg-video-fixture-v2"
    } else {
        "ffmpeg-fixture-v1"
    };
    let target = container.map_or(Target::StandaloneIso, Target::Container);
    let (info, _) = probe(source, None, target)?;
    let codec = codec_name(info.codec)?;
    let mut tags = json!({
        "StillharbourMetadataPolicy":policy,
        "FileType":family,"VideoCodec":codec,"ImageWidth":info.width,"ImageHeight":info.height
    });
    stream_tags(&mut tags, &info);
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
    result.color_policy = match (info.bit_depth, info.transfer) {
        (8, _) => "FFmpeg fixture, 8-bit YUV 4:2:0 SDR approximation",
        (10, 16) => "BT.2020 PQ, Hable tone mapping to sRGB",
        (10, 18) => "BT.2020 HLG, Hable tone mapping to sRGB",
        (10, _) => "FFmpeg fixture, 10-bit BT.709 YUV 4:2:0 SDR to 8-bit RGBA",
        _ => return Err(invalid()),
    }
    .into();
    Ok(result)
}

fn fixture_metadata() -> Result<Value> {
    #[cfg(windows)]
    let _budget = memory_budget()?;
    let mut source = Source::new(inherited()?)?;
    let container = identify(&mut source)?;
    metadata(&mut source, container)
}

fn fixture_poster() -> Result<MediaReport> {
    #[cfg(windows)]
    let _budget = memory_budget()?;
    let mut source = Source::new(inherited()?)?;
    let target = identify(&mut source)?.map_or(Target::StandaloneIso, Target::Container);
    poster(source, 256, target)
}

pub fn run_probe(want_poster: bool) -> Result<()> {
    if want_poster {
        crate::rendition::write_frame(std::io::stdout().lock(), fixture_poster(), 256)
    } else {
        super::super::metadata::write_result(fixture_metadata())
    }
}

pub(crate) const COPY_LIMIT: usize = 16 * 1024 * 1024;

pub fn playback_worker() -> Result<()> {
    use std::io::Write;
    #[cfg(windows)]
    let _budget = memory_budget()?;
    let mut source = Source::new(inherited()?)?;
    if source.size > MAX_INPUT_BYTES {
        return Err(limit());
    }
    let container = match identify(&mut source)? {
        Some(kind) => kind as i32,
        None => match source.track(false)?.container {
            "AVI" => Container::Avi as i32,
            "MP4" | "MOV" | "3GP" | "3G2" | "M4V" => 0,
            _ => return Err(invalid()),
        },
    };
    let mut bytes = vec![0u8; COPY_LIMIT];
    let mut input = Input {
        source: &mut source,
        failure: None,
    };
    let size = input.source.size as i64;
    // SAFETY: synchronous, exclusive borrow. All output seeks and writes
    // stay in the supplied capacity. No bytes are published on failure.
    let length = unsafe {
        stillharbour_playback(
            std::ptr::from_mut(&mut input).cast(),
            read_at,
            size,
            container,
            bytes.as_mut_ptr(),
            COPY_LIMIT as i32,
        )
    };
    if let Some(err) = input.failure {
        return Err(err);
    }
    if length == -3 {
        return Err(limit());
    }
    if !(1..=COPY_LIMIT as i32).contains(&length) {
        return Err(codec());
    }
    bytes.truncate(length as usize);
    let rendered = Source::new(Cursor::new(&bytes))?.track(false)?;
    if rendered.container != "MP4"
        || rendered.codec != "H.264"
        || rendered.frame.is_none()
        || rendered.duration.is_none_or(|d| !(d > 0.0 && d <= 120.0))
    {
        return Err(invalid());
    }
    std::io::stdout().lock().write_all(&bytes)?;
    Ok(())
}
