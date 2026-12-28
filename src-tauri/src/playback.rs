use std::{
    fs::File,
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::Mutex,
};
use stillharbour_core::domain::{AppError, ErrorCode, Result};
use stillharbour_core::library::{Library, VideoChunk};
use tauri::http::{Method, Request, Response, header};

// Never search PATH, the current directory, or file associations. VLC gets
// only a seekable read-only stdin handle and a fixed AVI demuxer.
#[cfg(windows)]
pub fn vlc_path() -> Option<PathBuf> {
    use windows::Win32::UI::Shell::{FOLDERID_ProgramFiles, KF_FLAG_DEFAULT, SHGetKnownFolderPath};
    // SAFETY: the shell allocates a terminated path. Copy it before releasing
    // its allocation with the matching COM task allocator.
    let directory = unsafe {
        let raw = SHGetKnownFolderPath(&FOLDERID_ProgramFiles, KF_FLAG_DEFAULT, None).ok()?;
        let path = raw.to_hstring().to_os_string();
        windows_sys::Win32::System::Com::CoTaskMemFree(raw.0.cast());
        PathBuf::from(path)
    };
    let path = directory.join(r"VideoLAN\VLC\vlc.exe");
    path.is_file().then_some(path)
}

#[cfg(not(windows))]
pub fn vlc_path() -> Option<PathBuf> {
    None
}

pub fn play_in_vlc(file: File) -> Result<()> {
    static PLAYER: Mutex<Option<Child>> = Mutex::new(None);
    let failed = || {
        AppError::new(
            ErrorCode::WorkerFailed,
            "Could not start VLC. Check your VLC installation.",
        )
    };
    let path = vlc_path().ok_or_else(failed)?;
    let mut player = PLAYER.lock().map_err(|_| failed())?;
    if let Some(child) = player.as_mut()
        && child.try_wait().map_err(|_| failed())?.is_none()
    {
        return Err(AppError::new(
            ErrorCode::Busy,
            "Close the current VLC window before playing another video.",
        ));
    }
    let child = Command::new(&path)
        .current_dir(path.parent().ok_or_else(failed)?)
        .args([
            "--ignore-config",
            "--no-one-instance",
            "--no-media-library",
            "--no-metadata-network-access",
            "--no-sub-autodetect-file",
            "--no-qt-recentplay",
            "--no-qt-privacy-ask",
            "--no-qt-updates-notif",
            "--play-and-exit",
            "fd/avi://0",
        ])
        .env_remove("VLC_PLUGIN_PATH")
        .stdin(Stdio::from(file))
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| failed())?;
    *player = Some(child);
    Ok(())
}

fn read(library: &Library, request: &Request<Vec<u8>>) -> Option<VideoChunk> {
    if !matches!(*request.method(), Method::GET | Method::HEAD)
        || request.uri().query().is_some()
        || !request.body().is_empty()
    {
        return None;
    }
    let mut parts = request.uri().path().strip_prefix('/')?.split('/');
    let (id, revision, policy) = (parts.next()?, parts.next()?, parts.next()?);
    if parts.next().is_some() {
        return None;
    }
    let mut ranges = request.headers().get_all(header::RANGE).iter();
    let range = match (ranges.next(), ranges.next()) {
        (None, _) => None,
        (Some(value), None) => Some(value.to_str().unwrap_or("")),
        _ => Some(""),
    };
    library
        .video_chunk(
            id,
            revision,
            policy,
            range,
            request.method() == Method::HEAD,
        )
        .ok()
}

pub fn respond(library: &Library, request: &Request<Vec<u8>>, allowed: bool) -> Response<Vec<u8>> {
    let chunk = if allowed {
        read(library, request)
    } else {
        None
    };
    let partial = request.method() == Method::GET && request.headers().contains_key(header::RANGE);
    response(chunk, partial)
}

fn response(chunk: Option<VideoChunk>, partial: bool) -> Response<Vec<u8>> {
    let builder = Response::builder()
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .header(header::CACHE_CONTROL, "no-store")
        .header(
            header::CONTENT_SECURITY_POLICY,
            "default-src 'none'; sandbox",
        );
    let Some(VideoChunk {
        mime,
        total,
        span,
        bytes,
    }) = chunk
    else {
        return builder.status(404).body(Vec::new()).unwrap();
    };
    let builder = builder.header(header::ACCEPT_RANGES, "bytes");
    let Some(span) = span else {
        return builder
            .status(416)
            .header(header::CONTENT_RANGE, format!("bytes */{total}"))
            .body(Vec::new())
            .unwrap();
    };
    let builder = builder
        .header(header::CONTENT_TYPE, mime)
        .header(header::CONTENT_LENGTH, span.end - span.start);
    let builder = if partial || span.end < total {
        builder.status(206).header(
            header::CONTENT_RANGE,
            format!("bytes {}-{}/{total}", span.start, span.end - 1),
        )
    } else {
        builder.status(200)
    };
    builder.body(bytes).unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn media_responses_use_inclusive_ranges_and_hide_failures() {
        let chunk = |span, bytes| {
            Some(VideoChunk {
                mime: "video/mp4",
                total: 100,
                span,
                bytes,
            })
        };
        let probe = response(chunk(Some(0..2), vec![1, 2]), true);
        assert_eq!(probe.status(), 206);
        assert_eq!(probe.headers()[header::CONTENT_RANGE], "bytes 0-1/100");
        assert_eq!(probe.headers()[header::CONTENT_LENGTH], "2");
        assert_eq!(probe.headers()[header::CACHE_CONTROL], "no-store");
        let head = response(chunk(Some(0..100), vec![]), false);
        assert_eq!(head.status(), 200);
        assert_eq!(head.headers()[header::CONTENT_LENGTH], "100");
        assert!(head.body().is_empty());
        let invalid = response(chunk(None, vec![]), true);
        assert_eq!(invalid.status(), 416);
        assert_eq!(invalid.headers()[header::CONTENT_RANGE], "bytes */100");
        let denied = response(None, false);
        assert_eq!(denied.status(), 404);
        assert!(denied.body().is_empty());
    }
}
