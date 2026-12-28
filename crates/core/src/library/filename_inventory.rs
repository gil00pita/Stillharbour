//! Advisory inventory only. No file content, presence reconciliation or queued paths.
use super::*;

use super::incremental::{Stamp, compare};

struct Inventory<'a> {
    catalog: &'a Catalog,
    root: &'a RootRecord,
    filter: &'a CompiledFilter,
    data_directory: &'a Path,
    data_identity: &'a filesystem::FileIdentity,
    canceled: &'a AtomicBool,
    manual: Option<&'a ScanContext>,
    stop: &'a AtomicBool,
    files: Vec<Stamp>,
    present: u64,
    directories: u64,
    changed: u32,
    dirty: bool,
}

impl ScanContext {
    pub(super) fn count_names(&self, root: &File) -> Result<u32> {
        Inventory {
            catalog: &self.catalog,
            root: &self.root,
            filter: &self.filter,
            data_directory: &self.data_directory,
            data_identity: &self.data_identity,
            canceled: &self.canceled,
            manual: Some(self),
            stop: &self.canceled,
            files: Vec::new(),
            present: 0,
            directories: 0,
            changed: 0,
            dirty: false,
        }
        .count_names(root, PathBuf::new(), 0)
    }
}

// None means every included path, revision and directory matched the catalog.
// The result is advisory. Even a removal requires a separate authorized walk.
pub(in crate::library) fn pending_files(
    catalog: &Catalog,
    root: &RootRecord,
    parent: &File,
    data_directory: &Path,
    data_identity: &filesystem::FileIdentity,
    canceled: &AtomicBool,
    stop: &AtomicBool,
) -> Result<Option<u32>> {
    let filter = CompiledFilter::new(root.view.filter.clone())?;
    let mut inventory = Inventory {
        catalog,
        root,
        filter: &filter,
        data_directory,
        data_identity,
        canceled,
        manual: None,
        stop,
        files: Vec::new(),
        present: 0,
        directories: 0,
        changed: 0,
        dirty: false,
    };
    inventory.count_names(parent, PathBuf::new(), 0)?;
    inventory.flush()?;
    let id = root.view.id.clone();
    let (files,dirs) = catalog.call(move |db| {
        Ok(db.query_row(
            "SELECT (SELECT count(*) FROM assets WHERE root_id=?1 AND presence='present'),
                    (SELECT count(*) FROM directories WHERE root_id=?1 AND state IN ('complete','incomplete'))",
            [id], |r| Ok((r.get::<_,i64>(0)?,r.get::<_,i64>(1)?))
        )?)
    })?;
    Ok((inventory.dirty
        || inventory.changed > 0
        || inventory.present != files as u64
        || inventory.directories != dirs as u64)
        .then_some(inventory.changed))
}

