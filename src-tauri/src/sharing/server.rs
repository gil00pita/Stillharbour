//! Guest links require the HTTPS proxy. The owner can also sign in on IPv4 loopback.
use super::{Endpoint, Gallery, Host, busy, uploads, web};
use base64::{Engine, engine::general_purpose::STANDARD};
use http_body_util::Full;
use http_body_util::{BodyExt, Limited};
use hyper::body::Incoming;
use hyper::{
    Method, Request, Response, StatusCode, body::Bytes, header, server::conn::http1,
    service::service_fn,
};
use hyper_util::rt::TokioIo;
use image::ImageFormat;
use std::time::Instant;
use std::{
    convert::Infallible,
    sync::{Arc, Mutex},
    time::Duration,
};
use stillharbour_core::domain::{AppError, ErrorCode, Result};
use subtle::ConstantTimeEq;
use tokio::{net::TcpListener, sync::Semaphore, time::timeout};

pub(super) type Reply = Response<Full<Bytes>>;

pub(super) fn start(host: Arc<Mutex<Host>>, endpoint: Endpoint) -> Result<()> {
    let port = endpoint.local_port;
    let listener = std::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, port))
        .and_then(|socket| {
            socket.set_nonblocking(true)?;
            TcpListener::from_std(socket)
        })
        .map_err(|_| {
            AppError::new(
                ErrorCode::Io,
                format!("Could not listen on 127.0.0.1:{port}. Check whether the port is in use or change the local proxy port in Settings."),
            )
        })?;
    tauri::async_runtime::spawn(serve(listener, host, endpoint));
    Ok(())
}

async fn serve(listener: TcpListener, host: Arc<Mutex<Host>>, endpoint: Endpoint) {
    let slots = Arc::new(Semaphore::new(8));
    let uploads = Arc::new(Semaphore::new(1));
    loop {
        {
            let Ok(mut state) = host.lock() else { return };
            state.prune();
            if state.galleries.is_empty() && !state.web.enabled() {
                drop(listener);
                state.listening = None;
                return;
            }
        }
        let Ok(accepted) = timeout(Duration::from_secs(1), listener.accept()).await else {
            continue;
        };
        let Ok((socket, _)) = accepted else {
            if let Ok(mut state) = host.lock() {
                drop(listener);
                state.galleries.clear();
                state.web.disable();
                state.listening = None;
            }
            return;
        };
        let Ok(slot) = slots.clone().try_acquire_owned() else {
            continue;
        };
        let uploads = uploads.clone();
        let host = host.clone();
        let endpoint = endpoint.clone();
        tokio::spawn(async move {
            let _slot = slot;
            let service = service_fn(move |req| {
                let (host, endpoint, uploads) = (host.clone(), endpoint.clone(), uploads.clone());
                async move {
                    let path = req.uri().path();
                    let response = if path == "/" || path.starts_with("/online/") {
                        if valid_web_request(&req, &endpoint) {
                            web::handle(req, host, &endpoint).await
                        } else {
                            missing()
                        }
                    } else if req.method() == Method::POST {
                        receive(req, host, &endpoint, uploads).await
                    } else {
                        route(&req, &host, &endpoint).unwrap_or_else(|_| missing())
                    };
                    Ok::<_, Infallible>(response)
                }
            });
            let _ = timeout(
                Duration::from_secs(15),
                http1::Builder::new()
                    .keep_alive(false)
                    .max_buf_size(8192)
                    .serve_connection(TokioIo::new(socket), service),
            )
            .await;
        });
    }
}

