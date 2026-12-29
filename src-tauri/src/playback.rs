use stillharbour_core::library::{Library, VideoChunk};
use tauri::http::{Method, Request, Response, header};

#[cfg(windows)]
mod embedded;
#[cfg(windows)]
pub(crate) use embedded::{Player, available, decoder};

#[cfg(not(windows))]
pub(crate) fn available() -> bool {
    false
}

#[cfg(not(windows))]
#[derive(Default)]
pub(crate) struct Player;

#[cfg(not(windows))]
impl Player {
    pub(crate) fn stop(&self) {}
    pub(crate) fn exchange(
        &self,
        _: &Library,
        _: String,
        _: stillharbour_core::library::model::AviAction,
    ) -> stillharbour_core::domain::Result<Vec<u8>> {
        use stillharbour_core::domain::{AppError, ErrorCode};
        Err(AppError::new(
            ErrorCode::Unsupported,
            "This AVI decoder is unavailable on this platform.",
        ))
    }
}

// Discovery and explicit Open with > VLC use the same installation.
// Never search PATH or accept a renderer-selected executable.
fn vlc_path() -> Option<std::path::PathBuf> {
    #[cfg(windows)]
    let path = embedded::installation()?.join("vlc.exe");
    #[cfg(target_os = "macos")]
    let path = std::path::PathBuf::from("/Applications/VLC.app/Contents/MacOS/VLC");
    #[cfg(any(windows, target_os = "macos"))]
    return path.is_file().then_some(path);
    #[cfg(not(any(windows, target_os = "macos")))]
    None
}

pub(crate) fn check_support()
-> stillharbour_core::domain::Result<stillharbour_core::contract::VideoSupport> {
    use stillharbour_core::contract::VideoSupport;
    #[cfg(windows)]
    {
        use stillharbour_core::domain::{AppError, ErrorCode};
        static CHECK: std::sync::Mutex<()> = std::sync::Mutex::new(());
        let _guard = CHECK.try_lock().map_err(|_| {
            AppError::new(ErrorCode::Busy, "Video support is already being checked.")
        })?;
        Ok(VideoSupport::Windows {
            vlc: vlc_path().is_some(),
            decoder: embedded::check_decoder(),
        })
    }
    #[cfg(target_os = "macos")]
    {
        Ok(VideoSupport::Macos {
            vlc: vlc_path().is_some(),
        })
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        Ok(VideoSupport::Other)
    }
}

pub fn play_in_vlc(file: std::fs::File, mime: &str) -> stillharbour_core::domain::Result<()> {
    use std::{
        process::{Child, Command, Stdio},
        sync::Mutex,
    };
    use stillharbour_core::domain::{AppError, ErrorCode};
    static PLAYER: Mutex<Option<Child>> = Mutex::new(None);
    let path = vlc_path().ok_or_else(|| {
        AppError::new(
            ErrorCode::Unsupported,
            "VLC wasn’t found. Install VLC in Program Files on Windows or Applications on macOS.",
        )
    })?;
    let source = match mime {
        "video/x-msvideo" => "fd/avi://0",
        "video/mp4" | "video/quicktime" | "video/3gpp" | "video/3gpp2" => "fd/mp4://0",
        _ => {
            return Err(AppError::new(
                ErrorCode::Unsupported,
                "This container can’t be sent to VLC.",
            ));
        }
    };
    let failed = || {
        AppError::new(
            ErrorCode::WorkerFailed,
            "Could not start VLC. Check your VLC installation.",
        )
    };
    let mut player = PLAYER.lock().map_err(|_| failed())?;
    if let Some(child) = player.as_mut()
        && child.try_wait().map_err(|_| failed())?.is_none()
    {
        return Err(AppError::new(
            ErrorCode::Busy,
            "Close the current VLC window before opening another video in VLC.",
        ));
    }
    let mut command = Command::new(&path);
    command
        .current_dir(path.parent().ok_or_else(failed)?)
        .args([
            "--ignore-config",
            "--no-one-instance",
            "--no-media-library",
            "--no-metadata-network-access",
            "--no-sub-autodetect-file",
            "--play-and-exit",
        ]);
    #[cfg(windows)]
    command.args([
        "--no-qt-recentplay",
        "--no-qt-privacy-ask",
        "--no-qt-updates-notif",
    ]);
    let child = command
        .arg(source)
        .env_remove("VLC_PLUGIN_PATH")
        .env_remove("VLC_DATA_PATH")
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
