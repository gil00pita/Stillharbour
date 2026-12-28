//! Only the explicitly provisioned, same-machine HTTPS proxy should forward /s/ here.
use super::{Host, busy};
use http_body_util::Full;
use hyper::{
    Method, Request, Response, StatusCode, body::Bytes, header, server::conn::http1,
    service::service_fn,
};
use hyper_util::rt::TokioIo;
use std::{
    convert::Infallible,
    sync::{Arc, Mutex},
    time::Duration,
};
use stillharbour_core::domain::{AppError, ErrorCode, Result};
use subtle::ConstantTimeEq;
use tokio::{net::TcpListener, sync::Semaphore, time::timeout};

type Reply = Response<Full<Bytes>>;
const PORT: u16 = 47831;

pub(super) fn start(host: Arc<Mutex<Host>>, origin: String) -> Result<()> {
    let listener = std::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, PORT))
        .and_then(|socket| {
            socket.set_nonblocking(true)?;
            TcpListener::from_std(socket)
        })
        .map_err(|_| {
            AppError::new(
                ErrorCode::Io,
                "Could not start desktop sharing. Check local port 47831.",
            )
        })?;
    tauri::async_runtime::spawn(serve(listener, host, origin));
    Ok(())
}

async fn serve(listener: TcpListener, host: Arc<Mutex<Host>>, origin: String) {
    let slots = Arc::new(Semaphore::new(8));
    loop {
        {
            let Ok(mut state) = host.lock() else { return };
            state.prune();
            if state.galleries.is_empty() {
                drop(listener);
                state.running = false;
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
                state.running = false;
            }
            return;
        };
        let Ok(slot) = slots.clone().try_acquire_owned() else {
            continue;
        };
        let host = host.clone();
        let origin = origin.clone();
        tokio::spawn(async move {
            let _slot = slot;
            let service = service_fn(move |req| {
                let response = route(&req, &host, &origin).unwrap_or_else(|_| missing());
                std::future::ready(Ok::<_, Infallible>(response))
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

fn reply(status: StatusCode, mime: &'static str, data: impl Into<Bytes>) -> Reply {
    Response::builder().status(status)
        .header(header::CONTENT_TYPE, mime)
        .header(header::CACHE_CONTROL,"private, no-store")
        .header("X-Robots-Tag","noindex, nofollow, noarchive")
        .header("Referrer-Policy","no-referrer")
        .header("X-Content-Type-Options","nosniff")
        .header("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self'; img-src blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        .body(Full::new(data.into())).expect("constant response headers")
}
fn missing() -> Reply {
    reply(StatusCode::NOT_FOUND, "text/plain", "Gallery unavailable")
}

fn route<B>(request: &Request<B>, host: &Mutex<Host>, origin: &str) -> Result<Reply> {
    let headers = request.headers();
    if request.method() != Method::GET
        || request.uri().authority().is_some()
        || request.uri().query().is_some()
        || headers.get_all(header::HOST).iter().count() != 1
        || headers[header::HOST] != origin["https://".len()..]
        || headers.get_all(header::ORIGIN).iter().any(|v| v != origin)
        || headers.contains_key(header::TRANSFER_ENCODING)
        || headers
            .get(header::CONTENT_LENGTH)
            .is_some_and(|v| v != "0")
    {
        return Ok(missing());
    }
    let path = request.uri().path();
    let ok = StatusCode::OK;
    match path {
        "/s/" => {
            return Ok(reply(
                ok,
                "text/html; charset=utf-8",
                include_str!("gallery.html"),
            ));
        }
        "/s/gallery.js" => return Ok(reply(ok, "text/javascript", include_str!("gallery.js"))),
        "/s/gallery.css" => return Ok(reply(ok, "text/css", include_str!("gallery.css"))),
        _ => {}
    }
    let Some(token) = headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer "))
        .filter(|s| s.len() == 32)
    else {
        return Ok(missing());
    };
    let mut state = host.lock().map_err(busy)?;
    state.prune();
    let Some(gallery) = state.galleries.iter().find(|g| {
        g.link
            .url
            .split_once('#')
            .is_some_and(|(_, secret)| bool::from(secret.as_bytes().ct_eq(token.as_bytes())))
    }) else {
        return Ok(missing());
    };
    if let Some(code) = &gallery.link.passcode
        && !headers
            .get("x-gallery-code")
            .is_some_and(|v| bool::from(code.as_bytes().ct_eq(v.as_bytes())))
    {
        return Ok(reply(
            StatusCode::UNAUTHORIZED,
            "text/plain",
            "Passcode required",
        ));
    }
    if path == "/s/gallery" {
        let data = serde_json::json!({"title":gallery.link.title,"count":gallery.images.len()});
        return Ok(reply(ok, "application/json", data.to_string()));
    }
    let Some(image) = path
        .strip_prefix("/s/photo/")
        .and_then(|n| n.parse::<usize>().ok())
        .and_then(|i| gallery.images.get(i))
    else {
        return Ok(missing());
    };
    Ok(reply(ok, "image/jpeg", image.clone()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sharing::{Draft, Sharing, valid_origin};
    use std::time::Instant;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    const ORIGIN: &str = "https://photos.example:8443";
    fn draft() -> Draft {
        Draft {
            id: "review".into(),
            created: Instant::now(),
            images: vec![Bytes::from_static(b"approved pixels")],
        }
    }

    #[test]
    fn sharing_checks_scope_code_expiry_and_revocation_for_every_request() {
        assert!(valid_origin(ORIGIN));
        for invalid in [
            "http://photos.example:8443",
            "https://photos.example:8443/path",
            "https://photos.example:443",
            "https://a@photos.example:8443",
        ] {
            assert!(!valid_origin(invalid));
        }
        let sharing = Sharing::default();
        let host = &sharing.host;
        let make = |days| {
            host.lock()
                .unwrap()
                .new_gallery(&draft(), ORIGIN, "Reviewed".into(), days, true)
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
        let check = |req| route(&req, host, ORIGIN).unwrap().status();
        host.lock().unwrap().galleries.push(gallery);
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
        host.lock().unwrap().galleries.push(expired);
        assert!(sharing.links(None).unwrap().is_empty());
    }

    #[tokio::test]
    async fn sharing_loopback_serves_only_the_frozen_preview_and_stops() {
        let socket = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = socket.local_addr().unwrap();
        let sharing = Sharing::default();
        let gallery = Host::default()
            .new_gallery(&draft(), ORIGIN, "Pictures".into(), 1, false)
            .unwrap();
        let link = gallery.link.clone();
        let token = link.url.split_once('#').unwrap().1;
        sharing.host.lock().unwrap().galleries.push(gallery);
        let task = tokio::spawn(serve(socket, sharing.host.clone(), ORIGIN.into()));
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
