use super::*;
use crate::sharing::{Draft, SharedPhoto};
use hyper::body::Bytes;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

const ORIGIN: &str = "https://photos.example";
const PASSWORD: &str = "private test 🔑";
const HEADERS: &str =
    "Host: photos.example\r\nX-Forwarded-Proto: https\r\nOrigin: https://photos.example\r\n";

fn login(password: &str) -> WebLoginPassword {
    WebLoginPassword {
        password: password.into(),
    }
}

fn reader() -> ReadPage {
    Arc::new(|cursor| match cursor.as_deref() {
        None => Ok(Page {
            images: vec![Some("cHJldmlldw==".into()), None],
            next: Some("private-cursor".into()),
        }),
        Some("private-cursor") => Ok(Page {
            images: vec![],
            next: None,
        }),
        _ => panic!("unissued cursor"),
    })
}

async fn send(port: u16, path: &str, headers: &str, body: &str) -> String {
    let mut stream = tokio::net::TcpStream::connect(("127.0.0.1", port))
        .await
        .unwrap();
    stream
        .write_all(
            format!(
                "{path} HTTP/1.1\r\n{headers}Content-Length: {}\r\n\r\n{body}",
                body.len()
            )
            .as_bytes(),
        )
        .await
        .unwrap();
    let mut data = String::new();
    stream.read_to_string(&mut data).await.unwrap();
    data
}

async fn sign_in(port: u16, password: &str) -> String {
    let response = send(port, "POST /online/login", HEADERS, password).await;
    assert!(response.starts_with("HTTP/1.1 200"));
    assert!(response.contains("private, no-store"));
    let (_, token) = response.split_once("\r\n\r\n").unwrap();
    assert_eq!(token.len(), 64);
    format!("{HEADERS}Authorization: Bearer {token}\r\n")
}

#[test]
fn password_is_redacted_and_failed_logins_are_bounded() {
    let sharing = Sharing::default();
    for invalid in [
        "too short",
        "            ",
        &"á".repeat(65),
        "invalid newline\n",
    ] {
        assert!(sharing.set_web_password(login(invalid)).is_err());
    }
    assert!(!format!("{:?}", login(PASSWORD)).contains(PASSWORD));
    let status = sharing.set_web_password(login(PASSWORD)).unwrap();
    assert!(!status.enabled && status.password_set);
    assert!(!serde_json::to_string(&status).unwrap().contains(PASSWORD));
    let mut host = sharing.host.lock().unwrap();
    for _ in 0..5 {
        assert_eq!(
            host.web.login(b"incorrect").status(),
            StatusCode::UNAUTHORIZED
        );
    }
    assert_eq!(
        host.web.login(PASSWORD.as_bytes()).status(),
        StatusCode::TOO_MANY_REQUESTS
    );
    host.web.attempts.as_mut().unwrap().0 -= Duration::from_secs(61);
    for _ in 0..5 {
        assert_eq!(host.web.login(PASSWORD.as_bytes()).status(), StatusCode::OK);
    }
    assert_eq!(host.web.sessions.len(), 4);
    let first = host.web.sessions.front_mut().unwrap();
    first.created -= SESSION_TTL;
    let token = first.token.clone();
    assert_eq!(host.web.session(token.as_bytes()), None);
    assert_eq!(host.web.sessions.len(), 3);
}

#[tokio::test]
async fn local_login_checks_the_bound_port_and_rejects_forwarded_or_cross_origin_requests() {
    let socket = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let port = socket.local_addr().unwrap().port();
    let endpoint = Endpoint::web(None, port).unwrap();
    let sharing = Sharing::default();
    sharing.set_web_password(login(PASSWORD)).unwrap();
    drop(socket);
    let status = sharing.start_web(endpoint, reader()).unwrap();
    let authority = format!("127.0.0.1:{port}");
    let origin = format!("http://{authority}");
    assert_eq!(status.configured_origin.as_deref(), Some(origin.as_str()));
    let direct = format!("Host: {authority}\r\n");
    let headers = format!("{direct}Origin: {origin}\r\n");
    let html = send(port, "GET /", &direct, "").await;
    assert!(html.starts_with("HTTP/1.1 200") && html.contains("Login password"));
    assert!(
        send(port, "GET /s/ready", &direct, "")
            .await
            .starts_with("HTTP/1.1 404")
    );
    for invalid in [
        HEADERS.to_owned(),
        direct,
        headers.replace(&authority, "127.0.0.1:80"),
        headers.replace(&origin, "https://other.example"),
        format!("{headers}Origin: {origin}\r\n"),
        format!("{headers}X-Forwarded-Proto: https\r\n"),
        format!("{headers}Forwarded: proto=http\r\n"),
        format!("{headers}X-Forwarded-For: 192.0.2.1\r\n"),
    ] {
        assert!(
            send(port, "POST /online/login", &invalid, PASSWORD)
                .await
                .starts_with("HTTP/1.1 404")
        );
    }
    for valid in [headers.clone(), headers.replace("127.0.0.1", "localhost")] {
        let response = send(port, "POST /online/login", &valid, PASSWORD).await;
        assert!(response.starts_with("HTTP/1.1 200"));
        let (_, token) = response.split_once("\r\n\r\n").unwrap();
        let auth = format!("{valid}Authorization: Bearer {token}\r\n");
        assert!(
            send(port, "GET /online/session", &auth, "")
                .await
                .starts_with("HTTP/1.1 204")
        );
    }
    sharing.stop();
}

