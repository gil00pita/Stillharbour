//! Guest snapshots and the password-protected browser view share one loopback listener.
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

mod history;
mod server;
mod uploads;
mod web;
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
    origin: Option<String>,
    album: Option<String>,
    photos: Vec<SharedPhoto>,
    id: String,
    created: Instant,
    images: Vec<Bytes>,
}

const DEFAULT_LOCAL_PORT: u16 = 47831;

#[derive(Clone, PartialEq, Eq)]
pub(super) struct Endpoint {
    origin: String,
    local_port: u16,
}

impl Endpoint {
    pub(super) fn new(origin: String, local_port: Option<u16>) -> Result<Self> {
        Self::web(Some(origin), local_port.unwrap_or(DEFAULT_LOCAL_PORT))
    }

    pub(super) fn web(origin: Option<String>, local_port: u16) -> Result<Self> {
        let origin = match origin {
            Some(value) => checked_origin(&value)?,
            None => format!("http://127.0.0.1:{local_port}"),
        };
        if local_port < 1024 {
            return Err(invalid("Choose a local proxy port from 1024 to 65535."));
        }
        Ok(Self { origin, local_port })
    }
}

#[derive(Default)]
struct Host {
    listening: Option<Endpoint>,
    web: web::Access,
    galleries: Vec<Gallery>,
    inbox: Vec<uploads::Upload>,
    history: history::History,
}

