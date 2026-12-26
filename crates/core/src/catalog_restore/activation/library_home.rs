//! New local libraries keep native activation data beside a disjoint media root.
use super::*;
use crate::{
    catalog::{Catalog, current_schema_fingerprint},
    library::{
        filters::{CompiledFilter, invalid},
        model::{RootMode, ScanFilter},
        store,
    },
};

const HOME: &str = ".stillharbour";
const LINK: &str = "library-home.json";
const LAYOUTS: [&str; 3] = [
    "{capture:%Y}/{original_stem}.{ext}",
    "{capture:%Y}/{capture:%m}/{original_stem}.{ext}",
    "{capture:%Y}/{capture:%m}/{capture:%d}/{original_stem}.{ext}",
];

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Home {
    label: String,
    directory: Vec<u8>,
    identity: FileIdentity,
    volume: String,
    layout: String,
    nonce: String,
}

fn local(path: &Path, chain: &DirectoryChain) -> Result<()> {
    if path.components().any(|part| {
        let name = part.as_os_str().to_string_lossy().to_ascii_lowercase();
        name.ends_with(".photoslibrary")
            || name.starts_with("onedrive")
            || matches!(
                name.as_str(),
                "icloud drive"
                    | "icloud photos"
                    | "iclouddrive"
                    | "mobile documents"
                    | "cloudstorage"
                    | "dropbox"
                    | "google drive"
                    | "googledrive"
            )
    }) {
        return Err(invalid(
            "Choose a local folder outside photo packages and cloud sync folders.",
        ));
    }
    #[cfg(target_os = "macos")]
    {
        use std::os::fd::AsRawFd;
        let mut info = std::mem::MaybeUninit::<libc::statfs>::uninit();
        // SAFETY: the descriptor is held and the output is read only after success.
        if unsafe { libc::fstatfs(chain.leaf().as_raw_fd(), info.as_mut_ptr()) } != 0 {
            return Err(std::io::Error::last_os_error().into());
        }
        // SAFETY: fstatfs filled the structure above.
        if unsafe { info.assume_init() }.f_flags & (libc::MNT_LOCAL as u32) == 0 {
            return Err(invalid("Choose a local disk for the library database."));
        }
    }
    native::volume_token(chain.leaf())?;
    Ok(())
}

fn empty(file: &File) -> Result<()> {
    let occupied = || {
        invalid(
            "This folder contains files or folders. Choose an empty folder for the library, then use Import for existing photos.",
        )
    };
    #[cfg(windows)]
    {
        let mut entries = filesystem::windows::Directory::new(file)?;
        while let Some(entry) = entries.next()? {
            if entry.name != "." && entry.name != ".." {
                return Err(occupied());
            }
        }
    }
    #[cfg(unix)]
    for entry in rustix::fs::Dir::read_from(file).map_err(std::io::Error::from)? {
        let entry = entry.map_err(std::io::Error::from)?;
        if !matches!(entry.file_name().to_bytes(), b"." | b"..") {
            return Err(occupied());
        }
    }
    Ok(())
}

fn destination(
    data: &Path,
    path: &Path,
    expected: &(FileIdentity, String),
) -> Result<DirectoryChain> {
    let chain = root(path)?;
    local(path, &chain)?;
    if !same(chain.identity(), &expected.0)
        || native::volume_token(chain.leaf())? != expected.1
        || chain.overlaps(&root(data)?)
        || path.parent().is_none()
    {
        return Err(invalid(
            "Choose a separate, unchanged local folder outside application data.",
        ));
    }
    empty(chain.leaf())?;
    Ok(chain)
}

pub fn check(data: &Path, path: &Path, expected: &(FileIdentity, String)) -> Result<()> {
    destination(data, path, expected).map(drop)
}

pub fn pristine(catalog: &Catalog) -> Result<bool> {
    Ok(store::revision(catalog)? == "0" && store::roots(catalog)?.is_empty())
}

/// A transferred library is a media source only. Never resolve paths, permissions,
/// scripts or database records from the selected folder's untrusted metadata.
pub struct Import {
    parent: PathBuf,
    parent_id: FileIdentity,
    marker_digest: String,
    pub(crate) photos: PathBuf,
    pub(crate) expected: (FileIdentity, String),
    pub(crate) label: String,
}

impl Import {
    pub fn photos(&self) -> &Path {
        &self.photos
    }

