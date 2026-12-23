//! Read-only destination identity/overlap observations. No destination writes,
//! name reservation, capacity promise, persistence or execution authority.
use super::{Library, filters::invalid, native, store};
use crate::filesystem::DirectoryChain;
use crate::{
    domain::{AppError, ErrorCode, Result},
    filesystem::FileIdentity,
    organization::{OrganizationDestinationReview, OrganizationTemplate},
};
use std::path::{Path, PathBuf};
mod targets;
fn same(left: &FileIdentity, right: &FileIdentity) -> bool {
    left.volume == right.volume && left.file == right.file
}

/// A saved external destination can become a library between review and
/// execution. Recheck after admission, while registration and mode changes
/// on overlapping directories are excluded by the same process-wide registry.
pub(crate) fn protect_read_only_roots(
    catalog: &crate::catalog::Catalog,
    lease: &crate::jobs::operation_locks::Lease,
) -> Result<()> {
    check_write_directories(catalog, lease, |_| false)
}

pub(super) fn check_write_directories(
    catalog: &crate::catalog::Catalog,
    lease: &crate::jobs::operation_locks::Lease,
    restoring: impl Fn(&store::RootRecord) -> bool,
) -> Result<()> {
    if lease.write_directories().next().is_none() {
        return Ok(());
    }
    for root in store::roots(catalog)? {
        if root.view.mode != super::model::RootMode::Referenced {
            continue;
        }
        let conflict = || {
            AppError::new(
                ErrorCode::Conflict,
                "The output must be separate from every read-only library. Reconnect any unavailable folders and review the destination again.",
            )
        };
        let chain = match DirectoryChain::open(&root.path) {
            Ok(chain) => chain,
            Err(_)
                if lease.write_directories().all(|output| {
                    output
                        .identities()
                        .iter()
                        .all(|id| id.volume != root.identity.volume)
                }) =>
            {
                continue;
            }
            Err(_) if restoring(&root) && missing_source_is_separate(&root, lease)? => continue,
            Err(_) => return Err(conflict()),
        };
        if !same(chain.identity(), &root.identity)
            || native::volume_token(chain.leaf())? != root.volume
            || lease
                .write_directories()
                .any(|output| output.overlaps(&chain))
        {
            return Err(conflict());
        }
    }
    Ok(())
}

// A restore can be needed precisely because the original folder is gone.
// Require a readable native parent and a confirmed missing entry. A moved
// original is still protected by its retained identity in each write chain.
fn missing_source_is_separate(
    root: &store::RootRecord,
    lease: &crate::jobs::operation_locks::Lease,
) -> Result<bool> {
    let (Some(path), Some(name)) = (root.path.parent(), root.path.file_name()) else {
        return Ok(false);
    };
    let parent = DirectoryChain::open(path)?;
    if native::volume_token(parent.leaf())? != root.volume
        || lease.write_directories().any(|output| {
            output
                .identities()
                .iter()
                .any(|id| same(id, &root.identity))
                || parent
                    .identities()
                    .iter()
                    .any(|id| same(id, output.identity()))
        })
    {
        return Ok(false);
    }
    #[cfg(windows)]
    {
        Ok(crate::filesystem::windows::destination_entry(parent.leaf(), name)?.is_none())
    }
    #[cfg(unix)]
    {
        use rustix::fs::{AtFlags, statat};
        match statat(parent.leaf(), name, AtFlags::SYMLINK_NOFOLLOW) {
            Ok(_) => Ok(false),
            Err(rustix::io::Errno::NOENT) => Ok(true),
            Err(error) => Err(std::io::Error::from(error).into()),
        }
    }
}

fn directory_chain(path: &Path) -> Result<DirectoryChain> {
    if path.components().any(|component| {
        component
            .as_os_str()
            .to_string_lossy()
            .to_ascii_lowercase()
            .ends_with(".photoslibrary")
    }) {
        return Err(invalid(
            "Choose an ordinary destination outside Apple Photos library packages.",
        ));
    }
    DirectoryChain::open(path)
}

