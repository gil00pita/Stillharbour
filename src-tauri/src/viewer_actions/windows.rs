use super::{ocr_error, open_error, personalization_error};
use ::windows::{
    Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap},
    Media::Ocr::OcrEngine,
    Storage::Streams::DataWriter,
    Win32::{
        System::WinRT::{
            RO_INIT_MULTITHREADED, RO_INIT_SINGLETHREADED, RoInitialize, RoUninitialize,
        },
        UI::{
            Shell::{
                OAIF_EXEC, OAIF_HIDE_REGISTRATION, OPENASINFO, SHOpenWithDialog, ShellExecuteW,
            },
            WindowsAndMessaging::SW_SHOWNORMAL,
        },
    },
    core::{PCWSTR, w},
};
use image::DynamicImage;
use std::{os::windows::ffi::OsStrExt, path::Path};
use stillharbour_core::domain::Result;

pub fn recognize(photo: &DynamicImage) -> Result<String> {
    // Use a fresh apartment so blocking WinRT completion never blocks the UI thread.
    std::thread::scope(|scope| {
        scope
            .spawn(|| {
                // SAFETY: This new worker owns one balanced WinRT initialization.
                unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.map_err(|_| ocr_error())?;
                let result = recognize_pixels(photo);
                unsafe { RoUninitialize() };
                result.map_err(|_| ocr_error())
            })
            .join()
            .map_err(|_| ocr_error())?
    })
}

fn recognize_pixels(photo: &DynamicImage) -> ::windows::core::Result<String> {
    let writer = DataWriter::new()?;
    writer.WriteBytes(photo.to_luma8().as_raw())?;
    let bitmap = SoftwareBitmap::CreateCopyFromBuffer(
        &writer.DetachBuffer()?,
        BitmapPixelFormat::Gray8,
        photo.width() as i32,
        photo.height() as i32,
    )?;
    let engine = OcrEngine::TryCreateFromUserProfileLanguages()?;
    let lines = engine.RecognizeAsync(&bitmap)?.join()?.Lines()?;
    let mut text = Vec::new();
    for index in 0..lines.Size()? {
        text.push(lines.GetAt(index)?.Text()?.to_string_lossy());
    }
    Ok(text.join("\n"))
}

pub fn personalize(path: &Path, lock_screen: bool) -> Result<()> {
    use ::windows::{
        Storage::StorageFile, System::UserProfile::UserProfilePersonalizationSettings as Settings,
        core::HSTRING,
    };
    let path = HSTRING::from(path.as_os_str());
    std::thread::spawn(move || {
        // SAFETY: A fresh worker owns this WinRT apartment and waits off the UI thread.
        unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.map_err(|_| personalization_error())?;
        let apply = || -> ::windows::core::Result<bool> {
            if !Settings::IsSupported()? {
                return Ok(false);
            }
            let image = StorageFile::GetFileFromPathAsync(&path)?.join()?;
            let settings = Settings::Current()?;
            if lock_screen {
                settings.TrySetLockScreenImageAsync(&image)?.join()
            } else {
                settings.TrySetWallpaperImageAsync(&image)?.join()
            }
        };
        let applied = apply();
        unsafe { RoUninitialize() };
        if matches!(applied, Ok(true)) {
            Ok(())
        } else {
            Err(personalization_error())
        }
    })
    .join()
    .map_err(|_| personalization_error())?
}

pub fn open(path: &Path, choose: bool) -> Result<()> {
    let name: Vec<_> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    std::thread::spawn(move || {
        // SAFETY: the owned NUL-terminated path lives through both synchronous
        // Shell calls. No verb, parameters or path come from the renderer.
        unsafe {
            RoInitialize(RO_INIT_SINGLETHREADED).map_err(|_| open_error())?;
            let file = PCWSTR(name.as_ptr());
            let result = if choose {
                SHOpenWithDialog(
                    None,
                    &OPENASINFO {
                        pcszFile: file,
                        pcszClass: PCWSTR::null(),
                        oaifInFlags: OAIF_EXEC | OAIF_HIDE_REGISTRATION,
                    },
                )
                .map_err(|_| open_error())
            } else if ShellExecuteW(None, w!("open"), file, None, None, SW_SHOWNORMAL).0 as isize
                > 32
            {
                Ok(())
            } else {
                Err(open_error())
            };
            RoUninitialize();
            result
        }
    })
    .join()
    .map_err(|_| open_error())?
}
