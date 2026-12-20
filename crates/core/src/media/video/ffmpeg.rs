//! Opt-in fixture worker, isolated from catalog and playback admission.
use super::*;
use std::ffi::c_void;

#[derive(Default)]
#[repr(C)]
struct Info {
    width: i32,
    height: i32,
    codec: i32,
    thumb_width: i32,
    thumb_height: i32,
    duration: f64,
    fps: f64,
}

unsafe extern "C" {
    fn stillharbour_probe(
        source: *mut c_void,
        read: unsafe extern "C" fn(*mut c_void, i64, *mut u8, i32) -> i32,
        size: i64,
        ebml: i32,
        info: *mut Info,
        rgba: *mut u8,
    ) -> i32;
}

struct Input {
    source: Source<File>,
    failure: Option<AppError>,
}

unsafe extern "C" fn read_at(ctx: *mut c_void, offset: i64, out: *mut u8, count: i32) -> i32 {
    // SAFETY: stillharbour_probe borrows Input exclusively and calls us
    // synchronously with the writable AVIO buffer for exactly count bytes.
    let input = unsafe { &mut *ctx.cast::<Input>() };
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

fn probe(poster: bool) -> Result<(Info, Vec<u8>, u64, &'static str)> {
    #[cfg(windows)]
    let _budget = memory_budget()?;
    let mut source = Source::new(inherited()?)?;
    let head = source.bytes(0, 12)?;
    let ebml = head.starts_with(&[0x1a, 0x45, 0xdf, 0xa3]);
    let container = if ebml {
        "Matroska/WebM"
    } else if &head[4..8] == b"ftyp" {
        "ISO BMFF/QuickTime"
    } else {
        return Err(invalid());
    };
    let size = i64::try_from(source.size).map_err(|_| limit())?;
    let mut input = Input {
        source,
        failure: None,
    };
    let mut info = Info::default();
    let mut rgba = if poster {
        vec![0; 256 * 256 * 4 + 64]
    } else {
        Vec::new()
    };
    // SAFETY: all pointers live until the synchronous call returns. The C
    // bridge writes at most 256 rows at stride 1024, plus SIMD padding.
    let success = unsafe {
        stillharbour_probe(
            std::ptr::from_mut(&mut input).cast(),
            read_at,
            size,
            i32::from(ebml),
            &mut info,
            if poster {
                rgba.as_mut_ptr()
            } else {
                std::ptr::null_mut()
            },
        )
    };
    if let Some(error) = input.failure {
        return Err(error);
    }
    if success != 1 {
        return Err(invalid());
    }
    Ok((info, rgba, input.source.read, container))
}

fn metadata() -> Result<Value> {
    let (info, _, _, family) = probe(false)?;
    let codec = match info.codec {
        1 => "H.264",
        2 => "HEVC",
        3 => "VP9",
        _ => return Err(invalid()),
    };
    let mut tags = json!({
        "StillharbourMetadataPolicy":"ffmpeg-fixture-v1",
        "FileType":family,"VideoCodec":codec,"ImageWidth":info.width,"ImageHeight":info.height
    });
    if info.duration.is_finite() && info.duration > 0.0 {
        tags["Duration"] = info.duration.into();
    }
    if info.fps > 0.0 && info.fps <= 1000.0 {
        tags["VideoFrameRate"] = info.fps.into();
    }
    Ok(json!([tags]))
}

fn poster() -> Result<MediaReport> {
    let (info, data, read, _) = probe(true)?;
    if !(1..=256).contains(&info.thumb_width) || !(1..=256).contains(&info.thumb_height) {
        return Err(limit());
    }
    let image =
        image::RgbaImage::from_fn(info.thumb_width as u32, info.thumb_height as u32, |x, y| {
            let start = (y * 256 + x) as usize * 4;
            image::Rgba(data[start..start + 4].try_into().unwrap())
        });
    let mut result = render(image.into(), 256, Orientation::NoTransforms, None)?;
    result.source_width = info.width as u32;
    result.source_height = info.height as u32;
    result.input_read_bytes = read;
    result.color_policy = "FFmpeg fixture, 8-bit YUV 4:2:0 SDR approximation".into();
    Ok(result)
}

pub fn run_probe(want_poster: bool) -> Result<()> {
    if want_poster {
        crate::rendition::write_frame(std::io::stdout().lock(), poster(), 256)
    } else {
        super::super::metadata::write_result(metadata())
    }
}