    pub(crate) fn revalidate(&self) -> Result<()> {
        let current = inspect(&self.parent)?;
        if !same(&self.parent_id, &current.parent_id)
            || self.marker_digest != current.marker_digest
            || !same(&self.expected.0, &current.expected.0)
            || self.expected.1 != current.expected.1
        {
            return Err(invalid("The library changed. Choose it again."));
        }
        Ok(())
    }
}

pub fn inspect(folder: &Path) -> Result<Import> {
    let invalid_home = || {
        invalid(
            "Select a Stillharbour library containing Photos and the hidden .stillharbour folder. For ordinary folders, use Import photo folder.",
        )
    };
    let selected = DirectoryChain::open(folder)?;
    let parent = folder.canonicalize()?;
    let chain = DirectoryChain::open(&parent)?;
    if !same(selected.identity(), chain.identity()) {
        return Err(invalid_home());
    }
    let home = parent.join(HOME);
    let (bytes, _marker, _directory) =
        read_bytes(&home.join(LINK), 512 * 1024).map_err(|_| invalid_home())?;
    let record: Home = serde_json::from_slice(&bytes).map_err(|_| invalid_home())?;
    if uuid::Uuid::parse_str(&record.nonce).is_err()
        || !LAYOUTS.contains(&record.layout.as_str())
        || record.label.trim().is_empty()
        || record.label.len() > 128
        || record.label.chars().any(char::is_control)
    {
        return Err(invalid_home());
    }
    // Check only the fixed header. Never connect SQLite to a foreign database.
    let mut file = compatible(&home.join(DEFAULT_CATALOG)).map_err(|_| invalid_home())?;
    let mut header = [0; 16];
    file.read_exact(&mut header).map_err(|_| invalid_home())?;
    if &header != b"SQLite format 3\0" || filesystem::identity(&file)?.links != 1 {
        return Err(invalid_home());
    }
    let photos = parent.join("Photos");
    let media = DirectoryChain::open(&photos).map_err(|_| invalid_home())?;
    Ok(Import {
        parent,
        parent_id: chain.identity().clone(),
        marker_digest: hash(&bytes),
        photos,
        expected: (
            media.identity().clone(),
            native::volume_token(media.leaf())?,
        ),
        label: record.label,
    })
}

/// Never create or adopt a replacement when a previously linked home is unavailable.
pub fn resolve(data: &Path) -> Result<Option<(PathBuf, String)>> {
    let link = data.join(LINK);
    if !present(&link)? {
        return Ok(None);
    }
    let bytes = read_bytes(&link, 512 * 1024)?.0;
    let home: Home = serde_json::from_slice(&bytes).map_err(|_| blocked())?;
    let path = native::decode_path(&home.directory)?;
    if path.file_name() != Some(std::ffi::OsStr::new(HOME))
        || !LAYOUTS.contains(&home.layout.as_str())
    {
        return Err(blocked());
    }
    let chain = root(&path)?;
    local(&path, &chain)?;
    if !same(chain.identity(), &home.identity)
        || native::volume_token(chain.leaf())? != home.volume
        || chain.overlaps(&root(data)?)
        || read_bytes(&path.join(LINK), 512 * 1024)?.0 != bytes
        || !present(&path.join(DEFAULT_CATALOG))?
        || !present(&path.join("catalog-restores/initial-creation.json"))?
        || !present(&path.join("catalog-restores/owner.json"))?
    {
        return Err(blocked());
    }
    Ok(Some((path, home.layout)))
}

pub struct Creation {
    pub label: String,
    pub layout: String,
    pub filter: ScanFilter,
}

