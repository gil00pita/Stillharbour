//! One read-only, on-demand decoder process. No media path, URL or command
//! line is accepted from the webview. Each reply contains at most one frame.
use std::{
    fs::File,
    io::{self, Read, Write},
    os::windows::process::CommandExt,
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::{
        Mutex,
        mpsc::{self, Receiver},
    },
    time::{Duration, Instant},
};
use stillharbour_core::{
    contract::VideoDecoder,
    domain::{AppError, ErrorCode, Result},
    library::{Library, model::AviAction},
};

pub(super) fn installation() -> Option<PathBuf> {
    use windows::Win32::UI::Shell::{FOLDERID_ProgramFiles, KF_FLAG_DEFAULT, SHGetKnownFolderPath};
    // SAFETY: the shell allocates a terminated path. Copy it before releasing
    // its allocation with the matching COM task allocator.
    let directory = unsafe {
        let raw = SHGetKnownFolderPath(&FOLDERID_ProgramFiles, KF_FLAG_DEFAULT, None).ok()?;
        let path = raw.to_hstring().to_os_string();
        windows_sys::Win32::System::Com::CoTaskMemFree(raw.0.cast());
        PathBuf::from(path)
    };
    Some(directory.join(r"VideoLAN\VLC"))
}

pub(crate) fn decoder() -> Option<PathBuf> {
    decoder_at(&installation()?)
}

fn decoder_at(root: &std::path::Path) -> Option<PathBuf> {
    let dll = root.join("libvlc.dll");
    (dll.is_file() && root.join("libvlccore.dll").is_file() && root.join("plugins").is_dir())
        .then_some(dll)
}

// Only the short-lived worker loads VLC or any plug-in. There are no media
// handles, renderer arguments, or inherited plug-in search paths in this check.
pub(super) fn check_decoder() -> VideoDecoder {
    let Some(root) = installation() else {
        return VideoDecoder::Unknown;
    };
    inspect(&root, probe)
}

fn inspect(
    root: &std::path::Path,
    verify: impl FnOnce(&std::path::Path) -> io::Result<VideoDecoder>,
) -> VideoDecoder {
    match root.try_exists() {
        Ok(false) => return VideoDecoder::Missing,
        Err(_) => return VideoDecoder::Unknown,
        Ok(true) => {}
    }
    if decoder_at(root).is_none() {
        return VideoDecoder::Incompatible;
    }
    verify(root).unwrap_or(VideoDecoder::Unknown)
}

fn probe(root: &std::path::Path) -> io::Result<VideoDecoder> {
    let mut child = Command::new(std::env::current_exe()?)
        .current_dir(root)
        .arg("--check-video-decoder-v1")
        .creation_flags(0x08000000)
        .env_clear()
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()?;
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(5) {
        match child.try_wait() {
            Ok(Some(status)) => {
                return Ok(match status.code() {
                    Some(0) => VideoDecoder::Ready,
                    Some(1) => VideoDecoder::Incompatible,
                    _ => VideoDecoder::Unknown,
                });
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(25)),
            Err(_) => break,
        }
    }
    let _ = child.kill();
    let _ = child.wait();
    Ok(VideoDecoder::Unknown)
}

pub(crate) fn available() -> bool {
    decoder().is_some()
}

fn failed() -> AppError {
    AppError::new(
        ErrorCode::WorkerFailed,
        "Stillharbour couldn’t decode this AVI. Check that the 64-bit VLC 3 decoder is installed and try again.",
    )
}

#[derive(Default)]
pub(crate) struct Player(Mutex<Option<Session>>);

struct Session {
    id: String,
    asset: String,
    revision: String,
    checked: Instant,
    child: Child,
    commands: io::PipeWriter,
    replies: Receiver<Vec<u8>>,
}

impl Drop for Session {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl Player {
    pub(crate) fn stop(&self) {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).take();
    }

    pub(crate) fn exchange(
        &self,
        library: &Library,
        id: String,
        action: AviAction,
    ) -> Result<Vec<u8>> {
        if uuid::Uuid::try_parse(&id).is_err() {
            return Err(failed());
        }
        let mut active = self.0.lock().map_err(|_| failed())?;
        if let AviAction::Start { asset_id, revision } = action {
            let file = library.avi_handle(&asset_id, &revision)?;
            active.take();
            *active = Some(Session::start(id, asset_id, revision, file).map_err(|_| failed())?);
            return Ok(Vec::new());
        }
        let Some(session) = active.as_mut().filter(|s| s.id == id) else {
            return if matches!(action, AviAction::Stop) {
                Ok(Vec::new())
            } else {
                Err(failed())
            };
        };
        if matches!(action, AviAction::Stop) {
            active.take();
            return Ok(Vec::new());
        }
        // Re-authorize while playing, including paused clips. A replaced or
        // missing file ends the session instead of advancing the old handle.
        if session.checked.elapsed() >= Duration::from_secs(1) {
            if let Err(error) = library.avi_handle(&session.asset, &session.revision) {
                active.take();
                return Err(error);
            }
            session.checked = Instant::now();
        }
        let result = session.request(action);
        if result.is_err() || result.as_ref().is_ok_and(|packet| packet[0] == 6) {
            active.take();
        }
        result
    }
}