pub(super) fn reply(status: StatusCode, mime: &'static str, data: impl Into<Bytes>) -> Reply {
    Response::builder().status(status)
        .header(header::CONTENT_TYPE, mime)
        .header(header::CACHE_CONTROL,"private, no-store")
        .header("X-Robots-Tag","noindex, nofollow, noarchive")
        .header("Referrer-Policy","no-referrer")
        .header("X-Content-Type-Options","nosniff")
        .header("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        .body(Full::new(data.into())).expect("constant response headers")
}
pub(super) fn missing() -> Reply {
    reply(StatusCode::NOT_FOUND, "text/plain", "Gallery unavailable")
}

fn valid_web_request<B>(req: &Request<B>, endpoint: &Endpoint) -> bool {
    let headers = req.headers();
    if headers.contains_key("x-forwarded-proto") {
        // The proxy must replace this header with the actual client scheme.
        return headers.get_all("x-forwarded-proto").iter().count() == 1
            && headers["x-forwarded-proto"] == "https"
            && valid_request(req, &endpoint.origin);
    }
    // Only a direct connection to the local listener can use plain HTTP.
    if [
        "forwarded",
        "x-forwarded-for",
        "x-forwarded-host",
        "x-real-ip",
        "via",
    ]
    .iter()
    .any(|name| headers.contains_key(*name))
    {
        return false;
    }
    ["127.0.0.1", "localhost"].iter().any(|host| {
        let authority = format!("{host}:{}", endpoint.local_port);
        valid_headers(req, &format!("http://{authority}"), &authority)
    })
}

fn valid_request<B>(req: &Request<B>, origin: &str) -> bool {
    origin
        .strip_prefix("https://")
        .is_some_and(|authority| valid_headers(req, origin, authority))
}

fn valid_headers<B>(req: &Request<B>, origin: &str, authority: &str) -> bool {
    let headers = req.headers();
    req.uri().authority().is_none()
        && req.uri().query().is_none()
        && headers.get_all(header::HOST).iter().count() == 1
        && headers[header::HOST].to_str().is_ok_and(|host| {
            host == authority
                || (!authority.contains(':') && host.strip_suffix(":443") == Some(authority))
        })
        && headers.get_all(header::ORIGIN).iter().all(|v| v == origin)
        && !headers.contains_key(header::TRANSFER_ENCODING)
        && headers.get_all(header::CONTENT_LENGTH).iter().count() <= 1
        && headers.get_all(header::AUTHORIZATION).iter().count() <= 1
        && headers.get_all("x-gallery-code").iter().count() <= 1
        && headers.get_all("x-gallery-id").iter().count() <= 1
}

fn authorize<'a>(
    headers: &hyper::HeaderMap,
    state: &'a mut Host,
    endpoint: &Endpoint,
) -> std::result::Result<&'a mut Gallery, StatusCode> {
    // A connection accepted just before shutdown may outlive its listener.
    if state
        .listening
        .as_ref()
        .is_some_and(|active| active != endpoint)
    {
        return Err(StatusCode::NOT_FOUND);
    }
    let token = headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer "))
        .filter(|s| s.len() == 32)
        .ok_or(StatusCode::NOT_FOUND)?;
    state.prune();
    let gallery = state
        .galleries
        .iter_mut()
        .find(|g| {
            g.link
                .url
                .split_once('#')
                .is_some_and(|(_, secret)| bool::from(secret.as_bytes().ct_eq(token.as_bytes())))
        })
        .ok_or(StatusCode::NOT_FOUND)?;
    if headers
        .get("x-gallery-id")
        .is_some_and(|id| id.as_bytes() != gallery.link.id.as_bytes())
    {
        return Err(StatusCode::NOT_FOUND);
    }
    if gallery.password.is_none() && gallery.link.passcode.is_none() {
        return Ok(gallery);
    }
    let supplied = headers
        .get("x-gallery-code")
        .ok_or(StatusCode::UNAUTHORIZED)?;
    if gallery.attempts.0.elapsed() >= Duration::from_secs(30) {
        gallery.attempts = (Instant::now(), 0)
    }
    if gallery.attempts.1 >= 8 {
        return Err(StatusCode::TOO_MANY_REQUESTS);
    }
    // New clients encode arbitrary UTF-8. Previously issued passcodes use ASCII.
    let value = if let Some(encoded) = supplied.as_bytes().strip_prefix(b"utf8.") {
        if encoded.len() > 172 {
            return Err(StatusCode::UNAUTHORIZED);
        }
        STANDARD
            .decode(encoded)
            .map_err(|_| StatusCode::UNAUTHORIZED)?
    } else {
        supplied.as_bytes().to_vec()
    };
    let value = zeroize::Zeroizing::new(value);
    let valid = if let Some((key, tag)) = &gallery.password {
        ring::hmac::verify(key, &value, tag.as_ref()).is_ok()
    } else {
        gallery
            .link
            .passcode
            .as_ref()
            .is_some_and(|code| bool::from(code.as_bytes().ct_eq(&value)))
    };
    if !valid {
        gallery.attempts.1 += 1;
        return Err(StatusCode::UNAUTHORIZED);
    }
    Ok(gallery)
}

