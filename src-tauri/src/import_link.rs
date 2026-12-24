//! User-entered links only. No network requests in Stillharbour, and no
//! automatic handoff of links found in photos, manifests or other metadata.
use stillharbour_core::domain::{AppError, ErrorCode, Result};
use tauri::Url;

fn checked_url(input: &str) -> Result<Url> {
    let invalid = || {
        AppError::new(
            ErrorCode::InvalidInput,
            "Enter an HTTPS link without a username or password.",
        )
    };
    if input.len() > 2048
        || input
            .chars()
            .any(|c| c.is_control() || c.is_whitespace() || matches!(c, '\\' | '"'))
    {
        return Err(invalid());
    }
    let (scheme, rest) = input.split_once("://").ok_or_else(invalid)?;
    let authority = rest.split(['/', '?', '#']).next().unwrap_or_default();
    if !scheme.eq_ignore_ascii_case("https") || authority.is_empty() || authority.contains('@') {
        return Err(invalid());
    }
    let url = Url::parse(input).map_err(|_| invalid())?;
    if url.scheme() != "https"
        || url.host().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.as_str().len() > 2048
    {
        return Err(invalid());
    }
    Ok(url)
}

pub(super) fn open(input: &str, confirm: impl FnOnce(&str) -> bool) -> Result<bool> {
    let url = checked_url(input)?;
    if !confirm(url.as_str()) {
        return Ok(false);
    }
    launch(&url)?;
    Ok(true)
}

fn failed() -> AppError {
    AppError::new(
        ErrorCode::Io,
        "Couldn’t open the link. Download the photos in your browser and choose their folder.",
    )
}

#[cfg(windows)]
fn launch(url: &Url) -> Result<()> {
    use windows_sys::Win32::{
        System::Com::{
            COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE, CoInitializeEx, CoUninitialize,
        },
        UI::{
            Shell::{SEE_MASK_FLAG_NO_UI, SEE_MASK_NOASYNC, SHELLEXECUTEINFOW, ShellExecuteExW},
            WindowsAndMessaging::SW_SHOWNORMAL,
        },
    };
    let target: Vec<u16> = url.as_str().encode_utf16().chain([0]).collect();
    let mut request = SHELLEXECUTEINFOW {
        cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI,
        lpVerb: windows_sys::core::w!("open"),
        lpFile: target.as_ptr(),
        nShow: SW_SHOWNORMAL,
        ..Default::default()
    };
    // SAFETY: Use the reviewed canonical HTTPS URL as a single terminated
    // target. No executable, parameters, command line or working directory.
    unsafe {
        if CoInitializeEx(
            std::ptr::null(),
            (COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) as u32,
        ) < 0
        {
            return Err(failed());
        }
        let opened = ShellExecuteExW(&mut request);
        CoUninitialize();
        if opened == 0 {
            return Err(failed());
        }
    }
    Ok(())
}

#[cfg(target_os = "macos")]
fn launch(url: &Url) -> Result<()> {
    use objc2_app_kit::NSWorkspace;
    use objc2_foundation::{NSString, NSURL};
    objc2::rc::autoreleasepool(|_| {
        let target = NSURL::URLWithString(&NSString::from_str(url.as_str())).ok_or_else(failed)?;
        NSWorkspace::sharedWorkspace()
            .openURL(&target)
            .then_some(())
            .ok_or_else(failed)
    })
}

#[cfg(not(any(windows, target_os = "macos")))]
fn launch(_: &Url) -> Result<()> {
    Err(failed())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_untrusted_schemes_credentials_and_ambiguous_targets_before_review() {
        for value in [
            "file:///C:/x",
            "http://example.org",
            "javascript:alert(1)",
            "https://user:pass@example.org",
            "https:///example.org",
            "https://a\\b",
            "https://a\n.example",
            "https://a\"b",
        ] {
            assert!(open(value, |_| panic!("invalid target reached approval")).is_err());
        }
    }

    #[test]
    fn cancellation_never_dispatches_an_import_link() {
        let result = open("https://EXAMPLE.org/photos?a=1&b=2", |shown| {
            assert_eq!(shown, "https://example.org/photos?a=1&b=2");
            false
        });
        assert!(!result.unwrap());
    }
}
