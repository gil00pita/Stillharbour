//! Explicit development probe only. No application startup hook or IPC.
use super::{APPROVED, Body, Device, Receiver, Router, Session, routes};
use crate::backup::credentials::{CredentialPurpose, CredentialStore, Secret};
use axum::{
    extract::Request,
    http::{StatusCode, header::HOST},
    middleware::{self, Next},
    response::Response,
};
use base64::{Engine, engine::general_purpose::STANDARD};
use hyper_util::{rt::TokioIo, service::TowerToHyperService};
use std::{
    io::{self, BufRead, IsTerminal, Read},
    net::{Ipv4Addr, SocketAddr, SocketAddrV4, ToSocketAddrs},
    sync::{Arc, Mutex},
    time::Duration,
};
use tokio::{
    net::{TcpListener, TcpStream},
    time::timeout,
};
use tokio_rustls::{
    TlsAcceptor,
    rustls::{
        self, ServerConfig,
        client::danger::ServerCertVerifier,
        pki_types::{CertificateDer, PrivatePkcs8KeyDer, ServerName, UnixTime, pem::PemObject},
    },
};
use uuid::Uuid;
use zeroize::Zeroizing;

type Result<T> = std::result::Result<T, &'static str>;
const INVALID: &str = "Expected an HTTPS origin, private IPv4 interface and one private peer";
const UNTRUSTED: &str = "Certificate, hostname or key validation failed";
const LOCKED: &str = "Development credential unavailable";

struct Endpoint {
    name: String,
    address: SocketAddrV4,
    peer: Ipv4Addr,
}

impl Endpoint {
    fn parse(origin: &str, local: Ipv4Addr, peer: Ipv4Addr) -> Result<Self> {
        let authority = origin.strip_prefix("https://").ok_or(INVALID)?;
        let (name, port) = authority.rsplit_once(':').ok_or(INVALID)?;
        let number = port.parse::<u16>().map_err(|_| INVALID)?;
        if !local.is_private()
            || !peer.is_private()
            || local == peer
            || number < 1024
            || number.to_string() != port
            || !crate::contract::valid_mobile_host(name)
        {
            return Err(INVALID);
        }
        Ok(Self {
            name: name.to_ascii_lowercase(),
            address: SocketAddrV4::new(local, number),
            peer,
        })
    }

    fn validate_answers(&self, mut answers: impl Iterator<Item = SocketAddr>) -> Result<()> {
        let expected = SocketAddr::V4(self.address);
        if answers.next() != Some(expected) || answers.any(|v| v != expected) {
            return Err(INVALID);
        }
        Ok(())
    }

    fn resolve(&self) -> Result<()> {
        self.validate_answers(
            (format!("{}.", self.name), self.address.port())
                .to_socket_addrs()
                .map_err(|_| INVALID)?,
        )
    }

    fn authority(&self) -> String {
        format!("{}:{}", self.name, self.address.port())
    }
}

// The references are unique to the disposable run. Neither secret is
// supplied as a command argument, written to the journal or printed.
pub(super) struct Account {
    pub(super) device: Uuid,
    context: String,
    reference: String,
}
impl Account {
    fn enroll(device: Uuid, endpoint: &Endpoint, purpose: &str, secret: &str) -> Result<Self> {
        let context = blake3::hash(
            format!(
                "stillharbour-development/{purpose}/{}/{}/{}",
                endpoint.authority(),
                endpoint.address,
                endpoint.peer
            )
            .as_bytes(),
        )
        .to_hex()
        .to_string();
        let reference = CredentialStore::store_bound(
            &device.to_string(),
            CredentialPurpose::Transport,
            Some(&context),
            secret,
        )
        .map_err(|_| LOCKED)?;
        Ok(Self {
            device,
            context,
            reference,
        })
    }
    pub(super) fn read(&self) -> Result<Secret> {
        CredentialStore::get_bound(
            &self.device.to_string(),
            CredentialPurpose::Transport,
            &self.reference,
            Some(&self.context),
        )
        .map_err(|_| LOCKED)
    }
    pub(super) fn remove(&mut self) -> Result<()> {
        if !self.reference.is_empty() {
            CredentialStore::delete_owned(
                &self.device.to_string(),
                CredentialPurpose::Transport,
                &self.reference,
            )
            .map_err(|_| LOCKED)?;
            self.reference.clear();
        }
        Ok(())
    }
}
impl Drop for Account {
    fn drop(&mut self) {
        let _ = self.remove();
    }
}