fn denied(status: StatusCode) -> Reply {
    reply(status, "text/plain", "Gallery unavailable")
}

fn route<B>(request: &Request<B>, host: &Mutex<Host>, endpoint: &Endpoint) -> Result<Reply> {
    let headers = request.headers();
    if request.method() != Method::GET
        || !valid_request(request, &endpoint.origin)
        || headers
            .get(header::CONTENT_LENGTH)
            .is_some_and(|v| v != "0")
    {
        return Ok(missing());
    }
    let path = request.uri().path();
    let ok = StatusCode::OK;
    match path {
        _ if matches!(path, "/s" | "/s/" | "/s/index.html")
            || path.strip_prefix("/s/").is_some_and(|id| {
                uuid::Uuid::try_parse(id).is_ok_and(|uuid| uuid.to_string() == id)
            }) =>
        {
            return Ok(reply(
                ok,
                "text/html; charset=utf-8",
                include_str!("gallery.html"),
            ));
        }
        "/s/gallery.js" => return Ok(reply(ok, "text/javascript", include_str!("gallery.js"))),
        "/s/gallery.css" => return Ok(reply(ok, "text/css", include_str!("gallery.css"))),
        "/s/logo.svg" => {
            return Ok(reply(
                ok,
                "image/svg+xml",
                include_str!("../../../assets/branding/stillharbour-logo.svg"),
            ));
        }
        "/s/ready" => return Ok(reply(StatusCode::NO_CONTENT, "text/plain", "")),
        _ => {}
    }
    let mut state = host.lock().map_err(busy)?;
    let id = match authorize(headers, &mut state, endpoint) {
        Ok(g) => g.link.id.clone(),
        Err(status) => return Ok(denied(status)),
    };
    let Host {
        galleries, history, ..
    } = &mut *state;
    let Some(gallery) = galleries.iter_mut().find(|g| g.link.id == id) else {
        return Ok(missing());
    };
    // The guest page marks its periodic expiry checks so they don't count as visits.
    if path == "/s/gallery" && !headers.contains_key("x-gallery-recheck") {
        gallery.link.opens = gallery.link.opens.saturating_add(1);
        gallery.link.last_opened = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .ok()
            .map(|time| time.as_millis().to_string());
        // A failed save must not block an authorized guest.
        let _ = history.update(&gallery.link);
    }
    let link = &gallery.link;
    if path == "/s/gallery" {
        let data = serde_json::json!({"title":link.title,"count":gallery.images.len(),
            "expires":link.expires,"download":link.download,"upload":link.upload});
        return Ok(reply(ok, "application/json", data.to_string()));
    }
    let download = path.starts_with("/s/download/");
    if download && !link.download {
        return Ok(denied(StatusCode::FORBIDDEN));
    }
    let Some(index) = path
        .strip_prefix(if download {
            "/s/download/"
        } else {
            "/s/photo/"
        })
        .and_then(|n| n.parse::<usize>().ok())
    else {
        return Ok(missing());
    };
    let Some(photo) = gallery.images.get(index) else {
        return Ok(missing());
    };
    let mut response = reply(ok, "image/jpeg", photo.clone());
    if download {
        response.headers_mut().insert(
            header::CONTENT_DISPOSITION,
            format!("attachment; filename=\"photo-{}.jpg\"", index + 1)
                .parse()
                .expect("numeric attachment name"),
        );
    }
    Ok(response)
}

