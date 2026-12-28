//! Windows enumeration adapter for the existing read-only scan orchestration.
use super::super::store::Discovery;
use super::*;
use windows_sys::Win32::Storage::FileSystem::*;

impl ScanContext {
    pub(super) fn walk(
        &mut self,
        parent: File,
        relative: PathBuf,
        depth: u32,
        runtime: &tokio::runtime::Runtime,
    ) -> Result<()> {
        self.boundary()?;
        if self.canceled.load(Ordering::Relaxed) {
            return Ok(());
        }
        store::directory(
            &self.catalog,
            self.root.view.id.clone(),
            relative.clone(),
            self.job.id.clone(),
            "incomplete".into(),
        )?;
        if depth > 64 {
            self.issue(
                &relative,
                AppError::new(
                    ErrorCode::Unsupported,
                    "Directory exceeds the 64-level traversal limit.",
                ),
            )?;
            return Ok(());
        }
        let mut directory = match filesystem::windows::Directory::new(&parent) {
            Ok(directory) => directory,
            Err(error) => {
                self.issue(&relative, error)?;
                return Ok(());
            }
        };
        let mut complete = true;
        loop {
            self.boundary()?;
            if self.canceled.load(Ordering::Relaxed) {
                complete = false;
                break;
            }
            let entry = match directory.next() {
                Ok(Some(entry)) => entry,
                Ok(None) => break,
                Err(error) => {
                    self.issue(&relative, error)?;
                    complete = false;
                    break;
                }
            };
            if entry.name == "." || entry.name == ".." {
                continue;
            }
            let path = relative.join(&entry.name);
            let is_directory = entry.attributes & FILE_ATTRIBUTE_DIRECTORY != 0;
            let hidden = entry.attributes & FILE_ATTRIBUTE_HIDDEN != 0
                || entry.name.to_string_lossy().starts_with('.');
            if entry.attributes
                & (FILE_ATTRIBUTE_REPARSE_POINT
                    | FILE_ATTRIBUTE_OFFLINE
                    | FILE_ATTRIBUTE_RECALL_ON_OPEN
                    | FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS)
                != 0
            {
                self.skipped = self.skipped.saturating_add(1);
                self.errors = self.errors.saturating_add(1);
                store::issue(
                    &self.catalog,
                    self.job.id.clone(),
                    path.to_string_lossy().into_owned(),
                    "SkippedWithIssue".into(),
                    "A link, reparse point or cloud placeholder was not traversed or downloaded."
                        .into(),
                )?;
                store::uncertain(
                    &self.catalog,
                    self.root.view.id.clone(),
                    path.clone(),
                    self.job.id.clone(),
                )?;
                store::directory(
                    &self.catalog,
                    self.root.view.id.clone(),
                    path,
                    self.job.id.clone(),
                    "blocked".into(),
                )?;
                continue;
            }
            if is_directory {
                let managed = self.root.identity.volume == self.data_identity.volume
                    && entry.file_id == self.data_identity.file;
                if managed
                    || self.root.path.join(&path).starts_with(&self.data_directory)
                    || self.filter.directory_reason(&path, hidden).is_some()
                {
                    self.excluded(
                        &path,
                        self.filter
                            .directory_reason(&path, hidden)
                            .unwrap_or("Application data excluded"),
                    )?;
                    store::directory(
                        &self.catalog,
                        self.root.view.id.clone(),
                        path,
                        self.job.id.clone(),
                        "excluded".into(),
                    )?;
                    continue;
                }
                match filesystem::windows::child(&parent, &entry.name, true) {
                    Ok(child) => {
                        let identity = filesystem::identity(&child)?;
                        if identity.volume != self.root.identity.volume
                            || identity.file != entry.file_id
                        {
                            self.issue(
                                &path,
                                AppError::new(
                                    ErrorCode::Conflict,
                                    "Directory identity changed during enumeration.",
                                ),
                            )?;
                            store::directory(
                                &self.catalog,
                                self.root.view.id.clone(),
                                path,
                                self.job.id.clone(),
                                "incomplete".into(),
                            )?;
                        } else {
                            self.walk(child, path, depth + 1, runtime)?;
                        }
                    }
                    Err(error) => {
                        self.issue(&path, error)?;
                        store::directory(
                            &self.catalog,
                            self.root.view.id.clone(),
                            path,
                            self.job.id.clone(),
                            "incomplete".into(),
                        )?;
                    }
                }
                continue;
            }
            if let Some(reason) = self.filter.file_reason(&path, hidden, entry.bytes, None) {
                self.excluded(&path, reason)?;
                continue;
            }
            if self.incremental {
                let revision = native::entry_revision(self.root.identity.volume, &entry)?;
                self.observe(incremental::Stamp { path, revision }, runtime)?;
                continue;
            }
            let result = (|| -> Result<Discovery> {
                let file = filesystem::windows::child(&parent, &entry.name, false)?;
                let identity = filesystem::identity(&file)?;
                if identity.volume != self.root.identity.volume || identity.file != entry.file_id {
                    return Err(AppError::new(
                        ErrorCode::Conflict,
                        "File identity changed during enumeration.",
                    ));
                }
                discover_file(file, &path, None)
            })();
            match result {
                Ok(entry) => {
                    self.batch.push(entry);
                    self.discovered = self.discovered.saturating_add(1);
                }
                Err(error) => {
                    self.processed_files = self.processed_files.saturating_add(1);
                    self.issue(&path, error)?;
                    store::uncertain(
                        &self.catalog,
                        self.root.view.id.clone(),
                        path,
                        self.job.id.clone(),
                    )?;
                }
            }
            if self.batch.len() >= 32 {
                self.flush(runtime)?;
            }
        }
        self.flush(runtime)?;
        if complete {
            store::directory(
                &self.catalog,
                self.root.view.id.clone(),
                relative,
                self.job.id.clone(),
                "complete".into(),
            )?;
        }
        Ok(())
    }
}
