//! Windows-only decoder worker. Never load a media plugin into the catalog
//! process. Use the installed LibVLC 3 C ABI with a fixed AVI file descriptor.
use std::{
    ffi::{CStr, c_char, c_void},
    fs::File,
    io::{self, Read, Write},
    os::windows::{ffi::OsStrExt, io::AsHandle},
    sync::Mutex,
    time::{Duration, Instant},
};
use windows_sys::Win32::System::LibraryLoader::{
    AddDllDirectory, GetProcAddress, LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR,
    LOAD_LIBRARY_SEARCH_SYSTEM32, LOAD_LIBRARY_SEARCH_USER_DIRS, LoadLibraryExW,
    SetDefaultDllDirectories,
};

type Ptr = *mut c_void;
type Lock = unsafe extern "C" fn(Ptr, *mut Ptr) -> Ptr;
type Unlock = unsafe extern "C" fn(Ptr, Ptr, *const Ptr);
type Display = unsafe extern "C" fn(Ptr, Ptr);

#[derive(Clone, Copy)]
struct Layout {
    width: u32,
    height: u32,
    pitch: u32,
    lines: u32,
}

impl Layout {
    fn fit(width: u32, height: u32) -> Option<Self> {
        if width == 0 || height == 0 {
            return None;
        }
        let scale = (960.0 / f64::from(width))
            .min(540.0 / f64::from(height))
            .min(1.0);
        let width = (f64::from(width) * scale).round().clamp(1., 960.) as u32;
        let height = (f64::from(height) * scale).round().clamp(1., 540.) as u32;
        Some(Self {
            width,
            height,
            pitch: (width * 4).next_multiple_of(32),
            lines: height.next_multiple_of(32),
        })
    }
}

// The vmem callback contract requires a 32-byte aligned plane. Only the
// latest complete frame is retained. No renderer calls from a decoder thread.
#[derive(Clone)]
#[repr(C, align(32))]
struct Block([u8; 32]);
struct Picture {
    layout: Layout,
    pixels: Vec<Block>,
}
static LATEST: Mutex<Option<Box<Picture>>> = Mutex::new(None);

unsafe extern "C" fn lock(opaque: Ptr, planes: *mut Ptr) -> Ptr {
    // SAFETY: the immutable layout lives until worker exit. The picture
    // belongs exclusively to LibVLC from lock to the matching unlock.
    let layout = unsafe { *opaque.cast::<Layout>() };
    let mut picture = Box::new(Picture {
        layout,
        pixels: vec![Block([0; 32]); (layout.pitch / 32 * layout.lines) as usize],
    });
    unsafe { *planes = picture.pixels.as_mut_ptr().cast() };
    Box::into_raw(picture).cast()
}

unsafe extern "C" fn unlock(_: Ptr, picture: Ptr, _: *const Ptr) {
    // SAFETY: the single RGBA plane has been written. There is no display
    // callback, so no plugin will dereference the picture after unlock.
    let picture = unsafe { Box::from_raw(picture.cast::<Picture>()) };
    if let Ok(mut slot) = LATEST.lock() {
        *slot = Some(picture)
    }
}

fn reply(state: u32, time: i64, duration: i64) -> io::Result<bool> {
    let picture = LATEST.lock().map_err(|_| io::ErrorKind::BrokenPipe)?.take();
    let (w, h) = picture
        .as_ref()
        .map_or((0, 0), |p| (p.layout.width, p.layout.height));
    let mut bytes = Vec::with_capacity(20 + (w * h * 4) as usize);
    let millis = |value: i64| value.clamp(0, i64::from(u32::MAX)) as u32;
    for field in [state, millis(time), millis(duration), w, h] {
        bytes.extend(field.to_le_bytes())
    }
    if let Some(frame) = picture {
        let pitch = frame.layout.pitch as usize;
        // SAFETY: Block is exactly 32 initialized contiguous bytes. The
        // negotiated pitch and padded line count cover every visible row.
        let pixels = unsafe {
            std::slice::from_raw_parts(frame.pixels.as_ptr().cast::<u8>(), frame.pixels.len() * 32)
        };
        for row in pixels.chunks_exact(pitch).take(h as usize) {
            bytes.extend_from_slice(&row[..(w * 4) as usize]);
        }
    }
    let mut output = io::stdout().lock();
    output.write_all(&bytes)?;
    output.flush()?;
    Ok(w > 0)
}

