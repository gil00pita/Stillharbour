//! Password-protected, read-only owner access. Guest links never grant this authority.
use super::{
    Endpoint, Host, Sharing, busy, configured_origin, invalid, jpeg,
    server::{Reply, missing, reply},
    visible_pixels,
};
use crate::{catalog_admission::Admission, viewer_actions};
use base64::{Engine, engine::general_purpose::STANDARD};
use http_body_util::{BodyExt, Limited};
use hyper::{Method, Request, StatusCode, body::Incoming, header};
use ring::{hmac, rand::SystemRandom};
use std::{
    collections::VecDeque,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use stillharbour_core::{
    domain::Result,
    library::{
        Library, THUMBNAIL_POLICY,
        model::{AssetQuery, ThumbnailKey, WebLoginPassword, WebServerStatus},
    },
};
use subtle::ConstantTimeEq;
use tokio::sync::Semaphore;
use uuid::Uuid;

#[cfg(test)]
mod tests;
use zeroize::Zeroizing;

const SESSION_TTL: Duration = Duration::from_secs(30 * 60);
const MAX_PASSWORD: usize = 128;
static PAGE_SLOT: Semaphore = Semaphore::const_new(1);

struct Page {
    images: Vec<Option<String>>,
    next: Option<String>,
}
type ReadPage = Arc<dyn Fn(Option<String>) -> Result<Page> + Send + Sync>;

struct Session {
    token: Zeroizing<String>,
    created: Instant,
    // Native cursors contain private catalog data. Only page numbers go on the wire.
    cursors: VecDeque<(u32, String)>,
}

#[derive(Default)]
pub(super) struct Access {
    verifier: Option<(hmac::Key, hmac::Tag)>,
    attempts: Option<(Instant, u8)>,
    read: Option<ReadPage>,
    sessions: VecDeque<Session>,
}

impl Access {
    pub(super) fn enabled(&self) -> bool {
        self.read.is_some()
    }

    pub(super) fn disable(&mut self) {
        self.read = None;
        self.sessions.clear();
    }

    fn status(&self, endpoint: Option<&Endpoint>) -> WebServerStatus {
        WebServerStatus {
            enabled: self.enabled(),
            password_set: self.verifier.is_some(),
            configured_origin: configured_origin(),
            local_port: endpoint.filter(|_| self.enabled()).map(|e| e.local_port),
        }
    }

    fn login(&mut self, password: &[u8]) -> Reply {
        let Some((key, tag)) = &self.verifier else {
            return missing();
        };
        let attempts = self.attempts.get_or_insert((Instant::now(), 0));
        if attempts.0.elapsed() >= Duration::from_secs(60) {
            *attempts = (Instant::now(), 0);
        }
        if attempts.1 >= 5 {
            return denied(StatusCode::TOO_MANY_REQUESTS);
        }
        if hmac::verify(key, password, tag.as_ref()).is_err() {
            attempts.1 += 1;
            return denied(StatusCode::UNAUTHORIZED);
        }
        self.attempts = None;
        let token = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
        if self.sessions.len() >= 4 {
            self.sessions.pop_front();
        }
        let response = reply(StatusCode::OK, "text/plain", token.clone());
        self.sessions.push_back(Session {
            token: Zeroizing::new(token),
            created: Instant::now(),
            cursors: VecDeque::new(),
        });
        response
    }

    fn session(&mut self, token: &[u8]) -> Option<usize> {
        self.sessions.retain(|s| s.created.elapsed() < SESSION_TTL);
        self.sessions
            .iter()
            .position(|s| bool::from(s.token.as_bytes().ct_eq(token)))
    }
}

impl Sharing {
    pub fn web_status(&self) -> Result<WebServerStatus> {
        let host = self.host.lock().map_err(busy)?;
        Ok(host.web.status(host.listening.as_ref()))
    }

    pub fn set_web_password(&self, login: WebLoginPassword) -> Result<WebServerStatus> {
        let password = Zeroizing::new(login.password);
        if password.chars().count() < 12
            || password.len() > MAX_PASSWORD
            || password.trim().is_empty()
            || password.chars().any(char::is_control)
        {
            return Err(invalid(
                "Use at least 12 characters and at most 128 bytes for the login password.",
            ));
        }
        let key = hmac::Key::generate(hmac::HMAC_SHA256, &SystemRandom::new())
            .map_err(|_| invalid("Could not protect the web login."))?;
        let tag = hmac::sign(&key, password.as_bytes());
        let mut host = self.host.lock().map_err(busy)?;
        host.web.verifier = Some((key, tag));
        host.web.attempts = None;
        host.web.sessions.clear();
        Ok(host.web.status(host.listening.as_ref()))
    }

    pub fn enable_web(
        &self,
        endpoint: Endpoint,
        library: &Arc<Library>,
        admission: Arc<Admission>,
    ) -> Result<WebServerStatus> {
        let weak = Arc::downgrade(library);
        self.start_web(
            endpoint,
            Arc::new(move |cursor| {
                let _guard = admission.enter()?;
                let library = weak
                    .upgrade()
                    .ok_or_else(|| invalid("The library is closed."))?;
                cached_page(&library, cursor)
            }),
        )
    }

    fn start_web(&self, endpoint: Endpoint, read: ReadPage) -> Result<WebServerStatus> {
        let mut host = self.host.lock().map_err(busy)?;
        if host.web.verifier.is_none() {
            return Err(invalid(
                "Set a login password before enabling the web server.",
            ));
        }
        self.listen(&mut host, endpoint)?;
        host.web.read = Some(read);
        Ok(host.web.status(host.listening.as_ref()))
    }

    pub fn disable_web(&self) -> Result<WebServerStatus> {
        let mut host = self.host.lock().map_err(busy)?;
        host.web.disable();
        Ok(host.web.status(host.listening.as_ref()))
    }
}

fn cached_page(library: &Library, cursor: Option<String>) -> Result<Page> {
    let page = library.query(AssetQuery::default(), cursor, 12)?;
    let mut images = Vec::with_capacity(page.assets.len());
    for asset in page.assets {
        let mut image = None;
        for edge in [512, 256, 1024, 2048] {
            let key = ThumbnailKey {
                asset_id: asset.id.clone(),
                revision: asset.revision.clone(),
                edge,
            };
            let Some(bytes) = library.try_cached_thumbnail(key, THUMBNAIL_POLICY)? else {
                continue;
            };
            let turns = asset.rotation.as_ref().map_or(0, |r| r.turns);
            let pixels = visible_pixels(viewer_actions::decode(&bytes, edge, turns)?);
            let pixels = if edge > 512 {
                pixels.thumbnail(512, 512)
            } else {
                pixels
            };
            image = Some(STANDARD.encode(jpeg(&pixels)?));
            break;
        }
        images.push(image);
    }
    Ok(Page {
        images,
        next: page.next_cursor,
    })
}

fn denied(status: StatusCode) -> Reply {
    reply(status, "text/plain", "Web access unavailable")
}

fn active<'a>(
    host: &'a Mutex<Host>,
    endpoint: &Endpoint,
) -> Option<std::sync::MutexGuard<'a, Host>> {
    let state = host.lock().ok()?;
    (state.web.enabled() && state.listening.as_ref() == Some(endpoint)).then_some(state)
}

