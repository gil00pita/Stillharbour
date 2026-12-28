//! Tao sets the caption icon separately from the large Windows taskbar icon.
use std::{io, ptr};
use windows_sys::Win32::{
    Foundation::HWND,
    System::LibraryLoader::GetModuleHandleW,
    UI::WindowsAndMessaging::{
        ICON_BIG, IMAGE_ICON, LR_DEFAULTSIZE, LR_SHARED, LoadImageW, SendMessageW, WM_SETICON,
    },
};

pub(super) fn install(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    set_large_icon(window.hwnd()?.0)?;
    Ok(())
}

fn set_large_icon(hwnd: HWND) -> io::Result<()> {
    // SAFETY: A null module name selects this executable.
    let module = unsafe { GetModuleHandleW(ptr::null()) };
    if module.is_null() {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: The numeric ID is the MAKEINTRESOURCE value that tauri-build
    // uses for the bundled ICO in this executable.
    let icon = unsafe {
        LoadImageW(
            module,
            tauri::utils::platform::WINDOWS_APP_ICON_RESOURCE_ID as *const u16,
            IMAGE_ICON,
            0,
            0,
            LR_DEFAULTSIZE | LR_SHARED,
        )
    };
    if icon.is_null() {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: This is our newly created window. Windows owns the shared
    // resource for the lifetime of the module. Leave Tao's small icon alone.
    unsafe { SendMessageW(hwnd, WM_SETICON, ICON_BIG as usize, icon as isize) };
    Ok(())
}

#[test]
fn bundled_icon_is_attached_to_the_large_window_slot() {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DestroyWindow, WM_GETICON, WS_OVERLAPPEDWINDOW,
    };
    // SAFETY: Create a hidden window using a built-in class on this test
    // thread. No WebView, app data or live Stillharbour window is involved.
    let hwnd = unsafe {
        CreateWindowExW(
            0,
            windows_sys::core::w!("STATIC"),
            ptr::null(),
            WS_OVERLAPPEDWINDOW,
            0,
            0,
            0,
            0,
            ptr::null_mut(),
            ptr::null_mut(),
            ptr::null_mut(),
            ptr::null(),
        )
    };
    assert!(!hwnd.is_null(), "{}", io::Error::last_os_error());
    let result = set_large_icon(hwnd);
    // SAFETY: Query and destroy only the test window on its owning thread.
    let icon = unsafe {
        let icon = SendMessageW(hwnd, WM_GETICON, ICON_BIG as usize, 0);
        DestroyWindow(hwnd);
        icon
    };
    result.unwrap();
    assert_ne!(icon, 0);
}