#[tokio::test]
async fn network_login_requires_a_proxy_and_revokes_sessions_without_revoking_guests() {
    let socket = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let port = socket.local_addr().unwrap().port();
    let endpoint = Endpoint::new(ORIGIN.into(), Some(port)).unwrap();
    let sharing = Sharing::default();
    assert!(!sharing.web_status().unwrap().enabled);
    assert!(sharing.start_web(endpoint.clone(), reader()).is_err());
    sharing.set_web_password(login(PASSWORD)).unwrap();
    assert!(sharing.start_web(endpoint.clone(), reader()).is_err());
    assert!(!sharing.web_status().unwrap().enabled);
    drop(socket);
    let status = sharing.start_web(endpoint.clone(), reader()).unwrap();
    assert!(status.enabled);
    assert_eq!(status.local_port, Some(port));
    assert_eq!(status.configured_origin.as_deref(), Some(ORIGIN));
    let direct = format!("Host: 127.0.0.1:{port}\r\n");
    assert!(
        send(port, "GET /", &direct, "")
            .await
            .contains("Login password")
    );
    let html = send(port, "GET /", HEADERS, "").await;
    assert!(html.starts_with("HTTP/1.1 200") && html.contains("Login password"));
    assert!(!html.contains(PASSWORD));
    for headers in [
        HEADERS.replace("X-Forwarded-Proto: https\r\n", ""),
        format!("{HEADERS}X-Forwarded-Proto: https\r\n"),
        HEADERS.replace("https\r\n", "http\r\n"),
        HEADERS.replace("Host: photos.example", "Host: other.example"),
        HEADERS.replace(ORIGIN, "https://other.example"),
        HEADERS.replace("Origin: https://photos.example\r\n", ""),
    ] {
        assert!(
            send(port, "POST /online/login", &headers, PASSWORD)
                .await
                .starts_with("HTTP/1.1 404")
        );
    }
    assert!(
        send(port, "POST /online/login", HEADERS, "incorrect")
            .await
            .starts_with("HTTP/1.1 401")
    );
    assert!(
        send(port, "POST /online/login", HEADERS, &"a".repeat(129))
            .await
            .starts_with("HTTP/1.1 413")
    );
    assert!(
        send(port, "GET /online/page/0", HEADERS, "")
            .await
            .starts_with("HTTP/1.1 401")
    );
    let auth = sign_in(port, PASSWORD).await;
    assert!(
        send(port, "GET /online/page/1", &auth, "")
            .await
            .starts_with("HTTP/1.1 404")
    );
    let body = send(port, "GET /online/page/0", &auth, "").await;
    assert!(body.contains("\"images\":[\"cHJldmlldw==\",null]") && body.contains("\"more\":true"));
    assert!(!body.contains("private-cursor"));
    assert!(
        send(port, "GET /online/page/1", &auth, "")
            .await
            .contains("\"previous\":true")
    );
    assert!(
        send(port, "POST /online/logout", &auth, "")
            .await
            .starts_with("HTTP/1.1 204")
    );
    assert!(
        send(port, "GET /online/session", &auth, "")
            .await
            .starts_with("HTTP/1.1 401")
    );
    let auth = sign_in(port, PASSWORD).await;
    let new_password = "changed fixture password";
    sharing.set_web_password(login(new_password)).unwrap();
    assert!(
        send(port, "GET /online/session", &auth, "")
            .await
            .starts_with("HTTP/1.1 401")
    );
    assert!(
        send(port, "POST /online/login", HEADERS, PASSWORD)
            .await
            .starts_with("HTTP/1.1 401")
    );
    let auth = sign_in(port, new_password).await;
    let draft = Draft {
        origin: Some(ORIGIN.into()),
        album: None,
        photos: vec![SharedPhoto {
            name: "private".into(),
            preview: "fixture".into(),
        }],
        id: "example".into(),
        created: Instant::now(),
        images: vec![Bytes::from_static(b"guest preview")],
    };
    let gallery = Host::default()
        .new_gallery(&draft, ORIGIN, "Guest".into(), 1, false, None)
        .unwrap();
    let guest = format!(
        "{HEADERS}Authorization: Bearer {}\r\n",
        gallery.link.url.split_once('#').unwrap().1
    );
    sharing.host.lock().unwrap().insert(gallery).unwrap();
    assert!(
        send(port, "GET /online/page/0", &guest, "")
            .await
            .starts_with("HTTP/1.1 401")
    );
    assert!(
        send(port, "GET /s/photo/0", &auth, "")
            .await
            .starts_with("HTTP/1.1 404")
    );
    assert!(!sharing.disable_web().unwrap().enabled);
    assert!(
        send(port, "GET /", &auth, "")
            .await
            .starts_with("HTTP/1.1 404")
    );
    assert!(
        send(port, "GET /s/photo/0", &guest, "")
            .await
            .ends_with("guest preview")
    );
    let host = Arc::downgrade(&sharing.host);
    sharing
        .start_web(
            endpoint,
            Arc::new(move |cursor| {
                let page = reader()(cursor)?;
                // Simulate revocation after the cache read, before releasing the response.
                host.upgrade().unwrap().lock().unwrap().web.sessions.clear();
                Ok(page)
            }),
        )
        .unwrap();
    assert!(
        send(port, "GET /online/session", &auth, "")
            .await
            .starts_with("HTTP/1.1 401")
    );
    let auth = sign_in(port, new_password).await;
    let response = send(port, "GET /online/page/0", &auth, "").await;
    assert!(response.starts_with("HTTP/1.1 401"));
    assert!(!response.contains("cHJldmlldw=="));
    sharing.stop();
    let status = sharing.web_status().unwrap();
    assert!(!status.enabled && !status.password_set);
    tokio::time::timeout(Duration::from_secs(3), async {
        while sharing.host.lock().unwrap().listening.is_some() {
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    })
    .await
    .unwrap();
    assert!(
        tokio::net::TcpStream::connect(("127.0.0.1", port))
            .await
            .is_err()
    );
}