async fn receive(
    req: Request<Incoming>,
    host: Arc<Mutex<Host>>,
    endpoint: &Endpoint,
    slots: Arc<Semaphore>,
) -> Reply {
    let headers = req.headers();
    if !valid_request(&req, &endpoint.origin)
        || req.uri().path() != "/s/upload"
        || headers.get_all(header::ORIGIN).iter().count() != 1
        || headers.contains_key(header::CONTENT_ENCODING)
    {
        return missing();
    }
    let id = {
        let Ok(mut state) = host.lock() else {
            return missing();
        };
        match authorize(headers, &mut state, endpoint) {
            Ok(g) if g.link.upload => g.link.id.clone(),
            Ok(_) => return denied(StatusCode::FORBIDDEN),
            Err(status) => return denied(status),
        }
    };
    let format = match headers.get(header::CONTENT_TYPE).map(|v| v.as_bytes()) {
        Some(b"image/jpeg") => ImageFormat::Jpeg,
        Some(b"image/png") => ImageFormat::Png,
        _ => return denied(StatusCode::UNSUPPORTED_MEDIA_TYPE),
    };
    let Some(length) = headers
        .get(header::CONTENT_LENGTH)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse::<usize>().ok())
        .filter(|n| (1..=uploads::MAX_INPUT).contains(n))
    else {
        return denied(StatusCode::PAYLOAD_TOO_LARGE);
    };
    let Ok(slot) = slots.try_acquire_owned() else {
        return denied(StatusCode::TOO_MANY_REQUESTS);
    };
    let Ok(data) = Limited::new(req.into_body(), length).collect().await else {
        return missing();
    };
    let bytes = data.to_bytes();
    if bytes.len() != length {
        return missing();
    }
    let Ok(Some(photo)) = tokio::task::spawn_blocking(move || {
        let _guard = slot;
        uploads::normalize(bytes, format)
    })
    .await
    else {
        return denied(StatusCode::UNPROCESSABLE_ENTITY);
    };
    let Ok(mut state) = host.lock() else {
        return missing();
    };
    if state.accept_upload(&id, photo) {
        reply(StatusCode::CREATED, "text/plain", "Received")
    } else {
        denied(StatusCode::CONFLICT)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sharing::{Draft, Sharing, sharing_origin};
    use std::time::Instant;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    const ORIGIN: &str = "https://photos.example:8443";
    fn endpoint() -> Endpoint {
        Endpoint::new(ORIGIN.into(), None).unwrap()
    }

    fn draft() -> Draft {
        Draft {
            origin: Some("https://photos.example".into()),
            album: Some("Private album".into()),
            photos: vec![super::super::SharedPhoto {
                name: "Private photo.jpg".into(),
                preview: "owner".into(),
            }],
            id: "review".into(),
            created: Instant::now(),
            images: vec![Bytes::from_static(b"approved pixels")],
        }
    }

    #[test]
    fn sharing_normalizes_default_https_and_keeps_the_proxy_scoped_to_that_origin() {
        const CLEAN: &str = "https://photos.example";
        assert_eq!(sharing_origin(CLEAN), Some(CLEAN));
        assert_eq!(sharing_origin("https://photos.example:443"), Some(CLEAN));
        assert_eq!(sharing_origin(ORIGIN), Some(ORIGIN));
        for invalid in [
            "http://photos.example",
            "http://photos.example:80",
            "http://photos.example:8443",
            "https://photos.example:80",
            "https://photos.example:0443",
            "https://photos.example:443:443",
            "https://photos.example:65536",
            "https://photos.example:",
            "https://photos.example:8443/path",
            "https://photos.example?private",
            "https://a@photos.example:8443",
            "https://photos.example#secret",
        ] {
            assert!(sharing_origin(invalid).is_none());
            assert!(Endpoint::new(invalid.into(), None).is_err());
        }

        let request = |host: &str, origin: &str| {
            Request::get("/s/ready")
                .header("Host", host)
                .header("Origin", origin)
                .body(())
                .unwrap()
        };
        for host in ["photos.example", "photos.example:443"] {
            assert!(valid_request(&request(host, CLEAN), CLEAN));
            assert!(!valid_request(&request(host, ORIGIN), CLEAN));
            assert!(!valid_request(&request(host, ORIGIN), ORIGIN));
        }
        for host in ["other.example", "photos.example:80", "photos.example:8443"] {
            assert!(!valid_request(&request(host, CLEAN), CLEAN));
        }
        let gallery = Sharing::default()
            .host
            .lock()
            .unwrap()
            .new_gallery(&draft(), CLEAN, "Reviewed".into(), 7, true, None)
            .unwrap();
        assert!(gallery.link.url.starts_with("https://photos.example/s/"));
    }

    #[test]
    fn sharing_checks_scope_code_expiry_and_revocation_for_every_request() {
        let sharing = Sharing::default();
        let host = &sharing.host;
        let make = |days| {
            host.lock()
                .unwrap()
                .new_gallery(&draft(), ORIGIN, "Reviewed".into(), days, true, None)
        };
        assert!(make(0).is_err());
        let gallery = make(7).unwrap();
        let link = gallery.link.clone();
        let token = link.url.split_once('#').unwrap().1;
        let code = link.passcode.as_deref().unwrap();
        let request = |path: &str, secret: &str, key: &str| {
            Request::get(path)
                .header("Host", "photos.example:8443")
                .header("Authorization", format!("Bearer {secret}"))
                .header("X-Gallery-Code", key)
                .body(())
                .unwrap()
        };
        let check = |req| route(&req, host, &endpoint()).unwrap().status();
        let sibling = make(7).unwrap();
        let path = format!("/s/{}", link.id);
        assert!(link.url.starts_with(&format!("{ORIGIN}{path}#")));
        assert_ne!(
            link.url.split('#').next(),
            sibling.link.url.split('#').next()
        );
        let mut wrong_gallery = request("/s/gallery", token, code);
        wrong_gallery
            .headers_mut()
            .insert("x-gallery-id", sibling.link.id.parse().unwrap());
        host.lock().unwrap().insert(gallery).unwrap();
        assert_eq!(check(request(&path, "", "")), 200);
        assert_eq!(check(request("/s/gallery", "", "")), 404);
        assert_eq!(check(wrong_gallery), 404);
        for path in ["/s/gallery", "/s/photo/0"] {
            assert_eq!(check(request(path, token, code)), 200);
            assert_eq!(check(request(path, token, "")), 401);
            assert_eq!(check(request(path, &"a".repeat(32), code)), 404);
            let mut wrong = request(path, token, code);
            wrong
                .headers_mut()
                .insert("Host", "other.example".parse().unwrap());
            assert_eq!(check(wrong), 404);
        }
        // Only the one successful manifest visit above counts: not rejected
        // credentials, photo requests or the guest page's expiry rechecks.
        let mut recheck = request("/s/gallery", token, code);
        recheck
            .headers_mut()
            .insert("x-gallery-recheck", "1".parse().unwrap());
        assert_eq!(check(recheck), 200);
        let seen = sharing.links(None).unwrap().remove(0);
        assert_eq!(seen.opens, 1);
        assert!(seen.last_opened.is_some());
        for path in [
            "/s/photo/1",
            "/s/photo/0?q=1",
            "/api/assets",
            "/s/photo/../0",
        ] {
            assert_eq!(check(request(path, token, code)), 404);
        }
        assert!(sharing.links(Some(&link.id)).unwrap().is_empty());
        assert_eq!(check(request("/s/photo/0", token, code)), 404);
        let mut expired = make(1).unwrap();
        expired.deadline = Instant::now();
        host.lock().unwrap().insert(expired).unwrap();
        // An ended link stays on the owner's list as an unusable record.
        let ended = sharing.links(None).unwrap().remove(0);
        assert!(!ended.active && ended.url.is_empty() && ended.passcode.is_none());
    }

    #[tokio::test]
    async fn sharing_extension_keeps_the_grant_and_private_snapshot_but_never_revives_a_link() {
        let sharing = Sharing::default();
        let make = || {
            Host::default()
                .new_gallery(&draft(), ORIGIN, "Holiday".into(), 7, true, None)
                .unwrap()
        };
        let gallery = make();
        let old_deadline = gallery.deadline;
        let link = gallery.link.clone();
        let id = &link.id;
        let old = link.expires.parse::<u64>().unwrap();
        let later = (old + 86400000).to_string();
        sharing.host.lock().unwrap().insert(gallery).unwrap();
        assert_eq!(link.album.as_deref(), Some("Private album"));
        assert_eq!(sharing.contents(id).unwrap()[0].name, "Private photo.jpg");
        for bad in [
            "invalid".into(),
            link.expires.clone(),
            (old - 1).to_string(),
            (old + 366 * 86400000).to_string(),
        ] {
            assert!(sharing.extend(id, &link.expires, &bad).is_err());
        }
        let changed = sharing.extend(id, &link.expires, &later).unwrap().remove(0);
        assert_eq!(changed.expires, later);
        assert_eq!(changed.url, link.url);
        assert_eq!(changed.passcode, link.passcode);
        assert_eq!(changed.download, link.download);
        assert_eq!(changed.upload, link.upload);
        assert!(sharing.host.lock().unwrap().galleries[0].deadline > old_deadline);
        assert!(
            sharing
                .extend(id, &link.expires, &(old + 172800000).to_string())
                .is_err()
        );
        let request = Request::get("/s/gallery")
            .header("Host", "photos.example:8443")
            .header(
                "Authorization",
                format!("Bearer {}", link.url.split_once('#').unwrap().1),
            )
            .header("X-Gallery-Code", link.passcode.as_deref().unwrap())
            .body(())
            .unwrap();
        let body = route(&request, &sharing.host, &endpoint())
            .unwrap()
            .into_body()
            .collect()
            .await
            .unwrap()
            .to_bytes();
        let manifest: serde_json::Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(manifest["expires"], later);
        assert!(!manifest.to_string().contains("Private"));
        assert!(manifest.get("cover").is_none());
        sharing.links(Some(id)).unwrap();
        assert!(sharing.contents(id).is_err());
        assert!(
            sharing
                .extend(id, &later, &(old + 172800000).to_string())
                .is_err()
        );
        let mut expired = make();
        let prior = expired.link.clone();
        expired.deadline = Instant::now();
        sharing.host.lock().unwrap().insert(expired).unwrap();
        assert!(sharing.extend(&prior.id, &prior.expires, &later).is_err());
        assert!(!sharing.links(None).unwrap()[0].active);
    }

    fn options(download: bool, upload: bool) -> super::super::ShareAccess {
        super::super::ShareAccess {
            password: Some("café family".into()),
            download,
            upload,
            expires: None,
        }
    }

    #[test]
    fn sharing_password_expiry_and_download_are_enforced_on_the_server() {
        use std::time::{SystemTime, UNIX_EPOCH};
        let host = Mutex::new(Host::default());
        let expiry = (SystemTime::now() + Duration::from_secs(864000))
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_millis()
            .to_string();
        let make = |access| {
            Host::default().new_gallery(&draft(), ORIGIN, "Photos".into(), 7, false, Some(access))
        };
        let mut invalid = options(false, false);
        invalid.expires = Some("5".into());
        assert!(make(invalid).is_err());
        let mut weak = options(false, false);
        weak.password = Some("small".into());
        assert!(make(weak).is_err());
        for allowed in [false, true] {
            let mut access = options(allowed, false);
            access.expires = Some(expiry.clone());
            let g = make(access).unwrap();
            assert_eq!(g.link.expires, expiry);
            assert!(g.link.password_required && g.link.passcode.is_none());
            assert!(!serde_json::to_string(&g.link).unwrap().contains("family"));
            let token = g.link.url.split_once('#').unwrap().1.to_string();
            host.lock().unwrap().galleries.push(g);
            let get = |path: &str, password: &str| {
                let req = Request::get(path)
                    .header("Host", "photos.example:8443")
                    .header("Authorization", format!("Bearer {token}"))
                    .header(
                        "X-Gallery-Code",
                        format!("utf8.{}", STANDARD.encode(password)),
                    )
                    .body(())
                    .unwrap();
                route(&req, &host, &endpoint()).unwrap()
            };
            for path in ["/s/gallery", "/s/photo/0", "/s/download/0"] {
                assert_eq!(get(path, "wrong").status(), 401);
            }
            assert_eq!(get("/s/photo/0", "café family").status(), 200);
            let response = get("/s/download/0", "café family");
            assert_eq!(response.status(), if allowed { 200 } else { 403 });
            assert_eq!(
                response.headers().contains_key(header::CONTENT_DISPOSITION),
                allowed
            );
        }
    }

    #[tokio::test]
    async fn sharing_upload_is_private_bounded_and_rechecked_on_publication() {
        use image::{DynamicImage, RgbImage};
        let socket = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = socket.local_addr().unwrap();
        let sharing = Sharing::default();
        let make = |allow| {
            Host::default()
                .new_gallery(
                    &draft(),
                    ORIGIN,
                    "My photos".into(),
                    7,
                    false,
                    Some(options(false, allow)),
                )
                .unwrap()
        };
        let yes = make(true);
        let no = make(false);
        let link = yes.link.clone();
        let denied = no.link.clone();
        sharing.host.lock().unwrap().galleries.extend([yes, no]);
        let task = tokio::spawn(serve(socket, sharing.host.clone(), endpoint()));
        let image = super::super::jpeg(&DynamicImage::ImageRgb8(RgbImage::new(24, 24))).unwrap();
        let post = |url: String, origin: &'static str, code: &'static str, body: Bytes| async move {
            let token = url.split_once('#').unwrap().1;
            let mut client = tokio::net::TcpStream::connect(addr).await.unwrap();
            let header = format!(
                "POST /s/upload HTTP/1.1\r\nHost: photos.example:8443\r\nOrigin: {origin}\r\nAuthorization: Bearer {token}\r\nX-Gallery-Code: utf8.{}\r\nContent-Length: {}\r\nContent-Type: image/jpeg\r\n\r\n",
                STANDARD.encode(code),
                body.len()
            );
            client.write_all(header.as_bytes()).await.unwrap();
            client.write_all(&body).await.unwrap();
            let mut text = String::new();
            client.read_to_string(&mut text).await.unwrap();
            text.split_whitespace()
                .nth(1)
                .unwrap()
                .parse::<u16>()
                .unwrap()
        };
        assert_eq!(
            post(denied.url, ORIGIN, "café family", image.clone()).await,
            403
        );
        assert_eq!(
            post(link.url.clone(), ORIGIN, "wrong", image.clone()).await,
            401
        );
        assert_eq!(
            post(
                link.url.clone(),
                "https://foreign.invalid",
                "café family",
                image.clone()
            )
            .await,
            404
        );
        assert_eq!(
            post(
                link.url.clone(),
                ORIGIN,
                "café family",
                Bytes::from_static(b"invalid")
            )
            .await,
            422
        );
        assert!(sharing.inbox(None).unwrap().is_empty());
        assert_eq!(
            post(link.url.clone(), ORIGIN, "café family", image.clone()).await,
            201
        );
        let inbox = sharing.inbox(None).unwrap();
        assert_eq!(inbox.len(), 1);
        assert_eq!(inbox[0].gallery, "My photos");
        assert_eq!(sharing.host.lock().unwrap().galleries[0].images.len(), 1);
        let id = &inbox[0].id;
        assert!(image::load_from_memory(&sharing.upload_copy(id).unwrap()).is_ok());
        assert!(
            uploads::normalize(
                Bytes::from(vec![0; uploads::MAX_INPUT + 1]),
                ImageFormat::Jpeg
            )
            .is_none()
        );
        let pending = uploads::normalize(image, ImageFormat::Jpeg).unwrap();
        sharing.links(Some(&link.id)).unwrap();
        assert!(
            !sharing
                .host
                .lock()
                .unwrap()
                .accept_upload(&link.id, pending)
        );
        assert!(sharing.inbox(Some(id)).unwrap().is_empty());
        assert!(sharing.upload_copy(id).is_err());
        sharing.stop();
        task.await.unwrap();
    }

    #[test]
    fn sharing_local_ports_are_independent_of_the_public_origin() {
        assert_eq!(endpoint().local_port, 47831);
        for port in [0, 80, 443, 1023] {
            assert!(Endpoint::new(ORIGIN.into(), Some(port)).is_err());
        }
        for port in [1024, 8132, 65535] {
            let address = Endpoint::new(ORIGIN.into(), Some(port)).unwrap();
            assert_eq!(address.local_port, port);
            assert_eq!(address.origin, ORIGIN);
        }
    }

    #[tokio::test]
    async fn sharing_custom_loopback_port_keeps_the_https_url_and_protects_active_links() {
        let occupied = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = occupied.local_addr().unwrap();
        let sharing = Sharing::default();
        *sharing.draft.lock().unwrap() = Some(draft());
        let publish = |port| {
            let target = Endpoint::new("https://photos.example".into(), Some(port)).unwrap();
            sharing.publish("review", target, "Pictures".into(), 1, false, None)
        };
        let other_origin =
            Endpoint::new("https://other.example".into(), Some(addr.port())).unwrap();
        let error = sharing
            .publish("review", other_origin, "Pictures".into(), 1, false, None)
            .unwrap_err();
        assert!(error.message.contains("address changed"));
        let error = publish(addr.port()).unwrap_err();
        assert!(error.message.contains(&addr.to_string()));
        assert!(sharing.links(None).unwrap().is_empty());
        drop(occupied);

        let link = publish(addr.port()).unwrap();
        assert!(link.url.starts_with("https://photos.example/s/"));
        let token = link.url.split_once('#').unwrap().1;
        *sharing.draft.lock().unwrap() = Some(draft());
        let other = if addr.port() == 8132 { 8133 } else { 8132 };
        let error = publish(other).unwrap_err();
        assert!(error.message.contains("Active links"));
        assert_eq!(sharing.links(None).unwrap().len(), 1);

        let mut client = tokio::net::TcpStream::connect(addr).await.unwrap();
        client.write_all(format!("GET /s/photo/0 HTTP/1.1\r\nHost: photos.example\r\nAuthorization: Bearer {token}\r\n\r\n").as_bytes()).await.unwrap();
        let mut response = String::new();
        client.read_to_string(&mut response).await.unwrap();
        assert!(response.ends_with("approved pixels"));
        let wrong_port = Endpoint::new("https://photos.example".into(), Some(other)).unwrap();
        let stale = Request::get("/s/photo/0")
            .header("Host", "photos.example")
            .header("Authorization", format!("Bearer {token}"))
            .body(())
            .unwrap();
        assert_eq!(
            route(&stale, &sharing.host, &wrong_port).unwrap().status(),
            StatusCode::NOT_FOUND
        );
        sharing.links(Some(&link.id)).unwrap();
        timeout(Duration::from_secs(4), async {
            while sharing.host.lock().unwrap().listening.is_some() {
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
        })
        .await
        .unwrap();
        assert!(tokio::net::TcpStream::connect(addr).await.is_err());
    }

    #[tokio::test]
    async fn sharing_loopback_serves_only_the_frozen_preview_and_stops() {
        let socket = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = socket.local_addr().unwrap();
        let sharing = Sharing::default();
        let gallery = Host::default()
            .new_gallery(&draft(), ORIGIN, "Pictures".into(), 1, false, None)
            .unwrap();
        let link = gallery.link.clone();
        let token = link.url.split_once('#').unwrap().1;
        sharing.host.lock().unwrap().galleries.push(gallery);
        let task = tokio::spawn(serve(socket, sharing.host.clone(), endpoint()));
        let mut client = tokio::net::TcpStream::connect(addr).await.unwrap();
        client.write_all(format!("GET /s/photo/0 HTTP/1.1\r\nHost: photos.example:8443\r\nAuthorization: Bearer {token}\r\n\r\n").as_bytes()).await.unwrap();
        let mut data = String::new();
        client.read_to_string(&mut data).await.unwrap();
        assert!(data.starts_with("HTTP/1.1 200"));
        assert!(data.contains("private, no-store"));
        assert!(data.ends_with("approved pixels"));
        sharing.stop();
        timeout(Duration::from_secs(3), task)
            .await
            .unwrap()
            .unwrap();
        assert!(tokio::net::TcpStream::connect(addr).await.is_err());
    }
}