impl Library {
    /// A saved preference is a catalog-scoped hint, never write authority.
    /// Offline managed roots may remain preferred until explicitly reconnected.
    pub fn validate_import_destination_preference(
        &self,
        catalog_id: &str,
        root_id: String,
    ) -> Result<()> {
        crate::operations::validate_id(&root_id)?;
        if self.catalog.summary()?.id != catalog_id
            || !store::root_exists(&self.catalog, root_id.clone())?
        {
            return Err(invalid(
                "Choose a preferred import destination in the current catalog.",
            ));
        }
        if store::root(&self.catalog, root_id)?.view.mode != super::model::RootMode::Managed {
            return Err(invalid(
                "A referenced library cannot be the preferred import destination. Its grant is unchanged.",
            ));
        }
        Ok(())
    }
    pub fn organization_destination(
        &self,
        asset_ids: Vec<String>,
        template: OrganizationTemplate,
        preview_fingerprint: String,
        path: PathBuf,
        expected: (FileIdentity, String),
    ) -> Result<OrganizationDestinationReview> {
        self.organization_destination_for_root(
            asset_ids,
            template,
            preview_fingerprint,
            path,
            expected,
            None,
        )
    }
    pub fn organization_destination_for_root(
        &self,
        asset_ids: Vec<String>,
        template: OrganizationTemplate,
        preview_fingerprint: String,
        path: PathBuf,
        expected: (FileIdentity, String),
        destination_root_id: Option<String>,
    ) -> Result<OrganizationDestinationReview> {
        if let Some(id) = &destination_root_id {
            crate::operations::validate_id(id)?;
        }
        let _admission = self.destination_gate.try_lock().map_err(|_| {
            AppError::new(
                ErrorCode::Busy,
                "A destination review is already running. Try again after it finishes.",
            )
        })?;
        let conflict = || {
            AppError::new(
                ErrorCode::Conflict,
                "The preview or folder identity changed. Build a fresh preview and choose the destination again.",
            )
        };
        // Rebuild from backend-owned snapshots; never trust renderer rows/paths.
        let preview = self.organization_preview(asset_ids.clone(), template.clone())?;
        if preview.fingerprint != preview_fingerprint {
            return Err(conflict());
        }
        if destination_root_id
            .as_ref()
            .is_some_and(|id| preview.rows.iter().any(|row| &row.root_id == id))
        {
            return Err(invalid(
                "The destination library must be separate from every selected source library.",
            ));
        }
        // Picker paths may contain Windows short-name/case aliases. Resolve
        // spelling, then independently open every resolved component and bind
        // the final identity/volume to the picker observation. Canonicalization
        // alone is never authorization, and this grants no execution authority.
        let selected_path = path;
        // Apply the existing no-recall/reparse/placeholder guard before asking
        // the OS to resolve spelling, and retain that selected object as well.
        let selected = native::open_root(&selected_path, Some(&expected.0))?;
        if native::volume_token(&selected)? != expected.1 {
            return Err(conflict());
        }
        let path = selected_path.canonicalize()?;
        let destination = directory_chain(&path)?;
        let volume = native::volume_token(destination.leaf())?;
        if !same(destination.identity(), &expected.0) || volume != expected.1 {
            return Err(conflict());
        }
        let managed = directory_chain(&self.options.data_directory)?;
        if destination.overlaps(&managed) {
            return Err(invalid(
                "Choose a destination separate from application catalog and cache folders.",
            ));
        }
        let roots = store::roots(&self.catalog)?;
        if roots.len() > 32 {
            return Err(invalid("Too many library roots for destination review."));
        }
        let mut evidence = Vec::new();
        let mut held = Vec::new();
        let mut selected_root_found = destination_root_id.is_none();
        for root in roots {
            // Offline/inaccessible/replaced roots cannot prove nonoverlap.
            let chain = directory_chain(&root.path).map_err(|error| AppError::new(error.code.clone(),
                "Every indexed root must be accessible for destination overlap review. Reconnect or relink unavailable roots.").caused_by(error))?;
            if !same(chain.identity(), &root.identity)
                || native::volume_token(chain.leaf())? != root.volume
            {
                return Err(conflict());
            }
            let selected_root = destination_root_id.as_ref() == Some(&root.view.id);
            if selected_root {
                if root.view.mode != super::model::RootMode::Managed
                    || root.view.availability != "online"
                    || !same(destination.identity(), chain.identity())
                {
                    return Err(invalid(
                        "Choose the selected online managed library's root itself. A referenced library, child or ancestor cannot receive this grant.",
                    ));
                }
                super::original_jobs::require_reconciled_root(&self.catalog, root.view.id.clone())?;
                selected_root_found = true;
            } else if destination.overlaps(&chain) {
                return Err(AppError::new(
                    ErrorCode::Conflict,
                    "Choose a destination outside every indexed library, with no ancestor or descendant overlap.",
                ));
            }
            evidence.push((
                root.view.id,
                native::encode_path(&root.path),
                root.volume,
                root.identity.volume,
                root.identity.file,
            ));
            held.push(chain);
        }
        if !selected_root_found {
            return Err(invalid(
                "The selected destination library no longer exists. Review another destination.",
            ));
        }
        let (targets, target_evidence) = targets::review(destination.leaf(), &preview.rows)?;
        let space = crate::filesystem::volume_probe(&path)?;
        // A read-only review is an observation, not a reservation. Check the
        // selected path again and reject catalog changes during native work.
        let current_selected = native::open_root(&selected_path, Some(&expected.0))?;
        if native::volume_token(&current_selected)? != volume {
            return Err(conflict());
        }
        let current = directory_chain(&selected_path.canonicalize()?)?;
        if !same(current.identity(), destination.identity())
            || native::volume_token(current.leaf())? != volume
        {
            return Err(conflict());
        }
        let current_preview = self.organization_preview(asset_ids, template)?;
        if current_preview.fingerprint != preview_fingerprint {
            return Err(conflict());
        }
        let mut bytes = serde_json::to_vec(&(
            "organization-destination-v2-target-observations",
            &preview_fingerprint,
            native::encode_path(&path),
            &volume,
            destination.identity().volume,
            destination.identity().file,
            evidence,
            target_evidence,
        ))
        .map_err(|e| invalid("Could not fingerprint destination observations.").caused_by(e))?;
        // Preserve historical external-folder fingerprints exactly. An explicit
        // managed-root grant is a separate, digest-bound policy observation.
        if let Some(id) = destination_root_id {
            bytes.extend_from_slice(
                &serde_json::to_vec(&("managed-destination-root-v1", id))
                    .map_err(|e| invalid("Invalid destination root policy.").caused_by(e))?,
            );
        }
        Ok(OrganizationDestinationReview {
            preview_fingerprint,
            catalog_revision: preview.catalog_revision,
            destination_path: path.to_string_lossy().into_owned(),
            fingerprint: blake3::hash(&bytes).to_hex().to_string(),
            execution_available: false,
            persisted: false,
            targets,
            available_bytes: space.available_bytes.to_string(),
            total_bytes: space.total_bytes.to_string(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn held_directory_chains_detect_overlap_and_leave_siblings_separate() {
        let fixture = tempfile::tempdir().unwrap();
        std::fs::create_dir(fixture.path().join("source")).unwrap();
        std::fs::create_dir(fixture.path().join("destination")).unwrap();
        // Canonical fixture path avoids the macOS /var temporary-directory alias.
        let base = fixture.path().canonicalize().unwrap();
        let parent = directory_chain(&base).unwrap();
        let source = directory_chain(&base.join("source")).unwrap();
        let destination = directory_chain(&base.join("destination")).unwrap();
        assert!(parent.overlaps(&source));
        assert!(source.overlaps(&parent));
        assert!(source.overlaps(&source));
        assert!(!source.overlaps(&destination));
        assert!(directory_chain(Path::new("relative")).is_err());
        assert!(directory_chain(&base.join("missing")).is_err());
        // Verbatim Windows PathBuf::join normalizes away '..'. Preserve the
        // raw spelling here to exercise rejection rather than that normalization.
        let mut traversal = base.as_os_str().to_os_string();
        traversal.push(format!(
            "{0}source{0}..{0}destination",
            std::path::MAIN_SEPARATOR
        ));
        assert!(directory_chain(Path::new(&traversal)).is_err());
    }

    #[test]
    fn destination_ipc_rejects_renderer_paths_and_execution_authority() {
        let valid = serde_json::json!({"kind":"organization_destination", "selection_id":"opaque",
            "asset_ids":[], "template":{"pattern":"{original_stem}.{ext}","event":"","missingDate":"undated"},
            "preview_fingerprint":"fingerprint"});
        assert!(
            serde_json::from_value::<super::super::model::LibraryRequest>(valid.clone()).is_ok()
        );
        for field in ["path", "destination_path", "approved", "execute", "rows"] {
            let mut hostile = valid.clone();
            hostile[field] = serde_json::json!("unapproved");
            assert!(
                serde_json::from_value::<super::super::model::LibraryRequest>(hostile).is_err()
            );
        }
    }

    #[test]
    fn directory_chain_refuses_a_link_in_an_ancestor() {
        let fixture = tempfile::tempdir().unwrap();
        let base = fixture.path().canonicalize().unwrap();
        let target = base.join("target");
        std::fs::create_dir_all(target.join("nested")).unwrap();
        std::fs::write(target.join("preserved"), b"source bytes").unwrap();
        let link = base.join("alias");
        #[cfg(unix)]
        std::os::unix::fs::symlink(&target, &link).unwrap();
        #[cfg(windows)]
        assert!(std::process::Command::new("powershell.exe")
            .args(["-NoProfile", "-NonInteractive", "-Command", "$ErrorActionPreference='Stop'; New-Item -ItemType Junction -Path $env:STILLHARBOUR_TEST_JUNCTION -Target $env:STILLHARBOUR_TEST_TARGET | Out-Null"])
            .env("STILLHARBOUR_TEST_JUNCTION", &link).env("STILLHARBOUR_TEST_TARGET", &target).status().unwrap().success());
        assert!(directory_chain(&link.join("nested")).is_err());
        assert_eq!(
            std::fs::read(target.join("preserved")).unwrap(),
            b"source bytes"
        );
    }
}
