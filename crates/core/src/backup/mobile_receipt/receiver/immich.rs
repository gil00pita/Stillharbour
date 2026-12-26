//! Development-only subset of the Immich v4.0.1 OpenAPI contract. The generated
//! grant represents one previously reviewed resource, never a real login.
use super::{Error, Fault, MAX_CHUNK, MAX_RESOURCE, PHONE, Peer, Receipt, Receiver};
use axum::{
    Json, Router,
    body::Bytes,
    extract::{DefaultBodyLimit, Multipart, Request, State},
    http::{HeaderMap, StatusCode as Status, header::AUTHORIZATION},
    middleware,
    response::Response,
    routing::{get, post},
};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde::Deserialize;
use serde_json::{Value, json};
use sha1::{Digest, Sha1};
use std::sync::{Arc, Mutex};
use uuid::Uuid;

const SOURCE: &[u8] = b"generated\x00photo\xff";
const NAME: &str = "photo.jpg";
const CREATED: &str = "2026-01-01T00:00:00Z";
const MODIFIED: &str = "2026-01-02T00:00:00Z";
const APPROVED: Peer<'static> = Peer {
    scope: PHONE,
    generation: 1,
    name: NAME,
    source: SOURCE,
};

mod auth;
mod lan;
use auth::{Device, Presented, Session, authorize, sign_in};

type Reply = Result<(Status, Json<Value>), Status>;

