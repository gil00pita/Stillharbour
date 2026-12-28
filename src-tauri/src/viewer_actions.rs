//! The renderer selects a catalog rendition and an action, never a path or executable.
use base64::{Engine, engine::general_purpose::STANDARD};
use image::{DynamicImage, ImageFormat, ImageReader, Limits};
use std::{
    io::{Cursor, Write},
    path::PathBuf,
    sync::Mutex,
};
use stillharbour_core::{
    domain::{AppError, ErrorCode, Result},
    library::{
        Library, THUMBNAIL_POLICY,
        model::{LibraryResponse, ThumbnailKey, ViewerAction},
    },
    rendition::{VIEWER_EDGE, supported_edge},
};

#[cfg(windows)]
mod windows;
#[cfg(windows)]
use windows as platform;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "macos")]
use macos as platform;

pub struct ViewerActions {
    directory: PathBuf,
    // One bounded decode or external handoff at a time. Keep temporary
    // copies alive for the recipient until the desktop session ends.
    copies: Mutex<Vec<tempfile::NamedTempFile>>,
    guest_copies: Mutex<std::collections::HashMap<String, tempfile::NamedTempFile>>,
}

impl ViewerActions {
    pub fn new(directory: PathBuf) -> Self {
        Self {
            directory,
            copies: Mutex::new(Vec::new()),
            guest_copies: Mutex::default(),
        }
    }
    // Only accepts a re-encoded JPEG from the native sharing inbox.
    pub fn open_guest_copy(&self, id: &str, jpeg: &[u8]) -> Result<()> {
        let mut copies = self
            .guest_copies
            .try_lock()
            .map_err(|_| AppError::new(ErrorCode::Busy, "Another photo action is in progress."))?;
        // Reserve a slot per contribution, not per click. Closing the app
        // to release a slot would lose all unsaved contributions.
        if copies.len() >= 24 && !copies.contains_key(id) {
            return Err(AppError::new(
                ErrorCode::Busy,
                "Temporary photo copies are full. Save any open copies before closing Stillharbour.",
            ));
        }
        let mut file = tempfile::Builder::new()
            .prefix("Stillharbour-received-")
            .suffix(".jpg")
            .tempfile_in(&self.directory)?;
        file.write_all(jpeg)?;
        file.flush()?;
        platform::open(file.path(), false)?;
        copies.insert(id.to_owned(), file);
        Ok(())
    }

    pub fn discard_guest_copy(&self, id: &str) {
        self.guest_copies
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(id);
    }

    pub fn run(
        &self,
        library: &Library,
        key: ThumbnailKey,
        version: u32,
        action: ViewerAction,
    ) -> Result<LibraryResponse> {
        let mut copies = self
            .copies
            .try_lock()
            .map_err(|_| AppError::new(ErrorCode::Busy, "Another photo action is in progress."))?;
        if uuid::Uuid::parse_str(&key.asset_id).is_err()
            || key.revision.len() > 256
            || !supported_edge(key.edge)
            || key.edge < 256
        {
            return Err(invalid_preview());
        }
        let asset = library.detail(key.asset_id.clone())?.asset;
        if asset.revision != key.revision
            || asset.rotation.as_ref().map_or(0, |r| r.version) != version
        {
            return Err(AppError::new(
                ErrorCode::Conflict,
                "The photo changed. Reopen it before continuing.",
            ));
        }
        let edge = key.edge;
        let bytes = library.cached_thumbnail(key, THUMBNAIL_POLICY)?;
        let photo = decode(&bytes, edge, asset.rotation.map_or(0, |r| r.turns))?;
        if matches!(action, ViewerAction::RecognizeText) {
            let text = platform::recognize(&photo)?;
            if text.len() > 65536 {
                return Err(AppError::new(
                    ErrorCode::Unsupported,
                    "Recognized text exceeds 64 KiB.",
                ));
            }
            return Ok(LibraryResponse::ViewerText(text));
        }
        let mut png = Cursor::new(Vec::new());
        photo
            .write_to(&mut png, ImageFormat::Png)
            .map_err(|_| invalid_preview())?;
        if matches!(action, ViewerAction::PreviewPng) {
            return Ok(LibraryResponse::ViewerPng(
                STANDARD.encode(png.into_inner()),
            ));
        }
        let personalize = matches!(
            action,
            ViewerAction::SetBackground | ViewerAction::SetLockScreen
        );
        if !personalize && copies.len() >= 12 {
            return Err(AppError::new(
                ErrorCode::Busy,
                "Restart Stillharbour to open more temporary copies.",
            ));
        }
        let mut file = tempfile::Builder::new()
            .prefix("Stillharbour-preview-")
            .suffix(".png")
            .tempfile_in(&self.directory)?;
        file.write_all(png.get_ref())?;
        file.flush()?;
        if personalize {
            platform::personalize(file.path(), matches!(action, ViewerAction::SetLockScreen))?;
            // macOS references the chosen file. Windows imports the image.
            #[cfg(target_os = "macos")]
            file.keep().map_err(|_| personalization_error())?;
            return Ok(LibraryResponse::Done);
        }
        platform::open(file.path(), matches!(action, ViewerAction::OpenWith))?;
        copies.push(file);
        Ok(LibraryResponse::Done)
    }
}

fn invalid_preview() -> AppError {
    AppError::new(
        ErrorCode::InvalidInput,
        "A valid cached photo preview is required.",
    )
}

pub(crate) fn decode(bytes: &[u8], edge: u32, turns: u8) -> Result<DynamicImage> {
    let mut reader = ImageReader::with_format(Cursor::new(bytes), ImageFormat::Png);
    let mut limits = Limits::default();
    limits.max_image_width = Some(edge.min(VIEWER_EDGE));
    limits.max_image_height = Some(edge.min(VIEWER_EDGE));
    limits.max_alloc = Some(48 * 1024 * 1024);
    reader.limits(limits);
    let image = reader.decode().map_err(|_| invalid_preview())?;
    Ok(match turns {
        0 => image,
        1 => image.rotate90(),
        2 => image.rotate180(),
        3 => image.rotate270(),
        _ => return Err(invalid_preview()),
    })
}

fn ocr_error() -> AppError {
    AppError::new(
        ErrorCode::Unsupported,
        "Text recognition is unavailable. Check the installed system language support.",
    )
}
fn personalization_error() -> AppError {
    AppError::new(
        ErrorCode::Unsupported,
        "This device could not apply that picture. Check system personalization settings.",
    )
}
fn open_error() -> AppError {
    AppError::new(ErrorCode::Io, "The temporary preview could not be opened.")
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_bounded_png_previews_are_rotated() {
        let mut png = Cursor::new(Vec::new());
        DynamicImage::new_rgb8(300, 150)
            .write_to(&mut png, ImageFormat::Png)
            .unwrap();
        let bytes = png.get_ref();
        let image = decode(bytes, 512, 1).unwrap();
        assert_eq!((image.width(), image.height()), (150, 300));
        assert!(decode(bytes, 256, 0).is_err());
        assert!(decode(bytes, 512, 4).is_err());
        assert!(decode(b"not a preview", 512, 0).is_err());
    }
}