fn tls(chain: Vec<CertificateDer<'static>>, key: Vec<u8>) -> Result<TlsAcceptor> {
    let config = ServerConfig::builder_with_provider(Arc::new(
        rustls::crypto::aws_lc_rs::default_provider(),
    ))
    .with_safe_default_protocol_versions()
    .map_err(|_| UNTRUSTED)?
    .with_no_client_auth()
    .with_single_cert(chain, PrivatePkcs8KeyDer::from(key).into())
    .map_err(|_| UNTRUSTED)?;
    Ok(TlsAcceptor::from(Arc::new(config)))
}

fn trusted(name: &str, chain: &[CertificateDer<'static>]) -> Result<()> {
    let (leaf, intermediates) = chain.split_first().ok_or(UNTRUSTED)?;
    let verifier = rustls_platform_verifier::Verifier::new(Arc::new(
        rustls::crypto::aws_lc_rs::default_provider(),
    ))
    .map_err(|_| UNTRUSTED)?;
    verifier
        .verify_server_cert(
            leaf,
            intermediates,
            &ServerName::try_from(name).map_err(|_| UNTRUSTED)?,
            &[],
            UnixTime::now(),
        )
        .map_err(|_| UNTRUSTED)?;
    Ok(())
}

fn scoped_routes(session: Session, authority: String) -> Router {
    routes(session).layer(middleware::from_fn(move |request: Request, next: Next| {
        let authority = authority.clone();
        async move {
            let mut hosts = request.headers().get_all(HOST).iter();
            if request.uri().authority().is_some()
                || request.uri().query().is_some()
                || hosts
                    .next()
                    .and_then(|v| v.to_str().ok())
                    .is_none_or(|v| !v.eq_ignore_ascii_case(&authority))
                || hosts.next().is_some()
                || request.headers().contains_key("origin")
            {
                return Err(StatusCode::BAD_REQUEST);
            }
            let mut response = next.run(request).await;
            response.headers_mut().insert(
                "cache-control",
                axum::http::HeaderValue::from_static("no-store"),
            );
            Ok::<Response, StatusCode>(response)
        }
    }))
}

async fn serve_one(
    stream: TcpStream,
    acceptor: TlsAcceptor,
    endpoint: &Endpoint,
    router: Router,
) -> Result<()> {
    let stream = timeout(Duration::from_secs(5), acceptor.accept(stream))
        .await
        .map_err(|_| UNTRUSTED)?
        .map_err(|_| UNTRUSTED)?;
    if stream.get_ref().1.server_name() != Some(endpoint.name.as_str()) {
        return Err(UNTRUSTED);
    }
    timeout(
        Duration::from_secs(20),
        hyper::server::conn::http1::Builder::new()
            .keep_alive(false)
            .max_headers(48)
            .max_buf_size(16384)
            .serve_connection(TokioIo::new(stream), TowerToHyperService::new(router)),
    )
    .await
    .map_err(|_| "Request deadline")?
    .map_err(|_| "Invalid HTTP request")
}

fn settings(key: &str) -> Result<String> {
    std::env::var(key).map_err(|_| "Missing development receiver setting")
}

fn pipe_secret(reader: &mut impl BufRead) -> Result<Zeroizing<String>> {
    let mut value = Zeroizing::new(String::new());
    reader
        .take(2050)
        .read_line(&mut value)
        .map_err(|_| LOCKED)?;
    if !value.ends_with('\n') {
        return Err(LOCKED);
    }
    value.pop();
    if value.ends_with('\r') {
        value.pop();
    }
    if !(32..=2048).contains(&value.len()) || !value.bytes().all(|c| c.is_ascii_graphic()) {
        return Err(LOCKED);
    }
    Ok(value)
}

#[tokio::test]
#[ignore = "Requires explicit private endpoint, trusted chain and secret-manager input"]
async fn development_lan_receiver() -> Result<()> {
    if settings("SH_MOBILE_OPT_IN")? != "generated-only" || io::stdin().is_terminal() {
        return Err(INVALID);
    }
    let endpoint = Endpoint::parse(
        &settings("SH_MOBILE_ORIGIN")?,
        settings("SH_MOBILE_LOCAL")?.parse().map_err(|_| INVALID)?,
        settings("SH_MOBILE_PEER")?.parse().map_err(|_| INVALID)?,
    )?;
    endpoint.resolve()?;
    let chain = CertificateDer::pem_file_iter(settings("SH_MOBILE_CHAIN")?)
        .map_err(|_| UNTRUSTED)?
        .collect::<std::result::Result<Vec<_>, _>>()
        .map_err(|_| UNTRUSTED)?;
    trusted(&endpoint.name, &chain)?;
    let device = Uuid::new_v4();
    let (mut key, account) = {
        let mut input = io::stdin().lock();
        (
            Account::enroll(device, &endpoint, "tls", &pipe_secret(&mut input)?)?,
            Account::enroll(device, &endpoint, "phone", &pipe_secret(&mut input)?)?,
        )
    };
    let acceptor = tls(
        chain.clone(),
        STANDARD
            .decode(key.read()?.as_str().map_err(|_| LOCKED)?)
            .map_err(|_| UNTRUSTED)?,
    )?;
    let receiver = Receiver::approve(APPROVED).map_err(|_| "Cannot open generated fixture")?;
    let session = Arc::new(Mutex::new(Device::enrolled(receiver, account)));
    let router = scoped_routes(session.clone(), endpoint.authority());
    let listener = TcpListener::bind(endpoint.address)
        .await
        .map_err(|_| INVALID)?;
    let deadline = tokio::time::Instant::now() + Duration::from_secs(300);
    let stop = tokio::signal::ctrl_c();
    tokio::pin!(stop);
    for _ in 0..128 {
        let accepted = tokio::select! {
            _ = &mut stop => break,
            result = tokio::time::timeout_at(deadline, listener.accept()) => result,
        };
        let Ok(connection) = accepted else {
            break;
        };
        let (stream, peer) = connection.map_err(|_| INVALID)?;
        if peer.ip() != endpoint.peer {
            continue;
        }
        endpoint.resolve()?;
        trusted(&endpoint.name, &chain)?;
        key.read()?;
        let serving = tokio::time::timeout_at(
            deadline,
            serve_one(stream, acceptor.clone(), &endpoint, router.clone()),
        );
        tokio::select! {
            _ = &mut stop => break,
            outcome = serving => if outcome.is_err(){ break; }
        }
    }
    drop(listener);
    session.lock().map_err(|_| LOCKED)?.revoke()?;
    key.remove()?;
    Ok(())
}

#[test]
fn duckdns_and_custom_domains_must_resolve_only_to_the_selected_private_interface() {
    let local = Ipv4Addr::new(192, 168, 1, 5);
    let peer = Ipv4Addr::new(192, 168, 1, 6);
    for name in ["photos.duckdns.org", "sync.example.org"] {
        let ep = Endpoint::parse(&format!("https://{name}:8443"), local, peer).unwrap();
        let valid = SocketAddr::V4(ep.address);
        assert!(ep.validate_answers([valid].into_iter()).is_ok());
        assert!(ep.validate_answers([].into_iter()).is_err());
        for invalid in ["203.0.113.3:8443", "192.168.1.7:8443", "[::1]:8443"] {
            assert!(
                ep.validate_answers([valid, invalid.parse().unwrap()].into_iter())
                    .is_err()
            );
        }
    }
    for url in [
        "http://photos.duckdns.org:8443",
        "https://user@photos.duckdns.org:8443",
        "https://photos.duckdns.org:8443/path",
        "https://photos.duckdns.org:8443?key=x",
        "https://localhost:8443",
        "https://*.example.org:8443",
        "https://127.0.0.1:8443",
        "https://x.example:443",
    ] {
        assert!(Endpoint::parse(url, local, peer).is_err());
    }
    for invalid in [
        Ipv4Addr::UNSPECIFIED,
        Ipv4Addr::LOCALHOST,
        Ipv4Addr::new(203, 0, 113, 1),
    ] {
        assert!(Endpoint::parse("https://x.example:8443", invalid, peer).is_err());
        assert!(Endpoint::parse("https://x.example:8443", local, invalid).is_err());
    }
}

#[tokio::test]
async fn https_discovery_rejects_wrong_host_and_revoked_login() -> Result<()> {
    use tokio_rustls::TlsConnector;
    let name = "generated.example.invalid";
    let generated = rcgen::generate_simple_self_signed(vec![name.into()]).unwrap();
    let cert = generated.cert.der().clone();
    let acceptor = tls(vec![cert.clone()], generated.signing_key.serialize_der())?;
    // This root exists only inside this client. Never modify the OS trust store.
    let mut roots = rustls::RootCertStore::empty();
    roots.add(cert).unwrap();
    let client = rustls::ClientConfig::builder_with_provider(Arc::new(
        rustls::crypto::aws_lc_rs::default_provider(),
    ))
    .with_safe_default_protocol_versions()
    .unwrap()
    .with_root_certificates(roots)
    .with_no_client_auth();
    let connector = TlsConnector::from(Arc::new(client));
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
    let SocketAddr::V4(address) = listener.local_addr().unwrap() else {
        unreachable!()
    };
    let endpoint = Endpoint {
        name: name.into(),
        address,
        peer: Ipv4Addr::LOCALHOST,
    };
    let session = super::fixture();
    let router = scoped_routes(session.clone(), endpoint.authority());
    for (host, path, expected) in [
        (endpoint.authority(), "/.well-known/immich", StatusCode::OK),
        (
            "wrong.example:8443".into(),
            "/api/server/ping",
            StatusCode::BAD_REQUEST,
        ),
        (
            endpoint.authority(),
            "/api/auth/login",
            StatusCode::UNAUTHORIZED,
        ),
    ] {
        let mut req = if path == "/api/auth/login" {
            let request = super::auth::credentials(&session);
            session.lock().unwrap().revoke()?;
            request
        } else {
            Request::get(path).body(Body::empty()).unwrap()
        };
        req.headers_mut().insert(HOST, host.parse().unwrap());
        let server = async {
            let (stream, _) = listener.accept().await.unwrap();
            serve_one(stream, acceptor.clone(), &endpoint, router.clone()).await
        };
        let client = async {
            let stream = TcpStream::connect(address).await.unwrap();
            let secure = connector
                .connect(ServerName::try_from(name).unwrap(), stream)
                .await
                .unwrap();
            let (mut sender, connection) =
                hyper::client::conn::http1::handshake(TokioIo::new(secure))
                    .await
                    .unwrap();
            let task = tokio::spawn(connection);
            let response = sender.send_request(req).await.unwrap();
            assert_eq!(response.status(), expected);
            if expected == StatusCode::OK {
                assert_eq!(
                    super::json_body(response.map(Body::new)).await,
                    serde_json::json!({"api":{"endpoint":"/api"}})
                );
            }
            drop(sender);
            task.await.unwrap().unwrap();
        };
        let (result, ()) = tokio::join!(server, client);
        result?;
    }
    Ok(())
}

#[test]
#[ignore = "Uses temporary generated OS credentials and removes only its own references"]
fn generated_device_credential_round_trip() -> Result<()> {
    let endpoint = Endpoint::parse(
        "https://generated.example.invalid:8443",
        Ipv4Addr::new(192, 168, 1, 5),
        Ipv4Addr::new(192, 168, 1, 6),
    )?;
    let password = Zeroizing::new(Uuid::new_v4().to_string());
    let mut account = Account::enroll(Uuid::new_v4(), &endpoint, "phone", &password)?;
    let secret = account.read()?;
    assert!(secret.as_str().map_err(|_| LOCKED)? == password.as_str());
    let reference = account.reference.clone();
    account.remove()?;
    assert!(
        CredentialStore::get_bound(
            &account.device.to_string(),
            CredentialPurpose::Transport,
            &reference,
            Some(&account.context)
        )
        .is_err()
    );
    Ok(())
}