impl Inventory<'_> {
    fn boundary(&self) -> Result<()> {
        if self.stop.load(Ordering::Relaxed) {
            return Err(AppError::new(ErrorCode::Busy, "Inventory stopped"));
        }
        if let Some(scan) = self.manual {
            super::super::job_control::boundary(
                self.catalog,
                &scan.job.id,
                &scan.paused,
                self.canceled,
            )?;
        }
        Ok(())
    }

    fn directory(&mut self, path: &Path, state: &'static str) -> Result<()> {
        if self.manual.is_some() {
            return Ok(());
        }
        self.directories += u64::from(state == "complete");
        if self.dirty {
            return Ok(());
        }
        let id = self.root.view.id.clone();
        let raw = native::encode_path(path);
        self.dirty = !self.catalog.call(move |db| {
            Ok(db
                .prepare_cached(
                    "SELECT 1 FROM directories WHERE root_id=? AND native_path=? AND state=?",
                )?
                .exists(rusqlite::params![id, raw, state])?)
        })?;
        Ok(())
    }

    fn file(&mut self, path: PathBuf, revision: String) -> Result<()> {
        self.files.push(Stamp { path, revision });
        if self.files.len() >= 128 {
            self.flush()?;
        }
        Ok(())
    }

    fn flush(&mut self) -> Result<()> {
        if self.files.is_empty() {
            return Ok(());
        }
        let result = compare(
            self.catalog,
            self.root,
            std::mem::take(&mut self.files),
            None,
        )?;
        self.changed = self.changed.saturating_add(result.changed.len() as u32);
        self.present += result.present;
        Ok(())
    }

    #[cfg(windows)]
    pub(super) fn count_names(
        &mut self,
        parent: &File,
        relative: PathBuf,
        depth: u32,
    ) -> Result<u32> {
        use windows_sys::Win32::Storage::FileSystem::*;
        self.boundary()?;
        if depth > 64 || self.canceled.load(Ordering::Relaxed) {
            return Err(AppError::new(ErrorCode::Busy, "Inventory incomplete"));
        }
        self.directory(&relative, "complete")?;
        let mut directory = filesystem::windows::Directory::new(parent)?;
        let mut count = 0u32;
        while let Some(entry) = directory.next()? {
            self.boundary()?;
            if self.canceled.load(Ordering::Relaxed) {
                return Err(AppError::new(ErrorCode::Busy, "Inventory stopped"));
            }
            if entry.name == "." || entry.name == ".." {
                continue;
            }
            let path = relative.join(&entry.name);
            if entry.attributes
                & (FILE_ATTRIBUTE_REPARSE_POINT
                    | FILE_ATTRIBUTE_OFFLINE
                    | FILE_ATTRIBUTE_RECALL_ON_OPEN
                    | FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS)
                != 0
            {
                self.directory(&path, "blocked")?;
                continue;
            }
            let hidden = entry.attributes & FILE_ATTRIBUTE_HIDDEN != 0
                || entry.name.to_string_lossy().starts_with('.');
            if entry.attributes & FILE_ATTRIBUTE_DIRECTORY != 0 {
                if self.filter.directory_reason(&path, hidden).is_some()
                    || self.root.path.join(&path).starts_with(self.data_directory)
                    || (self.root.identity.volume == self.data_identity.volume
                        && entry.file_id == self.data_identity.file)
                {
                    self.directory(&path, "excluded")?;
                    continue;
                }
                let child = filesystem::windows::child(parent, &entry.name, true)?;
                let identity = filesystem::identity(&child)?;
                if identity.volume != self.root.identity.volume || identity.file != entry.file_id {
                    return Err(AppError::new(
                        ErrorCode::Conflict,
                        "Directory changed during inventory",
                    ));
                }
                count = count.saturating_add(self.count_names(&child, path, depth + 1)?);
            } else if self
                .filter
                .file_reason(&path, hidden, entry.bytes, None)
                .is_none()
            {
                if self.manual.is_none() {
                    self.file(
                        path,
                        native::entry_revision(self.root.identity.volume, &entry)?,
                    )?;
                }
                count = count.saturating_add(1);
            }
        }
        Ok(count)
    }

    #[cfg(unix)]
    pub(super) fn count_names(
        &mut self,
        parent: &File,
        relative: PathBuf,
        depth: u32,
    ) -> Result<u32> {
        use rustix::fs::{AtFlags, Dir, statat};
        use std::os::unix::ffi::OsStrExt;
        self.boundary()?;
        if depth > 64 || self.canceled.load(Ordering::Relaxed) {
            return Err(AppError::new(ErrorCode::Busy, "Inventory incomplete"));
        }
        let mut count = 0u32;
        self.directory(&relative, "complete")?;
        for entry in Dir::read_from(parent).map_err(std::io::Error::from)? {
            self.boundary()?;
            if self.canceled.load(Ordering::Relaxed) {
                return Err(AppError::new(ErrorCode::Busy, "Inventory stopped"));
            }
            let entry = entry.map_err(std::io::Error::from)?;
            let name = entry.file_name();
            if name.to_bytes() == b"." || name.to_bytes() == b".." {
                continue;
            }
            let path = relative.join(std::ffi::OsStr::from_bytes(name.to_bytes()));
            let stat =
                statat(parent, name, AtFlags::SYMLINK_NOFOLLOW).map_err(std::io::Error::from)?;
            let mode = stat.st_mode as u32 & libc::S_IFMT as u32;
            let hidden_name = name.to_bytes().first() == Some(&b'.');
            #[cfg(target_os = "macos")]
            let (hidden, placeholder) = (
                hidden_name || stat.st_flags & libc::UF_HIDDEN != 0,
                stat.st_flags & 0x40000000 != 0,
            );
            #[cfg(not(target_os = "macos"))]
            let (hidden, placeholder) = (hidden_name, false);
            if placeholder {
                if self.manual.is_none()
                    && mode == libc::S_IFREG as u32
                    && self
                        .filter
                        .file_reason(&path, hidden, stat.st_size as u64, None)
                        .is_none()
                {
                    self.file(path, placeholder_revision(&stat))?;
                }
                continue;
            }
            if mode == libc::S_IFDIR as u32 {
                if self.filter.directory_reason(&path, hidden).is_some()
                    || self.root.path.join(&path).starts_with(self.data_directory)
                    || (stat.st_dev as u64 == self.data_identity.volume
                        && stat.st_ino as u64 == self.data_identity.file)
                {
                    self.directory(&path, "excluded")?;
                    continue;
                }
                let child = native::child_file(parent, name, true)?;
                count = count.saturating_add(self.count_names(&child, path, depth + 1)?);
            } else if mode == libc::S_IFREG as u32
                && self
                    .filter
                    .file_reason(&path, hidden, stat.st_size as u64, None)
                    .is_none()
            {
                if self.manual.is_none() {
                    self.file(
                        path,
                        native::revision(&native::child_file(parent, name, false)?)?,
                    )?;
                }
                count = count.saturating_add(1);
            } else if mode != libc::S_IFREG as u32 {
                self.directory(&path, "blocked")?;
            }
        }
        Ok(count)
    }
}
