//! Session-only galleries with a separate, private inbox. The HTTP adapter never receives a Library.
use crate::viewer_actions;
use base64::{Engine, engine::general_purpose::STANDARD};
use hyper::body::Bytes;
use image::{DynamicImage, codecs::jpeg::JpegEncoder};
use std::{
    sync::{Arc, Mutex},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use stillharbour_core::{
    contract::valid_mobile_host,
    domain::{AppError, ErrorCode, Result},
    library::{Library, THUMBNAIL_POLICY, model::*},
};
use uuid::Uuid;

mod server;
mod uploads;
use ring::{hmac, rand::SystemRandom};
use zeroize::Zeroizing;

const MAX_BYTES: usize = 48 * 1024 * 1024;
const DRAFT_LIFETIME: Duration = Duration::from_secs(600);

#[derive(Default)]
pub struct Sharing {
    draft: Mutex<Option<Draft>>,
    host: Arc<Mutex<Host>>,
}

struct Draft {
    id: String,
    created: Instant,
    images: Vec<Bytes>,
}

#[derive(Default)]
struct Host {
    running: bool,
    galleries: Vec<Gallery>,
    inbox: Vec<uploads::Upload>,
}

struct Gallery {
    link: SharedLink,
    images: Vec<Bytes>,
    expires: SystemTime,
    deadline: Instant,
    password: Option<(hmac::Key, hmac::Tag)>,
    attempts: (Instant, u8),
}

fn invalid(message: &str) -> AppError {
    AppError::new(ErrorCode::InvalidInput, message)
}
fn busy<T>(_: T) -> AppError {
    AppError::new(ErrorCode::Busy, "Sharing is busy. Try again.")
}

fn configured_origin() -> Option<String> {
    let origin = std::env::var("STILLHARBOUR_SHARING_ORIGIN").ok()?;
    valid_origin(&origin).then_some(origin)
}
fn valid_origin(origin: &str) -> bool {
    let Some((host, port)) = origin
        .strip_prefix("https://")
        .and_then(|s| s.rsplit_once(':'))
    else {
        return false;
    };
    valid_mobile_host(host)
        && host == host.to_ascii_lowercase()
        && port
            .parse::<u16>()
            .is_ok_and(|p| p >= 1024 && p.to_string() == port)
}

fn visible_pixels(image: DynamicImage) -> DynamicImage {
    // Dropping alpha directly would disclose the hidden RGB of transparent pixels.
    if !image.color().has_alpha() {
        return DynamicImage::ImageRgb8(image.into_rgb8());
    }
    let rgba = image.into_rgba8();
    DynamicImage::ImageRgb8(image::RgbImage::from_fn(
        rgba.width(),
        rgba.height(),
        |x, y| {
            let [r, g, b, a] = rgba.get_pixel(x, y).0;
            image::Rgb(
                [r, g, b].map(|channel| ((u16::from(channel) * u16::from(a) + 127) / 255) as u8),
            )
        },
    ))
}

fn jpeg(image: &DynamicImage) -> Result<Bytes> {
    let mut data = Vec::new();
    // Re-encode RGB pixels only. Never send the cached file or its ancillary chunks.
    JpegEncoder::new_with_quality(&mut data, 86)
        .encode_image(image)
        .map_err(|_| invalid("Could not prepare a photo preview."))?;
    Ok(data.into())
}

fn preview(library: &Library, asset: AssetSummary) -> Result<DynamicImage> {
    for edge in [2048, 1024, 512, 256] {
        let key = ThumbnailKey {
            asset_id: asset.id.clone(),
            revision: asset.revision.clone(),
            edge,
        };
        if let Some(bytes) = library.try_cached_thumbnail(key, THUMBNAIL_POLICY)? {
            return viewer_actions::decode(&bytes, edge, asset.rotation.map_or(0, |r| r.turns));
        }
    }
    Err(invalid(
        "A photo has no cached preview. Open the photos in the library first, then try again.",
    ))
}

impl Sharing {
    pub fn prepare(&self, library: &Library, source: ShareSource) -> Result<ShareDraft> {
        let mut slot = self.draft.try_lock().map_err(busy)?;
        *slot = None;
        let assets = library.share_assets(source)?;
        let mut images = Vec::new();
        let mut previews = Vec::new();
        let mut total = 0;
        for asset in assets {
            let photo = visible_pixels(preview(library, asset)?);
            let image = jpeg(&photo)?;
            total += image.len();
            if total > MAX_BYTES {
                return Err(invalid("This gallery is too large. Select fewer photos."));
            }
            previews.push(STANDARD.encode(jpeg(&photo.thumbnail(144, 144))?));
            images.push(image);
        }
        let id = Uuid::new_v4().to_string();
        *slot = Some(Draft {
            id: id.clone(),
            created: Instant::now(),
            images,
        });
        Ok(ShareDraft {
            id,
            previews,
            origin: configured_origin(),
        })
    }

    pub fn discard(&self, id: &str) -> Result<()> {
        let mut slot = self.draft.lock().map_err(busy)?;
        if slot.as_ref().is_some_and(|d| d.id == id) {
            *slot = None;
        }
        Ok(())
    }

    pub fn publish(
        &self,
        id: &str,
        origin: String,
        title: String,
        days: u32,
        protected: bool,
        access: Option<ShareAccess>,
    ) -> Result<SharedLink> {
        if configured_origin().as_ref() != Some(&origin) {
            return Err(invalid(
                "Configure a matching HTTPS sharing host before creating links.",
            ));
        }
        let mut slot = self.draft.try_lock().map_err(busy)?;
        let draft = slot
            .as_ref()
            .filter(|d| d.id == id && d.created.elapsed() < DRAFT_LIFETIME)
            .ok_or_else(|| {
                invalid("This review expired. Reopen sharing to review the photos again.")
            })?;
        let mut host = self.host.lock().map_err(busy)?;
        host.prune();
        let gallery = host.new_gallery(draft, &origin, title, days, protected, access)?;
        if !host.running {
            server::start(self.host.clone(), origin)?;
            host.running = true;
        }
        let link = gallery.link.clone();
        host.galleries.push(gallery);
        *slot = None;
        Ok(link)
    }

    pub fn links(&self, revoke: Option<&str>) -> Result<Vec<SharedLink>> {
        let mut host = self.host.lock().map_err(busy)?;
        host.prune();
        host.galleries
            .retain(|g| Some(g.link.id.as_str()) != revoke);
        Ok(host.galleries.iter().map(|g| g.link.clone()).collect())
    }

    pub fn stop(&self) {
        *self.draft.lock().unwrap_or_else(|e| e.into_inner()) = None;
        let mut host = self.host.lock().unwrap_or_else(|e| e.into_inner());
        host.galleries.clear();
        host.inbox.clear();
    }
}

#[test]
fn sharing_does_not_reveal_transparent_pixels() {
    let source = image::RgbaImage::from_pixel(8, 8, image::Rgba([255, 0, 0, 0]));
    let encoded = jpeg(&visible_pixels(DynamicImage::ImageRgba8(source))).unwrap();
    let decoded = image::load_from_memory(&encoded).unwrap().to_rgb8();
    assert!(decoded.pixels().all(|pixel| pixel.0 == [0, 0, 0]));
}

impl Host {
    fn prune(&mut self) {
        self.galleries
            .retain(|g| g.deadline > Instant::now() && g.expires > SystemTime::now());
    }

    fn new_gallery(
        &self,
        draft: &Draft,
        origin: &str,
        title: String,
        days: u32,
        protected: bool,
        access: Option<ShareAccess>,
    ) -> Result<Gallery> {
        let ShareAccess {
            password,
            expires,
            download,
            upload,
        } = access.unwrap_or(ShareAccess {
            password: None,
            expires: None,
            download: false,
            upload: false,
        });
        let password = password.map(Zeroizing::new);
        let title = title.trim();
        if title.is_empty()
            || title.len() > 240
            || title.chars().any(char::is_control)
            || !matches!(days, 1 | 7 | 30)
        {
            return Err(invalid("Check the gallery title and expiry."));
        }
        if self.galleries.len() >= 8
            || self
                .galleries
                .iter()
                .flat_map(|g| &g.images)
                .chain(&draft.images)
                .map(Bytes::len)
                .sum::<usize>()
                > MAX_BYTES * 3
        {
            return Err(invalid(
                "Revoke a link or select fewer photos to free sharing space.",
            ));
        }
        let now = SystemTime::now();
        let expires = if let Some(value) = expires {
            let millis = value
                .parse::<u64>()
                .map_err(|_| invalid("Check the expiry date."))?;
            UNIX_EPOCH
                .checked_add(Duration::from_millis(millis))
                .ok_or_else(|| invalid("Check the expiry date."))?
        } else {
            now + Duration::from_secs(u64::from(days) * 86400)
        };
        let lifetime = expires
            .duration_since(now)
            .map_err(|_| invalid("Choose a future expiry date."))?;
        if lifetime.is_zero() || lifetime > Duration::from_secs(366 * 86400) {
            return Err(invalid("Choose an expiry date within one year."));
        }
        // A per-link random key and tag live only until the grant expires.
        // Never return a sender-chosen password to the desktop or a recipient.
        let password = if let Some(value) = password {
            if protected
                || value.chars().count() < 8
                || value.len() > 128
                || value.trim().is_empty()
                || value.chars().any(char::is_control)
            {
                return Err(invalid(
                    "Use a password of at least 8 characters and at most 128 bytes.",
                ));
            }
            let key = hmac::Key::generate(hmac::HMAC_SHA256, &SystemRandom::new())
                .map_err(|_| invalid("Could not protect this gallery."))?;
            let tag = hmac::sign(&key, value.as_bytes());
            Some((key, tag))
        } else {
            None
        };
        let link = SharedLink {
            id: Uuid::new_v4().to_string(),
            title: title.into(),
            count: draft.images.len() as u32,
            password_required: password.is_some(),
            download,
            upload,
            url: format!("{origin}/s/#{}", Uuid::new_v4().simple()),
            passcode: protected.then(|| Uuid::new_v4().simple().to_string()[..12].to_owned()),
            expires: expires
                .duration_since(UNIX_EPOCH)
                .map_err(|_| invalid("Check the desktop clock."))?
                .as_millis()
                .to_string(),
        };
        Ok(Gallery {
            link,
            images: draft.images.clone(),
            expires,
            deadline: Instant::now() + lifetime,
            password,
            attempts: (Instant::now(), 0),
        })
    }
}
