//! OS folder actions for an already verified library directory.
use std::path::Path;
use stillharbour_core::domain::{AppError, ErrorCode, Result};

#[cfg(windows)]
pub(super) fn show(path: &Path) -> Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::{
        System::Com::{
            COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE, CoInitializeEx, CoUninitialize,
        },
        UI::{
            Shell::{SEE_MASK_FLAG_NO_UI, SEE_MASK_NOASYNC, SHELLEXECUTEINFOW, ShellExecuteExW},
            WindowsAndMessaging::SW_SHOWNORMAL,
        },
    };
    let error = || AppError::new(ErrorCode::Io, "Couldn’t open this folder in File Explorer.");
    // Strip the verbatim prefix only when the ordinary spelling is equivalent.
    let mut folder: Vec<u16> = dunce::simplified(path).as_os_str().encode_wide().collect();
    if folder.contains(&0) {
        return Err(error());
    }
    folder.push(0);
    let mut request = SHELLEXECUTEINFOW {
        cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI,
        lpVerb: windows_sys::core::w!("explore"),
        lpFile: folder.as_ptr(),
        nShow: SW_SHOWNORMAL,
        ..Default::default()
    };
    // SAFETY: This blocking worker has no message loop. The terminated folder
    // and fixed verb live through the synchronous call. No command line or
    // default file association is used. Balance both S_OK and S_FALSE.
    unsafe {
        let mode = (COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) as u32;
        let hr = CoInitializeEx(std::ptr::null(), mode);
        if hr < 0 {
            return Err(error().caused_by(hr));
        }
        let opened = ShellExecuteExW(&mut request);
        let failure = (opened == 0).then(std::io::Error::last_os_error);
        CoUninitialize();
        if let Some(cause) = failure {
            return Err(error().caused_by(cause));
        }
    }
    Ok(())
}

#[cfg(target_os = "macos")]
pub(super) fn show(path: &Path) -> Result<()> {
    use objc2_app_kit::NSWorkspace;
    use objc2_foundation::NSString;

    let error = || AppError::new(ErrorCode::Io, "Couldn’t open this folder in Finder.");
    let folder = path.to_str().ok_or_else(error)?;
    objc2::rc::autoreleasepool(|_| {
        // No selection: open a Finder window rooted at the directory itself.
        let path = NSString::from_str(folder);
        if NSWorkspace::sharedWorkspace().selectFile_inFileViewerRootedAtPath(None, &path) {
            Ok(())
        } else {
            Err(error())
        }
    })
}

#[cfg(not(any(windows, target_os = "macos")))]
pub(super) fn show(_: &Path) -> Result<()> {
    Err(AppError::new(
        ErrorCode::Unsupported,
        "Opening library folders is available on Windows and macOS.",
    ))
}