pub(super) async fn handle(
    req: Request<Incoming>,
    host: Arc<Mutex<Host>>,
    endpoint: &Endpoint,
) -> Reply {
    if active(&host, endpoint).is_none() || req.headers().contains_key(header::CONTENT_ENCODING) {
        return missing();
    }
    let headers = req.headers();
    // The trusted reverse proxy must replace, not append, this header.
    if headers.get_all("x-forwarded-proto").iter().count() != 1
        || headers["x-forwarded-proto"] != "https"
    {
        return missing();
    }
    let path = req.uri().path();
    if req.method() == Method::POST {
        if headers.get_all(header::ORIGIN).iter().count() != 1 {
            return missing();
        }
        if path == "/online/login" {
            let length = headers
                .get(header::CONTENT_LENGTH)
                .and_then(|v| v.to_str().ok())
                .and_then(|v| v.parse::<usize>().ok());
            if !matches!(length, Some(1..=MAX_PASSWORD)) {
                return denied(StatusCode::PAYLOAD_TOO_LARGE);
            }
            let Ok(data) = Limited::new(req.into_body(), MAX_PASSWORD).collect().await else {
                return missing();
            };
            let password = Zeroizing::new(data.to_bytes().to_vec());
            let Some(mut state) = active(&host, endpoint) else {
                return missing();
            };
            return state.web.login(&password);
        }
    }
    if headers
        .get(header::CONTENT_LENGTH)
        .is_some_and(|v| v != "0")
    {
        return missing();
    }
    match (req.method(), path) {
        (&Method::GET, "/") => {
            return reply(
                StatusCode::OK,
                "text/html; charset=utf-8",
                include_str!("online.html"),
            );
        }
        (&Method::GET, "/online/app.js") => {
            return reply(StatusCode::OK, "text/javascript", include_str!("online.js"));
        }
        (&Method::GET, "/online/app.css") => {
            return reply(StatusCode::OK, "text/css", include_str!("online.css"));
        }
        (&Method::GET, "/online/logo.svg") => {
            return reply(
                StatusCode::OK,
                "image/svg+xml",
                include_str!("../../../assets/branding/stillharbour-logo.svg"),
            );
        }
        _ => {}
    }
    let Some(token) = headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.as_bytes().strip_prefix(b"Bearer "))
        .filter(|t| t.len() == 64)
    else {
        return denied(StatusCode::UNAUTHORIZED);
    };
    let (reader, cursor, number, previous) = {
        let Some(mut state) = active(&host, endpoint) else {
            return missing();
        };
        let Some(index) = state.web.session(token) else {
            return denied(StatusCode::UNAUTHORIZED);
        };
        if req.method() == Method::POST && path == "/online/logout" {
            state.web.sessions.remove(index);
            return reply(StatusCode::NO_CONTENT, "text/plain", "");
        }
        if req.method() != Method::GET {
            return missing();
        }
        if path == "/online/session" {
            return reply(StatusCode::NO_CONTENT, "text/plain", "");
        }
        let Some(number) = path
            .strip_prefix("/online/page/")
            .and_then(|v| v.parse::<u32>().ok())
            .filter(|n| *n < u32::MAX)
        else {
            return missing();
        };
        let cursor = if number == 0 {
            None
        } else {
            let Some((_, value)) = state.web.sessions[index]
                .cursors
                .iter()
                .find(|(n, _)| *n == number)
            else {
                return missing();
            };
            Some(value.clone())
        };
        let Some(reader) = state.web.read.clone() else {
            return missing();
        };
        let previous = number == 1
            || state.web.sessions[index]
                .cursors
                .iter()
                .any(|(n, _)| *n + 1 == number);
        (reader, cursor, number, previous)
    };
    let Ok(slot) = PAGE_SLOT.try_acquire() else {
        return denied(StatusCode::TOO_MANY_REQUESTS);
    };
    let Ok(Ok((body, next))) = tokio::task::spawn_blocking(move || {
        let _slot = slot;
        let page = reader(cursor)?;
        #[derive(serde::Serialize)]
        struct Response {
            images: Vec<Option<String>>,
            more: bool,
            previous: bool,
        }
        let body = serde_json::to_vec(&Response {
            images: page.images,
            more: page.next.is_some(),
            previous,
        })
        .map_err(|_| invalid("Could not prepare the browser previews."))?;
        Result::Ok((body, page.next))
    })
    .await
    else {
        return denied(StatusCode::SERVICE_UNAVAILABLE);
    };
    // A logout, password change or desktop stop while decoding wins.
    let Some(mut state) = active(&host, endpoint) else {
        return missing();
    };
    let Some(index) = state.web.session(token) else {
        return denied(StatusCode::UNAUTHORIZED);
    };
    let cursors = &mut state.web.sessions[index].cursors;
    cursors.retain(|(n, _)| *n <= number);
    if let Some(next) = next {
        if cursors.len() >= 128 {
            cursors.pop_front();
        }
        cursors.push_back((number + 1, next));
    }
    drop(state);
    reply(StatusCode::OK, "application/json", body)
}
