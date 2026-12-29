//! Windows-only decoder worker. Never load a media plugin into the catalog
//! process. LibVLC 3 receives an AVI handle for playback or a single
//! self-contained MP4 sample in memory for a silent poster.
mod hdr;
use std::{
    ffi::{CStr, c_char, c_void},
    fs::File,
    io::{self, Read, Write},
    os::windows::{ffi::OsStrExt, io::AsHandle},
    sync::Mutex,
    time::{Duration, Instant},
};
use stillharbour_core::media::HdrSignal;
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
    planar: bool,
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
        Some(Self::new(width, height))
    }

    fn new(width: u32, height: u32) -> Self {
        Self {
            width,
            height,
            pitch: (width * 4).next_multiple_of(32),
            lines: height.next_multiple_of(32),
            planar: false,
        }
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
    let count = if layout.planar { 3 } else { 1 };
    let blocks = (layout.pitch / 32 * layout.lines) as usize;
    let mut picture = Box::new(Picture {
        layout,
        pixels: vec![Block([0; 32]); blocks * count],
    });
    // SAFETY: Each negotiated plane has its own aligned, padded region.
    for plane in 0..count {
        unsafe { *planes.add(plane) = picture.pixels.as_mut_ptr().add(plane * blocks).cast() };
    }
    Box::into_raw(picture).cast()
}

unsafe extern "C" fn unlock(_: Ptr, picture: Ptr, _: *const Ptr) {
    // SAFETY: all negotiated planes have been written. There is no display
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
        frame.append_rgba(&mut bytes);
    }
    let mut output = io::stdout().lock();
    output.write_all(&bytes)?;
    output.flush()?;
    Ok(w > 0)
}

impl Picture {
    fn append_rgba(&self, bytes: &mut Vec<u8>) {
        // SAFETY: Block is exactly 32 initialized contiguous bytes. The
        // negotiated pitch and padded line count cover every visible row.
        let pixels = unsafe {
            std::slice::from_raw_parts(self.pixels.as_ptr().cast::<u8>(), self.pixels.len() * 32)
        };
        for row in pixels
            .chunks_exact(self.layout.pitch as usize)
            .take(self.layout.height as usize)
        {
            bytes.extend_from_slice(&row[..(self.layout.width * 4) as usize]);
        }
    }
}

type Open = unsafe extern "C" fn(Ptr, *mut Ptr, *mut u64) -> i32;
type ReadMedia = unsafe extern "C" fn(Ptr, *mut u8, usize) -> isize;
type SeekMedia = unsafe extern "C" fn(Ptr, u64) -> i32;
type Close = unsafe extern "C" fn(Ptr);
type Input = Mutex<io::Cursor<Vec<u8>>>;

unsafe extern "C" fn open_sample(opaque: Ptr, data: *mut Ptr, size: *mut u64) -> i32 {
    // SAFETY: The input is allocated for the entire worker lifetime. LibVLC
    // provides writable data and size pointers for the stream being opened.
    let Ok(mut input) = unsafe { &*opaque.cast::<Input>() }.lock() else {
        return -1;
    };
    input.set_position(0);
    unsafe {
        *data = opaque;
        *size = input.get_ref().len() as u64;
    }
    0
}

unsafe extern "C" fn read_sample(opaque: Ptr, dest: *mut u8, len: usize) -> isize {
    // SAFETY: LibVLC supplies the pointer returned by open_sample and an
    // output buffer for len bytes. The mutex serializes cursor access.
    let Ok(mut input) = unsafe { &*opaque.cast::<Input>() }.lock() else {
        return -1;
    };
    if len == 0 {
        return 0;
    }
    if dest.is_null() || len > isize::MAX as usize {
        return -1;
    }
    let position = input.position() as usize;
    let source = &input.get_ref()[position..];
    let count = len.min(source.len());
    // SAFETY: The foreign buffer may be uninitialized. Copy only available
    // input bytes and never form a Rust slice referencing that buffer.
    unsafe { std::ptr::copy_nonoverlapping(source.as_ptr(), dest, count) };
    input.set_position((position + count) as u64);
    count as isize
}