fn routes(session: Session) -> Router {
    Router::new()
        .route("/api/assets", post(upload))
        .route(
            "/api/assets/bulk-upload-check",
            post(preflight).layer(DefaultBodyLimit::max(32768)),
        )
        .route("/api/auth/logout", post(auth::logout))
        .route(
            "/api/auth/validateToken",
            post(async || Json(json!({"authStatus":true}))),
        )
        .layer(DefaultBodyLimit::max(MAX_RESOURCE + 8192))
        .route_layer(middleware::from_fn_with_state(session.clone(), authorize))
        .route(
            "/api/server/ping",
            get(async || Json(json!({"res":"pong"}))),
        )
        .route(
            "/.well-known/immich",
            get(async || Json(json!({"api":{"endpoint":"/api"}}))),
        )
        .route(
            "/api/auth/login",
            post(auth::login).layer(DefaultBodyLimit::max(4096)),
        )
        .with_state(session)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Batch {
    assets: Vec<Item>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Item {
    id: String,
    checksum: String,
}

fn valid_hint(value: &str) -> bool {
    (value.len() == 40 && value.bytes().all(|b| b.is_ascii_hexdigit()))
        || (value.len() == 28 && STANDARD.decode(value).is_ok_and(|b| b.len() == 20))
}

async fn preflight(Json(batch): Json<Batch>) -> Reply {
    if batch.assets.is_empty() || batch.assets.len() > 64 {
        return Err(Status::BAD_REQUEST);
    }
    let mut results = Vec::new();
    for item in batch.assets {
        if item.id.is_empty() || item.id.len() > 255 || !valid_hint(&item.checksum) {
            return Err(Status::BAD_REQUEST);
        }
        // Request the bytes even for known hashes. Never infer a duplicate
        // or disclose another device's library from a checksum hint.
        results.push(json!({"id":item.id,"action":"accept"}));
    }
    Ok((Status::OK, Json(json!({"results":results}))))
}

fn map_error(error: Error) -> Status {
    match error {
        Error::Denied => Status::UNAUTHORIZED,
        Error::Review => Status::CONFLICT,
        _ => Status::SERVICE_UNAVAILABLE,
    }
}

async fn read_upload(headers: HeaderMap, mut form: Multipart) -> Result<Bytes, Status> {
    let mut data: Option<Bytes> = None;
    let mut seen = std::collections::HashSet::new();
    let mut name = None;
    while let Some(field) = form.next_field().await.map_err(|e| e.status())? {
        let key = field.name().ok_or(Status::BAD_REQUEST)?.to_owned();
        if !seen.insert(key.clone()) {
            return Err(Status::BAD_REQUEST);
        }
        match key.as_str() {
            "assetData" => {
                name = field.file_name().map(str::to_owned);
                let bytes = field.bytes().await.map_err(|e| e.status())?;
                if bytes.len() > MAX_RESOURCE {
                    return Err(Status::PAYLOAD_TOO_LARGE);
                }
                data = Some(bytes);
            }
            "fileCreatedAt" | "fileModifiedAt" | "filename" => {
                let expected = match key.as_str() {
                    "fileCreatedAt" => CREATED,
                    "fileModifiedAt" => MODIFIED,
                    _ => NAME,
                };
                if field.bytes().await.map_err(|e| e.status())? != expected {
                    return Err(Status::CONFLICT);
                }
            }
            // No silent dropping of a sidecar, edit or motion resource.
            _ => return Err(Status::UNPROCESSABLE_ENTITY),
        }
    }
    let data = data.ok_or(Status::BAD_REQUEST)?;
    if !seen.contains("fileCreatedAt")
        || !seen.contains("fileModifiedAt")
        || name.as_deref() != Some(NAME)
    {
        return Err(Status::BAD_REQUEST);
    }
    let mut hints = headers.get_all("x-immich-checksum").iter();
    if let Some(hint) = hints.next() {
        let value = hint.to_str().map_err(|_| Status::BAD_REQUEST)?;
        let digest = Sha1::digest(&data);
        let mut hex = String::with_capacity(40);
        for byte in &digest {
            use std::fmt::Write;
            write!(hex, "{byte:02x}").unwrap();
        }
        if hints.next().is_some()
            || !(value == STANDARD.encode(digest) || value.eq_ignore_ascii_case(&hex))
        {
            return Err(Status::BAD_REQUEST);
        }
    }
    if data.as_ref() != SOURCE {
        return Err(Status::CONFLICT);
    }
    Ok(data)
}

async fn upload(
    State(session): State<Session>,
    axum::Extension(presented): axum::Extension<Presented>,
    headers: HeaderMap,
    form: Multipart,
) -> Reply {
    let admission = session
        .try_lock()
        .map_err(|_| Status::SERVICE_UNAVAILABLE)?
        .uploads
        .clone()
        .try_acquire_owned()
        .map_err(|_| Status::TOO_MANY_REQUESTS)?;
    let data = tokio::time::timeout(
        std::time::Duration::from_secs(10),
        read_upload(headers, form),
    )
    .await
    .map_err(|_| Status::REQUEST_TIMEOUT)??;
    tokio::task::spawn_blocking(move || {
        let _admission = admission;
        let mut device = session
            .try_lock()
            .map_err(|_| Status::SERVICE_UNAVAILABLE)?;
        // The body may have arrived after logout or a new login. Serialize this
        // check with session changes through the publication and receipt commit.
        device.check(&presented)?;
        let receiver = &mut device.receiver;
        let state = receiver
            .receive(APPROVED, None, Fault::None)
            .map_err(map_error)?;
        if let Receipt::Offset(offset) = state {
            for (i, bytes) in data[offset..].chunks(MAX_CHUNK).enumerate() {
                receiver
                    .receive(APPROVED, Some((offset + i * MAX_CHUNK, bytes)), Fault::None)
                    .map_err(map_error)?;
            }
            if receiver
                .receive(APPROVED, None, Fault::None)
                .map_err(map_error)?
                != Receipt::Published
            {
                return Err(Status::CONFLICT);
            }
        }
        let db = receiver.open().map_err(map_error)?;
        let id: String = db
            .query_row(
                "SELECT asset_id FROM intent WHERE published=1 AND revoked=0",
                [],
                |row| row.get(0),
            )
            .map_err(|_| Status::SERVICE_UNAVAILABLE)?;
        let (code, status) = if state == Receipt::Published {
            (Status::OK, "duplicate")
        } else {
            (Status::CREATED, "created")
        };
        Ok((code, Json(json!({"id":id,"status":status}))))
    })
    .await
    .map_err(|_| Status::SERVICE_UNAVAILABLE)?
}

use axum::body::{Body, to_bytes};
use tower::ServiceExt;

fn fixture() -> Session {
    Arc::new(Mutex::new(Device::new(
        Receiver::approve(APPROVED).unwrap(),
    )))
}

fn request(bearer: &str, name: &str, bytes: &[u8], extra: &str) -> Request {
    let mut body = Vec::new();
    for (key, value) in [("fileCreatedAt", CREATED), ("fileModifiedAt", MODIFIED)] {
        body.extend(
            format!("--test\r\nContent-Disposition: form-data; name=\"{key}\"\r\n\r\n{value}\r\n")
                .as_bytes(),
        );
    }
    body.extend(format!("{extra}--test\r\nContent-Disposition: form-data; name=\"assetData\"; filename=\"{name}\"\r\nContent-Type: image/jpeg\r\n\r\n").as_bytes());
    body.extend(bytes);
    body.extend(b"\r\n--test--\r\n");
    Request::post("/api/assets")
        .header(AUTHORIZATION, bearer.as_bytes())
        .header("content-type", "multipart/form-data; boundary=test")
        .header("x-immich-checksum", STANDARD.encode(Sha1::digest(bytes)))
        .body(Body::from(body))
        .unwrap()
}

async fn json_body(response: Response) -> Value {
    serde_json::from_slice(&to_bytes(response.into_body(), 8192).await.unwrap()).unwrap()
}

#[tokio::test]
async fn ping_preflight_upload_and_replay_match_the_wire_contract() {
    let session = fixture();
    let app = routes(session.clone());
    let bearer = sign_in(&app, &session).await;
    let ping = Request::get("/api/server/ping")
        .body(Body::empty())
        .unwrap();
    assert_eq!(
        json_body(app.clone().oneshot(ping).await.unwrap()).await,
        json!({"res":"pong"})
    );
    let preflight = Request::post("/api/assets/bulk-upload-check")
        .header(AUTHORIZATION, bearer.as_bytes())
        .header("content-type", "application/json")
        .body(Body::from(
            json!({"assets":[{"id":"local","checksum":STANDARD.encode(Sha1::digest(SOURCE))}]})
                .to_string(),
        ))
        .unwrap();
    assert_eq!(
        json_body(app.clone().oneshot(preflight).await.unwrap()).await,
        json!({"results":[{"id":"local","action":"accept"}]})
    );
    let mut published = None;
    for (code, status) in [(Status::CREATED, "created"), (Status::OK, "duplicate")] {
        let response = app
            .clone()
            .oneshot(request(&bearer, NAME, SOURCE, ""))
            .await
            .unwrap();
        assert_eq!(response.status(), code);
        let result = json_body(response).await;
        let id = Uuid::parse_str(result["id"].as_str().unwrap()).unwrap();
        assert_eq!(id.get_version_num(), 4);
        assert_eq!(*published.get_or_insert(id), id);
        assert_eq!(result["status"], status);
    }
    let receiver = &session.lock().unwrap().receiver;
    assert_eq!(
        std::fs::read(receiver.root.path().join("resource")).unwrap(),
        SOURCE
    );
}

#[tokio::test]
async fn reject_unapproved_parts_identity_changes_and_stale_sessions() {
    let session = fixture();
    let app = routes(session.clone());
    let bearer = sign_in(&app, &session).await;
    let mut bad_checksum = request(&bearer, NAME, SOURCE, "");
    bad_checksum
        .headers_mut()
        .insert("x-immich-checksum", "invalid".parse().unwrap());
    let mut missing = request(&bearer, NAME, SOURCE, "");
    missing.headers_mut().remove(AUTHORIZATION);
    for (req, status) in [
        (missing, Status::UNAUTHORIZED),
        (
            request("Bearer wrong", NAME, SOURCE, ""),
            Status::UNAUTHORIZED,
        ),
        (bad_checksum, Status::BAD_REQUEST),
        (
            request(&bearer, "../../escape.jpg", SOURCE, ""),
            Status::BAD_REQUEST,
        ),
        (request(&bearer, NAME, b"altered", ""), Status::CONFLICT),
        (
            request(
                &bearer,
                NAME,
                SOURCE,
                "--test\r\nContent-Disposition: form-data; name=\"sidecarData\"\r\n\r\nxmp\r\n",
            ),
            Status::UNPROCESSABLE_ENTITY,
        ),
        (
            request(
                &bearer,
                NAME,
                SOURCE,
                "--test\r\nContent-Disposition: form-data; name=\"fileCreatedAt\"\r\n\r\n2026-01-01T00:00:00Z\r\n",
            ),
            Status::BAD_REQUEST,
        ),
        (
            request(&bearer, NAME, &vec![0; MAX_RESOURCE + 1], ""),
            Status::PAYLOAD_TOO_LARGE,
        ),
    ] {
        assert_eq!(app.clone().oneshot(req).await.unwrap().status(), status);
    }
    {
        let receiver = &session.lock().unwrap().receiver;
        assert_eq!(
            std::fs::metadata(receiver.root.path().join("stage"))
                .unwrap()
                .len(),
            0
        );
        receiver
            .open()
            .unwrap()
            .execute("UPDATE intent SET revoked=1", [])
            .unwrap();
    }
    assert_eq!(
        app.oneshot(request(&bearer, NAME, SOURCE, ""))
            .await
            .unwrap()
            .status(),
        Status::UNAUTHORIZED
    );
}