struct Gallery {
    photos: Vec<SharedPhoto>,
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

fn checked_origin(origin: &str) -> Result<String> {
    sharing_origin(origin)
        .map(str::to_owned)
        .ok_or_else(|| invalid("Save a valid HTTPS hostname and port in Settings before sharing."))
}

// Match browser origin serialization without admitting credentials, paths,
// arbitrary schemes or additional privileged ports.
fn sharing_origin(origin: &str) -> Option<&str> {
    let authority = origin.strip_prefix("https://")?;
    let (host, port) = authority.rsplit_once(':').unwrap_or((authority, "443"));
    if !valid_mobile_host(host) || host != host.to_ascii_lowercase() {
        return None;
    }
    if port == "443" {
        return Some(origin.strip_suffix(":443").unwrap_or(origin));
    }
    let number = port.parse::<u16>().ok()?;
    (number >= 1024 && number.to_string() == port).then_some(origin)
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

fn expiry_time(value: &str) -> Result<SystemTime> {
    let millis = value
        .parse::<u64>()
        .map_err(|_| invalid("Check the expiry date."))?;
    if millis.to_string() != value {
        return Err(invalid("Check the expiry date."));
    }
    UNIX_EPOCH
        .checked_add(Duration::from_millis(millis))
        .ok_or_else(|| invalid("Check the expiry date."))
}

fn valid_lifetime(expires: SystemTime, now: SystemTime) -> Result<Duration> {
    let lifetime = expires
        .duration_since(now)
        .map_err(|_| invalid("Choose a future expiry date."))?;
    if lifetime.is_zero() || lifetime > Duration::from_secs(366 * 86400) {
        return Err(invalid("Choose an expiry date within one year."));
    }
    Ok(lifetime)
}

impl Sharing {
    pub fn with_history(directory: std::path::PathBuf, catalog: String) -> Self {
        Self {
            draft: Mutex::default(),
            host: Arc::new(Mutex::new(Host {
                history: history::History::open(directory, catalog),
                ..Host::default()
            })),
        }
    }

    pub fn forget_history(&self) -> Result<()> {
        self.host.lock().map_err(busy)?.history.forget()
    }

    pub fn prepare(
        &self,
        library: &Library,
        source: ShareSource,
        origin: Option<String>,
    ) -> Result<ShareDraft> {
        let origin = origin.as_deref().map(checked_origin).transpose()?;
        let mut slot = self.draft.try_lock().map_err(busy)?;
        *slot = None;
        let (album, assets) = library.share_assets(source)?;
        let mut photos = Vec::with_capacity(assets.len());
        let mut images = Vec::new();
        let mut previews = Vec::new();
        let mut total = 0;
        for asset in assets {
            let name = asset.name.clone();
            let photo = visible_pixels(preview(library, asset)?);
            let image = jpeg(&photo)?;
            total += image.len();
            if total > MAX_BYTES {
                return Err(invalid("This gallery is too large. Select fewer photos."));
            }
            let thumbnail = STANDARD.encode(jpeg(&photo.thumbnail(144, 144))?);
            photos.push(SharedPhoto {
                name,
                preview: thumbnail.clone(),
            });
            previews.push(thumbnail);
            images.push(image);
        }
        let id = Uuid::new_v4().to_string();
        *slot = Some(Draft {
            origin: origin.clone(),
            album,
            photos,
            id: id.clone(),
            created: Instant::now(),
            images,
        });
        Ok(ShareDraft {
            id,
            previews,
            origin,
        })
    }

    pub fn discard(&self, id: &str) -> Result<()> {
        let mut slot = self.draft.lock().map_err(busy)?;
        if slot.as_ref().is_some_and(|d| d.id == id) {
            *slot = None;
        }
        Ok(())
    }

    fn listen(&self, host: &mut Host, endpoint: Endpoint) -> Result<()> {
        if let Some(active) = &host.listening {
            if active != &endpoint {
                return Err(AppError::new(
                    ErrorCode::Busy,
                    if host.web.enabled() {
                        format!(
                            "The web server uses local port {}. Turn it off before changing the address or port.",
                            active.local_port
                        )
                    } else if host.galleries.is_empty() {
                        "The previous sharing address is closing. Try again in a moment.".to_owned()
                    } else if active.origin != endpoint.origin {
                        "Active links use a different hostname. Restore the previous address or revoke those links before switching.".to_owned()
                    } else {
                        format!(
                            "Active links use local port {}. Restore that port in Settings or revoke those links before switching ports.",
                            active.local_port
                        )
                    },
                ));
            }
        } else {
            server::start(self.host.clone(), endpoint.clone())?;
            host.listening = Some(endpoint);
        }
        Ok(())
    }

    pub fn publish(
        &self,
        id: &str,
        endpoint: Endpoint,
        title: String,
        days: u32,
        protected: bool,
        access: Option<ShareAccess>,
    ) -> Result<SharedLink> {
        let mut slot = self.draft.try_lock().map_err(busy)?;
        let draft = slot
            .as_ref()
            .filter(|d| d.id == id && d.created.elapsed() < DRAFT_LIFETIME)
            .ok_or_else(|| {
                invalid("This review expired. Reopen sharing to review the photos again.")
            })?;
        if draft.origin.as_ref() != Some(&endpoint.origin) {
            return Err(invalid(
                "The sharing address changed. Reopen sharing to review it again.",
            ));
        }
        let mut host = self.host.lock().map_err(busy)?;
        host.prune();
        let gallery = host.new_gallery(draft, &endpoint.origin, title, days, protected, access)?;
        self.listen(&mut host, endpoint)?;
        let link = gallery.link.clone();
        host.insert(gallery)?;
        *slot = None;
        Ok(link)
    }

    pub fn links(&self, revoke: Option<&str>) -> Result<Vec<SharedLink>> {
        let mut host = self.host.lock().map_err(busy)?;
        host.prune();
        if let Some(id) = revoke {
            // Access ends first, even if the saved record cannot be removed.
            host.galleries.retain(|g| g.link.id != id);
            host.history.remove(id)?;
        }
        Ok(host.listing())
    }

    pub fn contents(&self, id: &str) -> Result<Vec<SharedPhoto>> {
        let mut host = self.host.lock().map_err(busy)?;
        host.prune();
        host.history
            .records()
            .iter()
            .find(|r| r.link.id == id)
            .map(|r| r.photos.clone())
            .ok_or_else(|| invalid("This share was removed. Refresh Shared."))
    }

    pub fn extend(&self, id: &str, expected: &str, expires: &str) -> Result<Vec<SharedLink>> {
        let mut host = self.host.lock().map_err(busy)?;
        host.prune();
        let gallery = host
            .galleries
            .iter_mut()
            .find(|g| g.link.id == id && g.link.expires == expected)
            .ok_or_else(|| {
                invalid("This share changed or ended. Refresh Shared before trying again.")
            })?;
        let next = expiry_time(expires)?;
        let now = SystemTime::now();
        let lifetime = valid_lifetime(next, now)?;
        let extra = next
            .duration_since(gallery.expires)
            .ok()
            .filter(|d| !d.is_zero())
            .ok_or_else(|| invalid("Choose a later expiry date."))?;
        // A wall-clock adjustment must never prolong the existing monotonic
        // authorization by more than the explicitly approved extension.
        gallery.deadline = (gallery.deadline + extra).min(Instant::now() + lifetime);
        gallery.expires = next;
        gallery.link.expires = expires.to_owned();
        let link = gallery.link.clone();
        host.history.update(&link)?;
        Ok(host.listing())
    }

    pub fn stop(&self) {
        *self.draft.lock().unwrap_or_else(|e| e.into_inner()) = None;
        let mut host = self.host.lock().unwrap_or_else(|e| e.into_inner());
        host.galleries.clear();
        host.inbox.clear();
        host.history.unload();
        host.web = web::Access::default();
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
    fn insert(&mut self, gallery: Gallery) -> Result<()> {
        let active: Vec<_> = self.galleries.iter().map(|g| g.link.id.clone()).collect();
        self.history.add(&gallery.link, &gallery.photos, &active)?;
        self.galleries.push(gallery);
        Ok(())
    }

    fn listing(&self) -> Vec<SharedLink> {
        self.history
            .records()
            .iter()
            .map(|record| {
                self.galleries
                    .iter()
                    .find(|g| g.link.id == record.link.id)
                    .map_or(&record.link, |g| &g.link)
                    .clone()
            })
            .collect()
    }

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
            expiry_time(&value)?
        } else {
            now + Duration::from_secs(u64::from(days) * 86400)
        };
        let lifetime = valid_lifetime(expires, now)?;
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
        let id = Uuid::new_v4().to_string();
        let url = format!("{origin}/s/{id}#{}", Uuid::new_v4().simple());
        let link = SharedLink {
            album: draft.album.clone(),
            cover: draft
                .photos
                .first()
                .cloned()
                .ok_or_else(|| invalid("Review at least one photo."))?,
            id,
            title: title.into(),
            count: draft.images.len() as u32,
            password_required: password.is_some(),
            download,
            upload,
            url,
            passcode: protected.then(|| Uuid::new_v4().simple().to_string()[..12].to_owned()),
            expires: expires
                .duration_since(UNIX_EPOCH)
                .map_err(|_| invalid("Check the desktop clock."))?
                .as_millis()
                .to_string(),
            opens: 0,
            last_opened: None,
            active: true,
        };
        Ok(Gallery {
            photos: draft.photos.clone(),
            link,
            images: draft.images.clone(),
            expires,
            deadline: Instant::now() + lifetime,
            password,
            attempts: (Instant::now(), 0),
        })
    }
}
