use super::{ocr_error, open_error};
use image::{DynamicImage, ImageFormat};
use std::{io::Cursor, os::unix::ffi::OsStrExt, path::Path};
use stillharbour_core::domain::Result;

unsafe extern "C" {
    fn viewer_recognize(bytes: *const u8, length: usize, output: *mut u8, capacity: usize)
    -> usize;
    fn viewer_background(path: *const u8, length: usize) -> bool;
    fn viewer_open(path: *const u8, length: usize, preview: bool) -> bool;
}

pub fn recognize(photo: &DynamicImage) -> Result<String> {
    let mut png = Cursor::new(Vec::new());
    photo
        .write_to(&mut png, ImageFormat::Png)
        .map_err(|_| ocr_error())?;
    let bytes = png.into_inner();
    let mut text = vec![0; 65536];
    // SAFETY: Vision consumes the input synchronously and copies at most
    // capacity bytes. No pointer escapes the call.
    let length =
        unsafe { viewer_recognize(bytes.as_ptr(), bytes.len(), text.as_mut_ptr(), text.len()) };
    if length > text.len() {
        return Err(ocr_error());
    }
    text.truncate(length);
    String::from_utf8(text).map_err(|_| ocr_error())
}
pub fn personalize(path: &Path, lock_screen: bool) -> Result<()> {
    let bytes = path.as_os_str().as_bytes();
    // SAFETY: The synchronous AppKit adapter copies the native path.
    if !lock_screen && unsafe { viewer_background(bytes.as_ptr(), bytes.len()) } {
        Ok(())
    } else {
        Err(super::personalization_error())
    }
}

pub fn open(path: &Path, choose: bool) -> Result<()> {
    let bytes = path.as_os_str().as_bytes();
    // SAFETY: the adapter copies the path before dispatching to AppKit.
    if unsafe { viewer_open(bytes.as_ptr(), bytes.len(), choose) } {
        Ok(())
    } else {
        Err(open_error())
    }
}
