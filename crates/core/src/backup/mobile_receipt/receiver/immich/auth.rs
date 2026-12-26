//! Generated accounts only. The opt-in LAN harness uses an OS-backed secret.
use super::{Arc, Json, Mutex, Receiver, Reply, State, Status, Uuid, json, map_error};
use axum::{extract::Request, http::header::AUTHORIZATION, middleware::Next, response::Response};
use serde::Deserialize;
use std::time::{Duration, Instant};
use subtle::ConstantTimeEq;
use zeroize::Zeroizing;

const EMAIL: &str = "phone@example.invalid";
const SESSION_LIFETIME: Duration = Duration::from_secs(300);
const RETRY_DELAY: Duration = Duration::from_secs(30);

pub(super) type Session = Arc<Mutex<Device>>;

pub(super) struct Device {
    pub(super) receiver: Receiver,
    pub(super) uploads: Arc<tokio::sync::Semaphore>,
    id: Uuid,
    password: Zeroizing<String>,
    account: Option<super::lan::Account>,
    active: Option<Grant>,
    failures: u8,
    blocked_until: Option<Instant>,
}

struct Grant {
    bearer: Zeroizing<String>,
    deadline: Instant,
}

#[derive(Clone)]
pub(super) struct Presented(Zeroizing<String>);

impl Device {
    pub(super) fn new(receiver: Receiver) -> Self {
        Self {
            receiver,
            uploads: Arc::new(tokio::sync::Semaphore::new(1)),
            id: Uuid::new_v4(),
            password: Zeroizing::new(Uuid::new_v4().to_string()),
            account: None,
            active: None,
            failures: 0,
            blocked_until: None,
        }
    }

    pub(super) fn enrolled(receiver: Receiver, account: super::lan::Account) -> Self {
        let mut device = Self::new(receiver);
        device.id = account.device;
        device.account = Some(account);
        device.password = Zeroizing::new(String::new());
        device
    }

