//! The Rust definitions are the IPC schema; export_bindings generates TypeScript.
use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, Deserialize, Serialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum FoundationRequest {
    Status {},
    CheckVideoSupport {},
    PickDirectory {},
    PickLibrary {},
    ImportLibrary {},
    CreateLibrary {
        selection_id: String,
        label: String,
        layout: String,
        filter: Box<crate::library::model::ScanFilter>,
    },
    CheckMobileHost {
        hostname: String,
    },
    OpenImportLink {
        url: String,
    },
    ResetAppData {
        catalog_id: String,
        revision: String,
        confirmation: String,
    },
    GetPreferences {},
    SavePreferences {
        preferences: Box<crate::preferences::AppPreferences>,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum VideoDecoder {
    Ready,
    Missing,
    Incompatible,
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize, TS)]
#[serde(tag = "platform", rename_all = "snake_case")]
pub enum VideoSupport {
    Windows { vlc: bool, decoder: VideoDecoder },
    Macos { vlc: bool },
    Other,
}

#[derive(Debug, Clone, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct FoundationStatus {
    pub name: String,
    pub version: String,
    pub milestone: String,
    pub sqlite_version: String,
    pub catalog_id: String,
    pub catalog_schema: u32,
    pub original_mutations_enabled: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub library_setup_required: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub initial_layout: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct DirectorySelection {
    pub id: String,
    /// Display only. Native PathBuf and identity stay in the backend.
    pub display_path: String,
    pub identity_available: bool,
}

#[derive(Debug, Deserialize, Serialize, TS)]
#[serde(tag = "kind", content = "data", rename_all = "snake_case")]
pub enum FoundationResponse {
    Status(FoundationStatus),
    VideoSupport(VideoSupport),
    Directory(Option<DirectorySelection>),
    LibraryCreated(String),
    LibraryImported(Option<String>),
    AppDataReset(bool),
    ImportLinkOpened(bool),
    MobileHostPrivate(bool),
    Preferences(crate::preferences::AppPreferences),
}

pub const FOUNDATION_COMMAND: &str = "foundation_request";

/// Informational DNS check only. Never returns a resolved address or authorizes a connection.
pub fn check_mobile_host(
    hostname: &str,
    confirm: impl FnOnce() -> bool,
) -> crate::domain::Result<bool> {
    use crate::domain::{AppError, ErrorCode};
    use std::net::ToSocketAddrs;
    if !valid_mobile_host(hostname) {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            "Enter a DNS hostname without a path, password or port.",
        ));
    }
    if !confirm() {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            "DNS check cancelled.",
        ));
    }
    let mut answers = (format!("{hostname}."), 0).to_socket_addrs().map_err(|_| {
        AppError::new(
            ErrorCode::Io,
            "The hostname could not be resolved. Check the spelling and local DNS settings.",
        )
    })?;
    let Some(std::net::SocketAddr::V4(first)) = answers.next() else {
        return Ok(false);
    };
    Ok(
        first.ip().is_private()
            && answers.all(|address| address == std::net::SocketAddr::V4(first)),
    )
}

pub fn valid_mobile_host(hostname: &str) -> bool {
    hostname.len() <= 253
        && hostname.contains('.')
        && hostname
            .rsplit('.')
            .next()
            .is_some_and(|part| !part.is_empty() && part.bytes().all(|b| b.is_ascii_alphabetic()))
        && hostname.split('.').all(|part| {
            !part.is_empty()
                && part.len() <= 63
                && !part.starts_with('-')
                && !part.ends_with('-')
                && part.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')
        })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn mobile_dns_requires_explicit_consent_and_only_a_name() {
        for name in [
            "a.example:8443",
            "a.example/a",
            "192.168.1.2",
            "a@b.example",
            "x..example",
            "x.example?token=x",
        ] {
            assert!(check_mobile_host(name, || panic!("invalid input reached review")).is_err());
        }
        for name in ["photos.duckdns.org", "mine.ddns.net", "my.example"] {
            assert!(valid_mobile_host(name));
            assert!(check_mobile_host(name, || false).is_err());
        }
    }
    #[test]
    fn renderer_cannot_supply_native_paths_or_unknown_actions() {
        assert!(
            serde_json::from_str::<FoundationRequest>(
                r#"{"kind":"pick_directory","path":"/unapproved"}"#
            )
            .is_err()
        );
        assert!(serde_json::from_str::<FoundationRequest>(r#"{"kind":"delete"}"#).is_err());
    }
}