pub fn create(
    data: &Path,
    path: &Path,
    expected: (FileIdentity, String),
    draft: Creation,
) -> Result<String> {
    if !LAYOUTS.contains(&draft.layout.as_str())
        || draft.label.trim().is_empty()
        || draft.label.len() > 128
        || draft.label.chars().any(char::is_control)
    {
        return Err(invalid(
            "Choose a folder structure and a valid library name of up to 128 bytes.",
        ));
    }
    CompiledFilter::new(draft.filter.clone())?;
    if present(&data.join(LINK))? {
        return Err(invalid(
            "A library is already configured. Reopen Stillharbour.",
        ));
    }
    let _selection = destination(data, path, &expected)?;
    let path = path.canonicalize()?;
    let chain = destination(data, &path, &expected)?;
    let parent = bridge::Root::existing(path, expected.0, expected.1);
    let home = bridge::make_directory(&parent, HOME)?;
    let held = root(&home.path)?;
    if !same(held.identity(), &home.identity) {
        return Err(blocked());
    }
    empty(held.leaf())?;
    let descriptor = Home {
        label: draft.label.trim().to_owned(),
        directory: native::encode_path(&home.path),
        identity: home.identity.clone(),
        volume: home.volume.clone(),
        layout: draft.layout,
        nonce: uuid::Uuid::new_v4().to_string(),
    };
    let bytes = encode(&descriptor)?;
    bridge::write_new(&home, LINK, &bytes)?;
    let photos = bridge::make_directory(&parent, "Photos")?;
    let activation = ActivationStore::open(&home.path)?;
    let selection = activation.startup_selection()?;
    if !selection.creation_allowed {
        return Err(blocked());
    }
    selection.revalidate()?;
    let catalog = Catalog::open_bound_seed(
        selection.path.clone(),
        selection.identity.clone(),
        selection.volume.clone(),
    )?;
    if catalog.schema_fingerprint()? != current_schema_fingerprint()? || !pristine(&catalog)? {
        return Err(blocked());
    }
    empty(&photos.source()?)?;
    store::add_root(
        &catalog,
        photos.path,
        photos.identity,
        photos.volume,
        draft.label.trim().to_owned(),
        RootMode::Managed,
        draft.filter,
    )?;
    selection.revalidate()?;
    activation.confirm_initialized(&selection)?;
    let id = catalog.summary()?.id;
    if !same(chain.identity(), root(&parent.path)?.identity())
        || !same(held.identity(), root(&home.path)?.identity())
    {
        return Err(blocked());
    }
    // Publish only after the database, root and durable activation are complete.
    // A failed attempt never unlinks anything from a user-selected directory.
    create_new(&data.join(LINK), &bytes)?;
    resolve(data)?.ok_or_else(blocked)?;
    Ok(id)
}

#[cfg(all(test, any(windows, target_os = "macos")))]
mod tests {
    use super::*;
    fn selection(path: &Path) -> (FileIdentity, String) {
        let held = root(path).unwrap();
        (
            held.identity().clone(),
            native::volume_token(held.leaf()).unwrap(),
        )
    }
    fn draft() -> Creation {
        Creation {
            label: "Generated library".into(),
            layout: LAYOUTS[1].into(),
            filter: ScanFilter::default(),
        }
    }