pub(crate) fn run() -> Result<(), ()> {
    let (_budget, width, height) = stillharbour_core::media::avi_viewer_input().map_err(|_| ())?;
    let layout = Box::leak(Box::new(Layout::fit(width, height).ok_or(())?));
    let path = crate::playback::decoder().ok_or(())?;
    let wide = |p: &std::path::Path| p.as_os_str().encode_wide().chain([0]).collect::<Vec<_>>();
    let dir = wide(path.parent().ok_or(())?);
    let dll = wide(&path);
    // SAFETY: fixed absolute system installation only. Restrict searches for
    // plugin dependencies to this directory and Windows system libraries.
    let module = unsafe {
        if SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_SYSTEM32 | LOAD_LIBRARY_SEARCH_USER_DIRS)
            == 0
            || AddDllDirectory(dir.as_ptr()).is_null()
        {
            return Err(());
        }
        LoadLibraryExW(
            dll.as_ptr(),
            std::ptr::null_mut(),
            LOAD_LIBRARY_SEARCH_SYSTEM32 | LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR,
        )
    };
    if module.is_null() {
        return Err(());
    }
    macro_rules! symbol {
        ($name:literal,$ty:ty) => {{
            // SAFETY: these signatures match the checked LibVLC 3 C ABI.
            // The library stays loaded for the lifetime of this process.
            let ptr = unsafe { GetProcAddress(module, concat!($name, "\0").as_ptr()) }.ok_or(())?;
            unsafe { std::mem::transmute::<unsafe extern "system" fn() -> isize, $ty>(ptr) }
        }};
    }
    let version = symbol!("libvlc_get_version", extern "C" fn() -> *const c_char)();
    // SAFETY: the version is a static NUL-terminated library string.
    if version.is_null()
        || !unsafe { CStr::from_ptr(version) }
            .to_bytes()
            .starts_with(b"3.0.")
    {
        return Err(());
    }
    let new = symbol!(
        "libvlc_new",
        extern "C" fn(i32, *const *const c_char) -> Ptr
    );
    let media_new = symbol!(
        "libvlc_media_new_location",
        extern "C" fn(Ptr, *const c_char) -> Ptr
    );
    let player_new = symbol!(
        "libvlc_media_player_new_from_media",
        extern "C" fn(Ptr) -> Ptr
    );
    let callbacks = symbol!(
        "libvlc_video_set_callbacks",
        extern "C" fn(Ptr, Lock, Unlock, Option<Display>, Ptr)
    );
    let format = symbol!(
        "libvlc_video_set_format",
        extern "C" fn(Ptr, *const c_char, u32, u32, u32)
    );
    let play = symbol!("libvlc_media_player_play", extern "C" fn(Ptr) -> i32);
    let state = symbol!("libvlc_media_player_get_state", extern "C" fn(Ptr) -> u32);
    let time = symbol!("libvlc_media_player_get_time", extern "C" fn(Ptr) -> i64);
    let duration = symbol!("libvlc_media_player_get_length", extern "C" fn(Ptr) -> i64);
    let pause = symbol!("libvlc_media_player_set_pause", extern "C" fn(Ptr, i32));
    let seek = symbol!("libvlc_media_player_set_time", extern "C" fn(Ptr, i64));
    let mute = symbol!("libvlc_audio_set_mute", extern "C" fn(Ptr, i32));
    let options = [
        c"--ignore-config",
        c"--no-media-library",
        c"--no-metadata-network-access",
        c"--no-sub-autodetect-file",
        c"--no-video-title-show",
        c"--no-spu",
        c"--no-interact",
        c"--avcodec-threads=2",
        c"--quiet",
    ]
    .map(|s| s.as_ptr());
    let instance = new(options.len() as i32, options.as_ptr());
    if instance.is_null() {
        return Err(());
    }
    let media = media_new(instance, c"fd/avi://0".as_ptr());
    if media.is_null() {
        return Err(());
    }
    let player = player_new(media);
    if player.is_null() {
        return Err(());
    }
    format(
        player,
        c"RGBA".as_ptr(),
        layout.width,
        layout.height,
        layout.pitch,
    );
    callbacks(
        player,
        lock,
        unlock,
        None,
        std::ptr::from_ref(layout).cast_mut().cast(),
    );
    let mut control = File::from(
        io::stderr()
            .as_handle()
            .try_clone_to_owned()
            .map_err(|_| ())?,
    );
    let (heartbeat, lease) = std::sync::mpsc::sync_channel(1);
    std::thread::spawn(move || {
        while lease.recv_timeout(Duration::from_secs(8)).is_ok() {}
        std::process::exit(1);
    });
    if play(player) != 0 {
        return Err(());
    }
    let start = Instant::now();
    let mut displayed = false;
    loop {
        let mut command = [0; 5];
        control.read_exact(&mut command).map_err(|_| ())?;
        let _ = heartbeat.try_send(());
        match command[0] {
            0 => (),
            1 => pause(player, 1),
            2 => pause(player, 0),
            3 => seek(
                player,
                i64::from(u32::from_le_bytes(command[1..].try_into().map_err(|_| ())?)),
            ),
            4 => mute(player, 1),
            5 => mute(player, 0),
            _ => return Err(()),
        }
        let status = state(player);
        if status > 6 || status == 5 || (!displayed && start.elapsed() > Duration::from_secs(8)) {
            return Err(());
        }
        displayed |= reply(status, time(player), duration(player)).map_err(|_| ())?;
        if status == 6 {
            return if displayed { Ok(()) } else { Err(()) };
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn output_is_bounded_aligned_and_preserves_aspect() {
        assert!(Layout::fit(0, 1).is_none());
        let scaled = Layout::fit(3840, 2160).unwrap();
        assert_eq!((scaled.width, scaled.height), (960, 540));
        let portrait = Layout::fit(480, 640).unwrap();
        assert_eq!((portrait.width, portrait.height), (405, 540));
        assert_eq!(portrait.pitch % 32, 0);
        assert_eq!(portrait.lines % 32, 0);
        assert!(portrait.pitch >= portrait.width * 4 && portrait.lines >= portrait.height);
    }
}