impl Session {
    fn start(id: String, asset: String, revision: String, file: File) -> io::Result<Self> {
        let dll = decoder().ok_or(io::ErrorKind::NotFound)?;
        let (control, commands) = io::pipe()?;
        // The worker receives the AVI as seekable stdin. Use the third
        // inherited handle as a read-only control pipe, never for logging.
        let mut child = Command::new(std::env::current_exe()?)
            .current_dir(dll.parent().ok_or(io::ErrorKind::NotFound)?)
            .arg("--avi-viewer-v1")
            .creation_flags(0x08000000) // CREATE_NO_WINDOW
            .env_remove("VLC_PLUGIN_PATH")
            .env_remove("VLC_DATA_PATH")
            .stdin(file)
            .stdout(Stdio::piped())
            .stderr(control)
            .spawn()?;
        let (send, replies) = mpsc::sync_channel(1);
        let mut output = child.stdout.take().expect("piped worker output");
        let session = Self {
            id,
            asset,
            revision,
            checked: Instant::now(),
            child,
            commands,
            replies,
        };
        std::thread::Builder::new()
            .name("avi-frame".into())
            .spawn(move || {
                while let Ok(reply) = read_reply(&mut output) {
                    if send.send(reply).is_err() {
                        break;
                    }
                }
            })?;
        Ok(session)
    }

    fn request(&mut self, action: AviAction) -> Result<Vec<u8>> {
        let mut cmd = [0u8; 5];
        cmd[0] = match action {
            AviAction::Poll => 0,
            AviAction::Pause => 1,
            AviAction::Resume => 2,
            AviAction::Seek { millis } => {
                cmd[1..].copy_from_slice(&millis.to_le_bytes());
                3
            }
            AviAction::Mute { muted } => {
                if muted {
                    4
                } else {
                    5
                }
            }
            _ => return Err(failed()),
        };
        self.commands.write_all(&cmd).map_err(|_| failed())?;
        self.replies
            .recv_timeout(Duration::from_secs(5))
            .map_err(|_| failed())
    }
}

// LE u32 fields: state, position and duration in milliseconds, width, height.
// A zero size means the last image remains current. Never trust a worker length.
fn read_reply(input: &mut impl Read) -> io::Result<Vec<u8>> {
    let mut packet = vec![0u8; 20];
    input.read_exact(&mut packet)?;
    let field = |at| u32::from_le_bytes(packet[at..at + 4].try_into().expect("header field"));
    let (w, h) = (field(12), field(16));
    if field(0) > 6 || w > 960 || h > 540 || (w == 0) != (h == 0) {
        return Err(io::ErrorKind::InvalidData.into());
    }
    packet.resize(20 + (w * h * 4) as usize, 0);
    input.read_exact(&mut packet[20..])?;
    Ok(packet)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn support_requires_a_working_runtime_not_just_player_files() {
        let scratch = tempfile::tempdir().unwrap();
        let root = scratch.path().join("VLC");
        let never = |_: &std::path::Path| -> io::Result<VideoDecoder> {
            panic!("cannot probe absent libraries")
        };
        assert_eq!(inspect(&root, never), VideoDecoder::Missing);
        std::fs::create_dir(&root).unwrap();
        std::fs::write(root.join("vlc.exe"), []).unwrap();
        assert_eq!(inspect(&root, never), VideoDecoder::Incompatible);
        for name in ["libvlc.dll", "libvlccore.dll"] {
            std::fs::write(root.join(name), []).unwrap();
        }
        std::fs::create_dir(root.join("plugins")).unwrap();
        assert_eq!(
            inspect(&root, |_| Err(io::ErrorKind::TimedOut.into())),
            VideoDecoder::Unknown
        );
        for result in [VideoDecoder::Incompatible, VideoDecoder::Ready] {
            assert_eq!(inspect(&root, |_| Ok(result)), result);
        }
    }

    #[test]
    fn decoder_replies_are_bounded_before_allocation() {
        let packet = |w: u32, h: u32| {
            [3, 0, 42, w, h]
                .into_iter()
                .flat_map(u32::to_le_bytes)
                .collect::<Vec<_>>()
        };
        assert_eq!(read_reply(&mut packet(0, 0).as_slice()).unwrap().len(), 20);
        for (w, h) in [(1, 0), (0, 1), (u32::MAX, 1), (960, 541), (1, 1)] {
            assert!(read_reply(&mut packet(w, h).as_slice()).is_err());
        }
        let mut frame = packet(1, 1);
        frame.extend([1, 2, 3, 255]);
        assert_eq!(read_reply(&mut frame.as_slice()).unwrap(), frame);
    }
}