unsafe extern "C" fn seek_sample(opaque: Ptr, offset: u64) -> i32 {
    // SAFETY: Same process-lifetime input as read_sample.
    let Ok(mut input) = unsafe { &*opaque.cast::<Input>() }.lock() else {
        return -1;
    };
    if offset > input.get_ref().len() as u64 {
        return -1;
    }
    input.set_position(offset);
    0
}

pub(crate) fn poster(
    movie: Vec<u8>,
    width: u32,
    height: u32,
    signal: Option<HdrSignal>,
) -> Option<image::RgbaImage> {
    if !(1..=2048).contains(&width) || !(1..=2048).contains(&height) {
        return None;
    }
    let mut layout = Layout::new(width, height);
    if signal.is_some() {
        layout.planar = true;
        layout.pitch = (width * 2).next_multiple_of(32);
    }
    decode(layout, Some(movie)).ok()?;
    let picture = LATEST.lock().ok()?.take()?;
    if let Some(signal) = signal {
        return hdr::render(&picture, signal);
    }
    let mut rgba = Vec::with_capacity((width * height * 4) as usize);
    picture.append_rgba(&mut rgba);
    image::RgbaImage::from_raw(width, height, rgba)
}

pub(crate) fn run() -> Result<(), ()> {
    let (_budget, width, height) = stillharbour_core::media::avi_viewer_input().map_err(|_| ())?;
    decode(Layout::fit(width, height).ok_or(())?, None)
}

