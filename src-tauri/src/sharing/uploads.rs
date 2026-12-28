//! Guest photos stay separate from the gallery and catalog until the desktop
//! owner explicitly opens a sanitized copy. The server never receives a path.
use super::{GuestUpload, Host, MAX_BYTES, Sharing, busy, invalid, jpeg, visible_pixels};
use base64::{Engine, engine::general_purpose::STANDARD};
use hyper::body::Bytes;
use image::{DynamicImage, ImageDecoder, ImageFormat, ImageReader, Limits};
use std::io::Cursor;
use stillharbour_core::domain::Result;
use uuid::Uuid;

pub(super) const MAX_INPUT: usize = 8 * 1024 * 1024;
pub(super) struct Upload {
    summary: GuestUpload,
    pixels: Bytes,
}

impl Sharing {
    pub fn inbox(&self, discard: Option<&str>) -> Result<Vec<GuestUpload>> {
        let mut host = self.host.lock().map_err(busy)?;
        host.inbox
            .retain(|item| Some(item.summary.id.as_str()) != discard);
        Ok(host.inbox.iter().map(|item| item.summary.clone()).collect())
    }

    pub fn upload_copy(&self, id: &str) -> Result<Bytes> {
        self.host
            .lock()
            .map_err(busy)?
            .inbox
            .iter()
            .find(|item| item.summary.id == id)
            .map(|item| item.pixels.clone())
            .ok_or_else(|| invalid("This received photo is no longer available."))
    }
}

pub(super) fn normalize(data: Bytes, format: ImageFormat) -> Option<Upload> {
    if data.is_empty()
        || data.len() > MAX_INPUT
        || !matches!(format, ImageFormat::Jpeg | ImageFormat::Png)
        || image::guess_format(&data).ok()? != format
    {
        return None;
    }
    let mut limits = Limits::default();
    limits.max_image_width = Some(8192);
    limits.max_image_height = Some(8192);
    limits.max_alloc = Some(96 * 1024 * 1024);
    let mut reader = ImageReader::with_format(Cursor::new(data), format);
    reader.limits(limits);
    let mut decoder = reader.into_decoder().ok()?;
    let (width, height) = decoder.dimensions();
    if u64::from(width) * u64::from(height) > 20_000_000 || decoder.total_bytes() > 80 * 1024 * 1024
    {
        return None;
    }
    let orientation = decoder.orientation().ok()?;
    let mut photo = DynamicImage::from_decoder(decoder).ok()?;
    photo.apply_orientation(orientation);
    let mut photo = visible_pixels(photo);
    if photo.width().max(photo.height()) > 4096 {
        photo = photo.thumbnail(4096, 4096)
    }
    let pixels = jpeg(&photo).ok()?;
    if pixels.len() > MAX_INPUT {
        return None;
    }
    let preview = STANDARD.encode(jpeg(&photo.thumbnail(160, 160)).ok()?);
    Some(Upload {
        summary: GuestUpload {
            id: Uuid::new_v4().to_string(),
            gallery: String::new(),
            preview,
        },
        pixels,
    })
}

impl Host {
    pub(super) fn accept_upload(&mut self, id: &str, mut photo: Upload) -> bool {
        // Check the same grant again after reading and decoding. A revocation
        // or catalog change during an upload must take effect here too.
        self.prune();
        let Some(grant) = self
            .galleries
            .iter()
            .find(|g| g.link.id == id && g.link.upload)
        else {
            return false;
        };
        if self.inbox.len() >= 24
            || self.inbox.iter().map(|p| p.pixels.len()).sum::<usize>() + photo.pixels.len()
                > MAX_BYTES
        {
            return false;
        }
        photo.summary.gallery = grant.link.title.clone();
        self.inbox.push(photo);
        true
    }
}