    #[test]
    fn rejects_any_entry_changed_identity_and_missing_layout_before_writing() {
        let run = tempfile::tempdir().unwrap();
        let base = run.path().canonicalize().unwrap();
        let data = base.join("app");
        fs::create_dir(&data).unwrap();
        for name in [".hidden", "empty-subfolder", "notes.txt", HOME] {
            let folder = base.join(uuid::Uuid::new_v4().to_string());
            fs::create_dir(&folder).unwrap();
            let expected = selection(&folder);
            check(&data, &folder, &expected).unwrap();
            let entry = folder.join(name);
            if name == "empty-subfolder" {
                fs::create_dir(&entry).unwrap();
            } else {
                fs::write(&entry, b"retain me").unwrap();
            }
            assert!(
                create(&data, &folder, expected, draft())
                    .unwrap_err()
                    .message
                    .contains("Import")
            );
            assert_eq!(fs::read_dir(&folder).unwrap().count(), 1);
            if entry.is_file() {
                assert_eq!(fs::read(entry).unwrap(), b"retain me");
            }
        }
        let folder = base.join("empty");
        fs::create_dir(&folder).unwrap();
        assert!(create(&data, &folder, selection(&data), draft()).is_err());
        assert!(
            create(
                &data,
                &folder,
                selection(&folder),
                Creation {
                    layout: String::new(),
                    ..draft()
                }
            )
            .is_err()
        );
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 0);
        assert!(resolve(&data).unwrap().is_none());
    }

    #[test]
    fn imports_transferred_photos_in_place_without_following_the_old_catalog() {
        use crate::library::{Library, LibraryOptions, WorkerPaths};
        use std::sync::Arc;

        let run = tempfile::tempdir().unwrap();
        let base = run.path().canonicalize().unwrap();
        let data = base.join("current");
        let folder = base.join("transferred");
        let home = folder.join(HOME);
        let photos = folder.join("Photos");
        for path in [&data, &folder, &home, &photos] {
            fs::create_dir(path).unwrap();
        }
        assert!(inspect(&folder).is_err());
        let record = Home {
            label: "Family".into(),
            directory: native::encode_path(&base.join("must-never-be-opened")),
            identity: selection(&data).0,
            volume: "previous computer".into(),
            layout: LAYOUTS[0].into(),
            nonce: uuid::Uuid::new_v4().to_string(),
        };
        let marker = encode(&record).unwrap();
        fs::write(home.join(LINK), &marker).unwrap();
        let foreign = home.join(DEFAULT_CATALOG);
        fs::write(&foreign, b"bad header").unwrap();
        assert!(inspect(&folder).is_err());
        // A foreign SQLite-looking file must never be executed or migrated.
        let contents = b"SQLite format 3\0untrusted catalog";
        fs::write(&foreign, contents).unwrap();
        let catalog = Arc::new(Catalog::open(data.join("fixture.stillharbour")).unwrap());
        let library = Library::new(
            catalog.clone(),
            LibraryOptions {
                data_directory: data.clone(),
                workers: WorkerPaths {
                    executable: data.join("missing-worker"),
                    exiftool: None,
                    working_directory: data.join("worker"),
                },
            },
        )
        .unwrap();
        let existing = base.join("current-photos");
        fs::create_dir(&existing).unwrap();
        let (id, volume) = selection(&existing);
        store::add_root(
            &catalog,
            existing.clone(),
            id,
            volume,
            "Current".into(),
            RootMode::Managed,
            ScanFilter::default(),
        )
        .unwrap();
        let stale = inspect(&folder).unwrap();
        fs::rename(&photos, folder.join("previous")).unwrap();
        fs::create_dir(&photos).unwrap();
        assert!(library.import_library(stale).is_err());
        fs::write(photos.join("original.jpg"), b"preserve").unwrap();
        let imported = library.import_library(inspect(&folder).unwrap()).unwrap();
        assert!(library.import_library(inspect(&folder).unwrap()).is_err());
        let roots = store::roots(&catalog).unwrap();
        assert_eq!(roots.len(), 2);
        assert!(roots.iter().any(|r| r.path == existing && r.view.is_base));
        let added = store::root(&catalog, imported).unwrap();
        assert_eq!(added.view.label, "Family");
        assert_eq!(added.view.mode, RootMode::Referenced);
        assert_eq!(added.path, photos);
        assert!(library.status().unwrap().jobs.is_empty());
        assert_eq!(fs::read(photos.join("original.jpg")).unwrap(), b"preserve");
        assert_eq!(fs::read(foreign).unwrap(), contents);
        assert_eq!(fs::read(home.join(LINK)).unwrap(), marker);
        assert_eq!(fs::read_dir(&home).unwrap().count(), 2);
        assert!(!base.join("must-never-be-opened").exists());
    }

    #[test]
    fn reopens_the_hidden_database_and_never_adopts_a_replacement() {
        #[cfg(windows)]
        let _guard = authority::windows_fixture_guard();
        let run = tempfile::tempdir().unwrap();
        let base = run.path().canonicalize().unwrap();
        let data = base.join("app");
        let folder = base.join("family");
        fs::create_dir(&data).unwrap();
        fs::create_dir(&folder).unwrap();
        let expected = selection(&folder);
        let id = create(&data, &folder, expected.clone(), draft()).unwrap();
        let (path, layout) = resolve(&data).unwrap().unwrap();
        assert_eq!(layout, LAYOUTS[1]);
        assert_eq!(path, folder.join(HOME));
        #[cfg(windows)]
        {
            use std::os::windows::fs::MetadataExt;
            assert_ne!(
                fs::metadata(&path).unwrap().file_attributes()
                    & windows_sys::Win32::Storage::FileSystem::FILE_ATTRIBUTE_HIDDEN,
                0
            );
        }
        let activation = ActivationStore::open(&path).unwrap();
        let scope = activation.scope.clone();
        let selected = activation.existing_selection().unwrap();
        assert!(!selected.creation_allowed);
        let db = Catalog::open_bound_existing(
            selected.path.clone(),
            selected.identity.clone(),
            selected.volume.clone(),
        )
        .unwrap();
        assert_eq!(db.summary().unwrap().id, id);
        let roots = store::roots(&db).unwrap();
        assert_eq!(roots.len(), 1);
        assert_eq!(roots[0].view.mode, RootMode::Managed);
        assert_eq!(roots[0].path, folder.join("Photos"));
        assert!(create(&data, &folder, expected, draft()).is_err());
        drop((db, selected, activation));
        assert_eq!(inspect(&folder).unwrap().label, "Generated library");
        authority::delete_owned_fixture(&scope).unwrap();
        fs::rename(&path, base.join("retained")).unwrap();
        assert!(resolve(&data).is_err());
        fs::create_dir(&path).unwrap();
        assert!(resolve(&data).is_err());
        assert_eq!(fs::read_dir(&path).unwrap().count(), 0);
    }
}
