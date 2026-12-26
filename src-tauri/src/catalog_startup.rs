//! One explicit foreground authorization attempt; never an automatic prompt loop.
use std::{path::Path, sync::Arc};
use stillharbour_core::{
    catalog::{Catalog, current_schema_fingerprint},
    catalog_restore::activation::{ActivationStore, StartupSelection},
    domain::{AppError, ErrorCode, Result},
};

// Share scans across worktrees without nesting dev data inside a release catalog.
#[cfg(all(debug_assertions, not(feature = "desktop-test")))]
pub fn development_directory(app_data: &Path) -> std::path::PathBuf {
    app_data.with_added_extension("dev")
}

pub struct OpenedCatalog {
    pub activation: Arc<ActivationStore>,
    pub selection: Arc<StartupSelection>,
    pub catalog: Arc<Catalog>,
}

pub fn open(
    data: &Path,
    linked: bool,
    confirm: impl FnOnce(&str) -> bool,
) -> Result<OpenedCatalog> {
    let activation = Arc::new(ActivationStore::open(data)?);
    let selection = Arc::new(select(
        || {
            if linked {
                activation.existing_selection()
            } else {
                activation.startup_selection()
            }
        },
        confirm,
        || activation.authorize_startup_access(),
    )?);
    selection.revalidate()?;
    let open_bound = if selection.creation_allowed {
        Catalog::open_bound_seed
    } else {
        Catalog::open_bound_existing
    };
    let catalog = Arc::new(open_bound(
        selection.path.clone(),
        selection.identity.clone(),
        selection.volume.clone(),
    )?);
    selection.revalidate()?;
    if catalog.schema_fingerprint()? != current_schema_fingerprint()? {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            "The selected catalog schema does not match the compiled application schema; no library workers were started.",
        ));
    }
    activation.confirm_initialized(&selection)?;
    catalog.retain_native_owner(Arc::new((activation.clone(), selection.clone())))?;
    Ok(OpenedCatalog {
        activation,
        selection,
        catalog,
    })
}

pub fn select<T>(
    mut selection: impl FnMut() -> Result<T>,
    confirm: impl FnOnce(&str) -> bool,
    authorize: impl FnOnce() -> Result<()>,
) -> Result<T> {
    match selection() {
        Err(error) if error.code == ErrorCode::CredentialAccessRequired => {
            if !confirm(&error.message) {
                return Err(error);
            }
            authorize()?;
            selection()
        }
        result => result,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;

    #[cfg(all(debug_assertions, not(feature = "desktop-test")))]
    #[test]
    fn development_reopens_the_same_local_catalog_outside_release_data() {
        let local = tempfile::tempdir().unwrap();
        let release = local.path().join("local.stillharbour.foundation");
        let dev = development_directory(&release);
        assert_eq!(dev, local.path().join("local.stillharbour.foundation.dev"));
        std::fs::create_dir(&dev).unwrap();
        let launch =
            || Catalog::open(development_directory(&release).join("catalog.sqlite")).unwrap();
        let id = launch().summary().unwrap().id;
        assert_eq!(launch().summary().unwrap().id, id);
        assert!(!release.exists());
    }

    fn locked() -> AppError {
        AppError::new(
            ErrorCode::CredentialAccessRequired,
            "Keychain permission required",
        )
    }
    #[test]
    fn successful_startup_never_requests_password_or_authorization() {
        assert_eq!(
            select(
                || Ok(7),
                |_| panic!("no prompt"),
                || panic!("no authorization")
            )
            .unwrap(),
            7
        );
    }
    #[test]
    fn explicit_authorization_retries_the_real_selection_once() {
        let authorized = Cell::new(false);
        let calls = Cell::new(0);
        assert_eq!(
            select(
                || {
                    calls.set(calls.get() + 1);
                    if authorized.get() {
                        Ok(7)
                    } else {
                        Err(locked())
                    }
                },
                |_| true,
                || {
                    authorized.set(true);
                    Ok(())
                },
            )
            .unwrap(),
            7
        );
        assert_eq!(calls.get(), 2);
    }
    #[test]
    fn denied_authorization_cannot_loop_or_create_a_fallback_catalog() {
        let calls = Cell::new(0);
        let result: Result<()> = select(
            || {
                calls.set(calls.get() + 1);
                Err(locked())
            },
            |_| true,
            || Ok(()),
        );
        assert_eq!(
            result.unwrap_err().code,
            ErrorCode::CredentialAccessRequired
        );
        assert_eq!(calls.get(), 2);
    }
    #[test]
    fn canceled_prompt_and_failed_authorization_do_not_retry() {
        for confirmed in [false, true] {
            let calls = Cell::new(0);
            let result: Result<()> = select(
                || {
                    calls.set(calls.get() + 1);
                    Err(locked())
                },
                |_| confirmed,
                || Err(locked()),
            );
            assert!(result.is_err());
            assert_eq!(calls.get(), 1);
        }
    }
    #[test]
    fn catalog_errors_never_offer_keychain_authorization() {
        let result: Result<()> = select(
            || Err(AppError::new(ErrorCode::Conflict, "stale catalog selector")),
            |_| panic!("not a Keychain error"),
            || panic!("no authorization"),
        );
        assert_eq!(result.unwrap_err().code, ErrorCode::Conflict);
    }
}