    pub(super) fn revoke(&mut self) -> Result<(), &'static str> {
        self.active = None;
        self.receiver
            .open()
            .and_then(|db| Ok(db.execute("UPDATE intent SET revoked=1 WHERE id=1", [])?))
            .map_err(|_| "Cannot revoke fixture")?;
        if let Some(account) = self.account.as_mut() {
            account.remove()?;
        }
        Ok(())
    }

    fn enabled(&self) -> Result<(), Status> {
        if let Some(account) = &self.account {
            account.read().map_err(|_| Status::UNAUTHORIZED)?;
        }
        let revoked: bool = self
            .receiver
            .open()
            .map_err(map_error)?
            .query_row("SELECT revoked FROM intent WHERE id=1", [], |row| {
                row.get(0)
            })
            .map_err(|_| Status::SERVICE_UNAVAILABLE)?;
        if revoked {
            Err(Status::UNAUTHORIZED)
        } else {
            Ok(())
        }
    }

    pub(super) fn check(&self, presented: &Presented) -> Result<(), Status> {
        let grant = self.active.as_ref().ok_or(Status::UNAUTHORIZED)?;
        if Instant::now() >= grant.deadline
            || !bool::from(grant.bearer.as_bytes().ct_eq(presented.0.as_bytes()))
        {
            return Err(Status::UNAUTHORIZED);
        }
        self.enabled()
    }

    fn issue(&mut self, email: &str, password: &str) -> Reply {
        self.enabled()?;
        let now = Instant::now();
        if self.blocked_until.is_some_and(|until| now < until) {
            return Err(Status::TOO_MANY_REQUESTS);
        }
        let secret = self
            .account
            .as_ref()
            .map(|account| account.read())
            .transpose()
            .map_err(|_| Status::UNAUTHORIZED)?;
        let expected = match &secret {
            Some(value) => value.as_str().map_err(|_| Status::UNAUTHORIZED)?,
            None => self.password.as_str(),
        };
        if email != EMAIL || !bool::from(password.as_bytes().ct_eq(expected.as_bytes())) {
            self.failures += 1;
            if self.failures == 3 {
                self.failures = 0;
                self.blocked_until = Some(now + RETRY_DELAY);
            }
            return Err(Status::UNAUTHORIZED);
        }
        self.failures = 0;
        let token = Uuid::new_v4().to_string();
        self.active = Some(Grant {
            bearer: Zeroizing::new(format!("Bearer {token}")),
            deadline: now + SESSION_LIFETIME,
        });
        Ok((
            Status::CREATED,
            Json(json!({
                "accessToken":token, "isAdmin":false, "isOnboarded":true,
                "name":"Generated phone", "profileImagePath":"", "shouldChangePassword":false,
                "userEmail":EMAIL, "userId":self.id.to_string()
            })),
        ))
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Login {
    email: String,
    password: String,
}

pub(super) async fn login(State(session): State<Session>, Json(input): Json<Login>) -> Reply {
    let password = Zeroizing::new(input.password);
    tokio::task::spawn_blocking(move || {
        session
            .try_lock()
            .map_err(|_| Status::SERVICE_UNAVAILABLE)?
            .issue(&input.email, &password)
    })
    .await
    .map_err(|_| Status::SERVICE_UNAVAILABLE)?
}

pub(super) async fn authorize(
    State(session): State<Session>,
    mut request: Request,
    next: Next,
) -> Result<Response, Status> {
    let mut headers = request.headers().get_all(AUTHORIZATION).iter();
    let value = headers
        .next()
        .and_then(|v| v.to_str().ok())
        .ok_or(Status::UNAUTHORIZED)?;
    if headers.next().is_some() || value.len() > 128 {
        return Err(Status::UNAUTHORIZED);
    }
    let presented = Presented(Zeroizing::new(value.to_owned()));
    let checked = tokio::task::spawn_blocking(move || {
        session
            .try_lock()
            .map_err(|_| Status::SERVICE_UNAVAILABLE)?
            .check(&presented)?;
        Ok::<_, Status>(presented)
    })
    .await
    .map_err(|_| Status::SERVICE_UNAVAILABLE)??;
    request.extensions_mut().insert(checked);
    Ok(next.run(request).await)
}

pub(super) async fn logout(
    State(session): State<Session>,
    axum::Extension(presented): axum::Extension<Presented>,
) -> Reply {
    tokio::task::spawn_blocking(move || {
        let mut device = session
            .try_lock()
            .map_err(|_| Status::SERVICE_UNAVAILABLE)?;
        device.check(&presented)?;
        device.active = None;
        Ok((
            Status::OK,
            Json(json!({"successful":true,"redirectUri":"/"})),
        ))
    })
    .await
    .map_err(|_| Status::SERVICE_UNAVAILABLE)?
}

use super::{Body, Router, ServiceExt, json_body};

pub(super) fn credentials(session: &Session) -> Request {
    let device = session.lock().unwrap();
    Request::post("/api/auth/login")
        .header("content-type", "application/json")
        .body(Body::from(
            json!({"email":EMAIL,"password":device.password.as_str()}).to_string(),
        ))
        .unwrap()
}

pub(super) async fn sign_in(app: &Router, session: &Session) -> String {
    let response = app.clone().oneshot(credentials(session)).await.unwrap();
    assert_eq!(response.status(), Status::CREATED);
    let body = json_body(response).await;
    assert_eq!(body["isAdmin"], false);
    assert_eq!(body["userId"], session.lock().unwrap().id.to_string());
    format!("Bearer {}", body["accessToken"].as_str().unwrap())
}

fn authenticated(path: &str, bearer: &str) -> Request {
    Request::post(path)
        .header(AUTHORIZATION, bearer)
        .body(Body::empty())
        .unwrap()
}

#[tokio::test]
async fn discovery_rotation_logout_and_expiry() {
    let session = super::fixture();
    let app = super::routes(session.clone());
    let discovery = Request::get("/.well-known/immich")
        .body(Body::empty())
        .unwrap();
    assert_eq!(
        json_body(app.clone().oneshot(discovery).await.unwrap()).await,
        json!({"api":{"endpoint":"/api"}})
    );
    let first = sign_in(&app, &session).await;
    let validate = |bearer: &str| {
        app.clone()
            .oneshot(authenticated("/api/auth/validateToken", bearer))
    };
    assert_eq!(
        json_body(validate(&first).await.unwrap()).await,
        json!({"authStatus":true})
    );
    let second = sign_in(&app, &session).await;
    assert_eq!(
        validate(&first).await.unwrap().status(),
        Status::UNAUTHORIZED
    );
    let logout = app
        .clone()
        .oneshot(authenticated("/api/auth/logout", &second))
        .await
        .unwrap();
    assert_eq!(json_body(logout).await["successful"], true);
    assert_eq!(
        validate(&second).await.unwrap().status(),
        Status::UNAUTHORIZED
    );
    let third = sign_in(&app, &session).await;
    session.lock().unwrap().active.as_mut().unwrap().deadline = Instant::now();
    assert_eq!(
        validate(&third).await.unwrap().status(),
        Status::UNAUTHORIZED
    );
}

#[tokio::test]
async fn limited_attempts_and_durable_device_revocation() {
    let session = super::fixture();
    let app = super::routes(session.clone());
    let other = super::fixture();
    for _ in 0..3 {
        assert_eq!(
            app.clone()
                .oneshot(credentials(&other))
                .await
                .unwrap()
                .status(),
            Status::UNAUTHORIZED
        );
    }
    assert_eq!(
        app.clone()
            .oneshot(credentials(&session))
            .await
            .unwrap()
            .status(),
        Status::TOO_MANY_REQUESTS
    );
    session.lock().unwrap().blocked_until = Some(Instant::now());
    let token = sign_in(&app, &session).await;
    session
        .lock()
        .unwrap()
        .receiver
        .open()
        .unwrap()
        .execute("UPDATE intent SET revoked=1", [])
        .unwrap();
    let reopened = super::routes(session.clone());
    assert_eq!(
        reopened
            .clone()
            .oneshot(authenticated("/api/auth/validateToken", &token))
            .await
            .unwrap()
            .status(),
        Status::UNAUTHORIZED
    );
    assert_eq!(
        reopened
            .oneshot(credentials(&session))
            .await
            .unwrap()
            .status(),
        Status::UNAUTHORIZED
    );
}

#[tokio::test]
async fn logout_after_http_admission_blocks_publication() {
    let session = super::fixture();
    let app = super::routes(session.clone());
    let token = sign_in(&app, &session).await;
    let upload = super::request(&token, super::NAME, super::SOURCE, "");
    // Force logout between the initial middleware check and file I/O.
    let gated = Router::new()
        .route("/api/assets", axum::routing::post(super::upload))
        .layer(axum::middleware::from_fn(
            move |request: Request, next: Next| {
                let app = app.clone();
                let token = token.clone();
                async move {
                    assert_eq!(
                        app.oneshot(authenticated("/api/auth/logout", &token))
                            .await
                            .unwrap()
                            .status(),
                        Status::OK
                    );
                    next.run(request).await
                }
            },
        ))
        .route_layer(axum::middleware::from_fn_with_state(
            session.clone(),
            authorize,
        ))
        .with_state(session.clone());
    assert_eq!(
        gated.oneshot(upload).await.unwrap().status(),
        Status::UNAUTHORIZED
    );
    let device = session.lock().unwrap();
    let root = device.receiver.root.path();
    assert_eq!(std::fs::metadata(root.join("stage")).unwrap().len(), 0);
    assert!(!root.join("resource").try_exists().unwrap());
}

#[tokio::test]
async fn bounded_admission_releases_on_rejection_and_rejects_ambiguous_tokens() {
    let session = super::fixture();
    let app = super::routes(session.clone());
    let token = sign_in(&app, &session).await;
    let upload = || super::request(&token, super::NAME, super::SOURCE, "");
    let slot = session
        .lock()
        .unwrap()
        .uploads
        .clone()
        .try_acquire_owned()
        .unwrap();
    assert_eq!(
        app.clone().oneshot(upload()).await.unwrap().status(),
        Status::TOO_MANY_REQUESTS
    );
    drop(slot);
    let mut ambiguous = upload();
    ambiguous
        .headers_mut()
        .append(AUTHORIZATION, token.parse().unwrap());
    assert_eq!(
        app.clone().oneshot(ambiguous).await.unwrap().status(),
        Status::UNAUTHORIZED
    );
    let oversized = Request::post("/api/assets/bulk-upload-check")
        .header(AUTHORIZATION, &token)
        .header("content-type", "application/json")
        .body(Body::from(vec![0; 32769]))
        .unwrap();
    assert_eq!(
        app.clone().oneshot(oversized).await.unwrap().status(),
        Status::PAYLOAD_TOO_LARGE
    );
    assert_eq!(
        app.oneshot(upload()).await.unwrap().status(),
        Status::CREATED
    );
}