macro_rules! symbol {
    ($module:expr,$name:literal,$ty:ty) => {{
        // SAFETY: these signatures match the checked LibVLC 3 C ABI.
        // The library stays loaded for the lifetime of this process.
        let ptr = unsafe { GetProcAddress($module, concat!($name, "\0").as_ptr()) }.ok_or(())?;
        unsafe { std::mem::transmute::<unsafe extern "system" fn() -> isize, $ty>(ptr) }
    }};
}
fn runtime(poster: bool) -> Result<(windows_sys::Win32::Foundation::HMODULE, Ptr), ()> {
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
    let version = symbol!(
        module,
        "libvlc_get_version",
        extern "C" fn() -> *const c_char
    )();
    // SAFETY: the version is a static NUL-terminated library string.
    if version.is_null()
        || !unsafe { CStr::from_ptr(version) }
            .to_bytes()
            .starts_with(b"3.0.")
    {
        return Err(());
    }
    let new = symbol!(
        module,
        "libvlc_new",
        extern "C" fn(i32, *const *const c_char) -> Ptr
    );
    let mut options = [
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
    .map(|s| s.as_ptr())
    .to_vec();
    if poster {
        options.extend([
            c"--no-audio".as_ptr(),
            c"--demux=mp4".as_ptr(),
            c"--avcodec-hw=none".as_ptr(),
        ]);
    }
    let instance = new(options.len() as i32, options.as_ptr());
    if instance.is_null() {
        return Err(());
    }
    Ok((module, instance))
}

// No media or player is created. Verify the same ABI, plug-ins and loader
// restrictions as the worker uses, including the 10-bit output callbacks.
pub(crate) fn check_decoder() -> Result<(), ()> {
    let (module, _) = runtime(true)?;
    for name in [
        c"libvlc_media_new_callbacks",
        c"libvlc_video_set_format_callbacks",
        c"libvlc_video_set_callbacks",
    ] {
        // SAFETY: The module is loaded until process exit. We never call these addresses.
        unsafe { GetProcAddress(module, name.as_ptr().cast()) }.ok_or(())?;
    }
    let dll = crate::playback::decoder().ok_or(())?;
    let plugins = dll.parent().ok_or(())?.join("plugins");
    for name in [
        r"codec\libavcodec_plugin.dll",
        r"demux\libmp4_plugin.dll",
        r"demux\libavi_plugin.dll",
        r"video_chroma\libswscale_plugin.dll",
        r"video_output\libvmem_plugin.dll",
    ] {
        let path: Vec<_> = plugins
            .join(name)
            .as_os_str()
            .encode_wide()
            .chain([0])
            .collect();
        // SAFETY: Fixed plug-in names under the system installation. Keep
        // each module loaded until this one-shot check process exits.
        let plugin = unsafe {
            LoadLibraryExW(
                path.as_ptr(),
                std::ptr::null_mut(),
                LOAD_LIBRARY_SEARCH_SYSTEM32
                    | LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR
                    | LOAD_LIBRARY_SEARCH_USER_DIRS,
            )
        };
        if plugin.is_null() {
            return Err(());
        }
    }
    Ok(())
}

fn decode(layout: Layout, movie: Option<Vec<u8>>) -> Result<(), ()> {
    let layout = Box::leak(Box::new(layout));
    let poster = movie.is_some();
    let (module, instance) = runtime(poster)?;
    let media_new = symbol!(
        module,
        "libvlc_media_new_location",
        extern "C" fn(Ptr, *const c_char) -> Ptr
    );
    let player_new = symbol!(
        module,
        "libvlc_media_player_new_from_media",
        extern "C" fn(Ptr) -> Ptr
    );
    let callbacks = symbol!(
        module,
        "libvlc_video_set_callbacks",
        extern "C" fn(Ptr, Lock, Unlock, Option<Display>, Ptr)
    );
    let format = symbol!(
        module,
        "libvlc_video_set_format",
        extern "C" fn(Ptr, *const c_char, u32, u32, u32)
    );
    let play = symbol!(
        module,
        "libvlc_media_player_play",
        extern "C" fn(Ptr) -> i32
    );
    let state = symbol!(
        module,
        "libvlc_media_player_get_state",
        extern "C" fn(Ptr) -> u32
    );
    let time = symbol!(
        module,
        "libvlc_media_player_get_time",
        extern "C" fn(Ptr) -> i64
    );
    let duration = symbol!(
        module,
        "libvlc_media_player_get_length",
        extern "C" fn(Ptr) -> i64
    );
    let pause = symbol!(
        module,
        "libvlc_media_player_set_pause",
        extern "C" fn(Ptr, i32)
    );
    let seek = symbol!(
        module,
        "libvlc_media_player_set_time",
        extern "C" fn(Ptr, i64)
    );
    let mute = symbol!(module, "libvlc_audio_set_mute", extern "C" fn(Ptr, i32));
    let media = if let Some(bytes) = movie {
        let from_callbacks = symbol!(
            module,
            "libvlc_media_new_callbacks",
            extern "C" fn(Ptr, Open, ReadMedia, SeekMedia, Option<Close>, Ptr) -> Ptr
        );
        // Each worker exits after one request. Keep callback state alive until
        // process exit even if a decoder thread outlives the first picture.
        let input = Box::into_raw(Box::new(Input::new(io::Cursor::new(bytes))));
        from_callbacks(
            instance,
            open_sample,
            read_sample,
            seek_sample,
            None,
            input.cast(),
        )
    } else {
        media_new(instance, c"fd/avi://0".as_ptr())
    };
    if media.is_null() {
        return Err(());
    }
    let player = player_new(media);
    if player.is_null() {
        return Err(());
    }
    if layout.planar {
        let set_format = symbol!(
            module,
            "libvlc_video_set_format_callbacks",
            extern "C" fn(Ptr, hdr::Setup, Option<Close>)
        );
        set_format(player, hdr::setup, None);
    } else {
        format(
            player,
            c"RGBA".as_ptr(),
            layout.width,
            layout.height,
            layout.pitch,
        );
    }
    callbacks(
        player,
        lock,
        unlock,
        None,
        std::ptr::from_ref(layout).cast_mut().cast(),
    );
    if poster {
        if play(player) != 0 {
            return Err(());
        }
        let started = Instant::now();
        while started.elapsed() < Duration::from_secs(6) {
            if LATEST.lock().map_err(|_| ())?.is_some() {
                return Ok(());
            }
            if state(player) >= 6 {
                break;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        return Err(());
    }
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
