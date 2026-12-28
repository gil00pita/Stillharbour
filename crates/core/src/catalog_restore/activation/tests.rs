//! Generated activation-layer tests, distinct from actual backup/prepare proof.
#![cfg(any(windows, target_os = "macos"))]
use super::*;
#[path = "retained_tests.rs"]
mod retained_tests;
use crate::catalog::Catalog;
use std::{
    process::{Child, Command, Stdio},
    sync::Arc,
    time::{Duration, Instant},
};

struct Fixture {
    catalog: Option<Arc<Catalog>>,
    selection: Option<StartupSelection>,
    store: Option<ActivationStore>,
    _authority: OwnedAuthority,
    owned: tempfile::TempDir,
    nonce: String,
    #[cfg(windows)]
    _guard: std::sync::MutexGuard<'static, ()>,
}
struct OwnedAuthority(String);
#[test]
#[cfg(unix)]
fn closing_activation_releases_lock_while_an_unrelated_child_is_pre_exec() {
    use std::io::{Read, Write};
    use std::os::{
        fd::AsRawFd,
        unix::{net::UnixStream, process::CommandExt},
    };
    let owned = tempfile::tempdir().unwrap();
    let path = owned.path().canonicalize().unwrap();
    let store = ActivationStore::open(&path).unwrap();
    assert!(
        matches!(ActivationStore::open(&path), Err(error) if error.code == ErrorCode::CatalogInUse)
    );
    let (mut ready_reader, ready_writer) = UnixStream::pair().unwrap();
    let (mut release_writer, release_reader) = UnixStream::pair().unwrap();
    ready_reader
        .set_read_timeout(Some(Duration::from_secs(5)))
        .unwrap();
    release_reader
        .set_read_timeout(Some(Duration::from_secs(5)))
        .unwrap();
    let (ready_fd, release_fd) = (ready_writer.as_raw_fd(), release_reader.as_raw_fd());
    let mut command = Command::new(std::env::current_exe().unwrap());
    command
        .arg("--list")
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    // SAFETY: only async-signal-safe I/O runs between fork and exec. The
    // parent holds both socket owners; the child read has a bounded timeout.
    unsafe {
        command.pre_exec(move || {
            let mut byte = 1u8;
            if libc::write(ready_fd, std::ptr::from_ref(&byte).cast(), 1) != 1 {
                return Err(std::io::Error::last_os_error());
            }
            if libc::read(release_fd, std::ptr::from_mut(&mut byte).cast(), 1) != 1 {
                return Err(std::io::Error::last_os_error());
            }
            Ok(())
        });
    }
    let child = std::thread::spawn(move || command.spawn().unwrap().wait().unwrap());
    ready_reader.read_exact(&mut [0]).unwrap();
    drop(store);
    let reopened = ActivationStore::open(&path);
    release_writer.write_all(&[1]).unwrap();
    assert!(child.join().unwrap().success());
    let reopened =
        reopened.expect("A closed activation store retained its lock in the pre-exec child");
    assert!(
        matches!(ActivationStore::open(&path), Err(error) if error.code == ErrorCode::CatalogInUse)
    );
    drop(reopened);
}
impl Drop for OwnedAuthority {
    fn drop(&mut self) {
        let result = authority::delete_owned_fixture(&self.0);
        if !std::thread::panicking() {
            result.unwrap();
        }
    }
}
impl Fixture {
    fn new() -> Self {
        #[cfg(windows)]
        let guard = authority::windows_fixture_guard();
        let nonce = uuid::Uuid::new_v4().to_string();
        let owned = tempfile::Builder::new()
            .prefix(&format!("stillharbour-activation-{nonce}-"))
            .tempdir()
            .unwrap();
        let path = owned.path().canonicalize().unwrap();
        fs::write(path.join("fixture-owner"), &nonce).unwrap();
        let store = ActivationStore::open(&path).unwrap();
        let scope = store.scope.clone();
        let authority = OwnedAuthority(scope);
        let selection = store.startup_selection().unwrap();
        assert!(selection.creation_allowed);
        let catalog = Catalog::open_bound_seed(
            selection.path.clone(),
            selection.identity.clone(),
            selection.volume.clone(),
        )
        .unwrap();
        store.confirm_initialized(&selection).unwrap();
        let source = path.join("generated-source");
        fs::create_dir(&source).unwrap();
        fs::write(
            source.join("original.bin"),
            b"original bytes are never activated or rewritten",
        )
        .unwrap();
        let held = DirectoryChain::open(&source).unwrap();
        let id = uuid::Uuid::new_v4().to_string();
        let native_path = native::encode_path(&source);
        let identity = held.identity().clone();
        let volume = native::volume_token(held.leaf()).unwrap();
        catalog.call(move|db|{db.execute("INSERT INTO roots(id,label,native_path,display_path,mode,is_base,platform,volume,device,inode,availability,filter) VALUES(?1,'Generated',?2,'Generated','referenced',0,?6,?3,?4,?5,'offline','{}')",rusqlite::params![id,native_path,volume,identity.volume.to_string(),identity.file.to_string(),std::env::consts::OS])?;Ok(())}).unwrap();
        Self {
            catalog: Some(Arc::new(catalog)),
            selection: Some(selection),
            store: Some(store),
            _authority: authority,
            owned,
            nonce,
            #[cfg(windows)]
            _guard: guard,
        }
    }
    fn path(&self) -> PathBuf {
        self.owned.path().canonicalize().unwrap()
    }
    fn prepare(&self) -> PreparedCatalogRestore {
        let catalog = self.catalog.as_ref().unwrap();
        let store = self.store.as_ref().unwrap();
        let transaction_id = uuid::Uuid::new_v4().to_string();
        let directory = bridge::make_directory(&store.restores, &transaction_id).unwrap();
        let current = super::binding(&self.path().join(DEFAULT_CATALOG)).unwrap();
        catalog
            .snapshot(directory.path.join("pre-restore.stillharbour"))
            .unwrap();
        catalog
            .snapshot(directory.path.join("candidate.stillharbour"))
            .unwrap();
        let catalog_id = catalog.summary().unwrap().id;
        let validated = super::super::validate_catalog(
            &directory.path.join("candidate.stillharbour"),
            &catalog_id,
            &crate::catalog::current_schema_fingerprint().unwrap(),
        )
        .unwrap();
        let capture = |path: PathBuf| {
            let mut file = filesystem::open_readonly(&path).unwrap();
            CatalogFileBinding {
                path: native::encode_path(&path),
                identity: filesystem::identity(&file).unwrap(),
                volume: native::volume_token(&file).unwrap(),
                bytes: file.metadata().unwrap().len(),
                digest: bridge::digest(&mut file, &AtomicBool::new(false)).unwrap(),
            }
        };
        let prepared = PreparedCatalogRestore {
            version: 1,
            transaction_id,
            catalog_id,
            source_kind:
                crate::backup::snapshots::CatalogRestoreSourceKind::VerifiedSnapshotRestore,
            source_restore_job_id: Some(uuid::Uuid::new_v4().to_string()),
            source_snapshot_id: Some("a".repeat(64)),
            retained_transaction_id: None,
            retained_generation: None,
            source_catalog_revision: validated.revision.clone(),
            candidate_catalog_revision: validated.revision.clone(),
            current_catalog_revision: validated.revision,
            schema: crate::catalog::SCHEMA_VERSION,
            current,
            pre_restore: capture(directory.path.join("pre-restore.stillharbour")),
            candidate: capture(directory.path.join("candidate.stillharbour")),
            roots: validated.roots,
        };
        bridge::write_new(&directory, "prepared.json", &encode(&prepared).unwrap()).unwrap();
        prepared
    }
    fn close(&mut self) {
        drop(self.catalog.take());
        drop(self.selection.take());
        drop(self.store.take());
    }
    fn audit_source(&self) {
        assert_eq!(
            fs::read(self.path().join("generated-source/original.bin")).unwrap(),
            b"original bytes are never activated or rewritten"
        );
        assert_eq!(
            fs::read_to_string(self.path().join("fixture-owner")).unwrap(),
            self.nonce
        );
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        self.close();
        self.audit_source();
    }
}

#[test]
fn startup_selection_allows_retained_snapshot_during_catalog_upgrade() {
    let mut fixture = Fixture::new();
    let catalog = fixture.catalog.as_ref().unwrap();
    let id = catalog.summary().unwrap().id;
    catalog
        .call(|db| {
            db.execute_batch(
                "DROP TABLE people_scan_cache; DROP VIEW photo_locations; DROP VIEW photo_metadata_issues; DROP TABLE photo_corrections; DROP TABLE photo_correction_history; DROP TRIGGER retire_face_names; DROP TABLE photo_face_names; PRAGMA user_version=18;",
            )?;
            Ok(())
        })
        .unwrap();
    fixture.close();

    let path = fixture.path();
    let store = ActivationStore::open(&path).unwrap();
    let selected = store.existing_selection().unwrap();
    selected.revalidate().unwrap();
    let upgraded = Catalog::open_bound_existing(
        selected.path.clone(),
        selected.identity.clone(),
        selected.volume.clone(),
    )
    .unwrap();
    selected.revalidate().unwrap();
    assert_eq!(upgraded.summary().unwrap().id, id);
    assert_eq!(
        upgraded.summary().unwrap().schema,
        crate::catalog::SCHEMA_VERSION
    );
    store.confirm_initialized(&selected).unwrap();

    let saved = fs::read_dir(path)
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .find(|path| {
            path.file_name()
                .unwrap()
                .to_string_lossy()
                .starts_with("pre-migration-v18-")
        })
        .unwrap();
    let copy =
        rusqlite::Connection::open_with_flags(saved, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
            .unwrap();
    assert_eq!(
        copy.query_row("PRAGMA user_version", [], |row| row.get::<_, u32>(0))
            .unwrap(),
        18
    );
    assert_eq!(
        copy.query_row("SELECT uuid FROM catalog_identity", [], |row| row
            .get::<_, String>(0))
            .unwrap(),
        id
    );
}

#[test]
fn activation_lock_initial_seed_and_truncation_never_fall_back_empty() {
    let mut fixture = Fixture::new();
    let path = fixture.path();
    let scope = fixture.store.as_ref().unwrap().scope.clone();
    let confirmed = authority::read(&scope).unwrap().unwrap();
    assert!(
        !confirmed.initializing,
        "confirmation must persist before close"
    );
    assert!(matches!(ActivationStore::open(&path),Err(e) if e.code==ErrorCode::CatalogInUse));
    fixture.close();
    assert_eq!(
        authority::read(&scope).unwrap().as_ref(),
        Some(&confirmed),
        "closing the actor and native ownership must retain confirmed OS authority"
    );
    let store = ActivationStore::open(&path).unwrap();
    assert_eq!(store.scope, scope, "native appdata scope changed on reopen");
    assert_eq!(
        authority::read(&scope).unwrap().as_ref(),
        Some(&confirmed),
        "reopening native ownership must retain confirmed OS authority"
    );
    let selected = store.startup_selection().unwrap();
    assert!(
        !selected.creation_allowed,
        "confirmed generation {} must never become a creation selection (selected generation {})",
        confirmed.generation, selected.generation
    );
    drop(selected);
    drop(store);
    OpenOptions::new()
        .write(true)
        .open(path.join(DEFAULT_CATALOG))
        .unwrap()
        .set_len(0)
        .unwrap();
    let store = ActivationStore::open(&path).unwrap();
    assert!(store.startup_selection().is_err());
    drop(store);
}

#[test]
fn activation_native_generation_rejects_descriptor_tamper_and_old_pending_replay() {
    let mut fixture = Fixture::new();
    let prepared = fixture.prepare();
    fixture
        .store
        .as_ref()
        .unwrap()
        .stage_pending(&prepared)
        .unwrap();
    fixture.close();
    let path = fixture.path();
    let original = fs::read(path.join(DEFAULT_CATALOG)).unwrap();
    let store = ActivationStore::open(&path).unwrap();
    let selection = store.startup_selection().unwrap();
    assert!(selection.activated_now);
    assert_eq!(selection.path, prepared.candidate.native_path().unwrap());
    assert!(store.stage_pending(&prepared).is_err());
    assert_eq!(fs::read(path.join(DEFAULT_CATALOG)).unwrap(), original);
    let descriptor = store
        .restores
        .path
        .join(&prepared.transaction_id)
        .join("prepared.json");
    let mut bytes = fs::read(&descriptor).unwrap();
    bytes.push(b' ');
    fs::write(&descriptor, bytes).unwrap();
    drop(selection);
    drop(store);
    let store = ActivationStore::open(&path).unwrap();
    assert!(store.startup_selection().is_err());
    drop(store);
    fixture.audit_source();
}

struct OwnedChild(Child);
impl OwnedChild {
    fn finish(&mut self) -> std::process::ExitStatus {
        let until = Instant::now() + Duration::from_secs(30);
        loop {
            if let Some(status) = self.0.try_wait().unwrap() {
                return status;
            }
            assert!(
                Instant::now() < until,
                "Owned activation child exceeded its bound"
            );
            std::thread::sleep(Duration::from_millis(20));
        }
    }
}
impl Drop for OwnedChild {
    fn drop(&mut self) {
        if self.0.try_wait().ok().flatten().is_none() {
            let _ = self.0.kill();
            let _ = self.0.wait();
        }
    }
}
#[test]
fn activation_process_child() {
    let Some(path) = std::env::var_os("STILLHARBOUR_ACTIVATION_FIXTURE") else {
        return;
    };
    let path = PathBuf::from(path).canonicalize().unwrap();
    let nonce = std::env::var("STILLHARBOUR_ACTIVATION_NONCE").unwrap();
    assert!(
        uuid::Uuid::parse_str(&nonce).is_ok()
            && path
                .file_name()
                .unwrap()
                .to_string_lossy()
                .starts_with(&format!("stillharbour-activation-{nonce}-"))
    );
    assert_eq!(
        fs::read_to_string(path.join("fixture-owner")).unwrap(),
        nonce
    );
    let store = ActivationStore::open(&path).unwrap();
    let phase = std::env::var("STILLHARBOUR_ACTIVATION_PHASE").unwrap();
    if phase == "pending" {
        let id = std::env::var("STILLHARBOUR_ACTIVATION_TXN").unwrap();
        let (prepared, _) = store.descriptor(&id).unwrap();
        store.stage_pending(&prepared).unwrap();
        std::process::exit(91);
    }
    if phase == "promoted" {
        let selected = store.startup_selection().unwrap();
        assert!(selected.activated_now);
        std::process::exit(92);
    }
    panic!("Unknown generated child phase");
}
#[test]
fn activation_actual_process_exits_preserve_original_and_monotonic_selected_candidate() {
    let mut fixture = Fixture::new();
    let prepared = fixture.prepare();
    fixture.close();
    let path = fixture.path();
    let original = fs::read(path.join(DEFAULT_CATALOG)).unwrap();
    let prior = fs::read(prepared.pre_restore.native_path().unwrap()).unwrap();
    for (phase, code) in [("pending", 91), ("promoted", 92)] {
        let child = Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "catalog_restore::activation::tests::activation_process_child",
                "--nocapture",
            ])
            .env("STILLHARBOUR_ACTIVATION_FIXTURE", &path)
            .env("STILLHARBOUR_ACTIVATION_NONCE", &fixture.nonce)
            .env("STILLHARBOUR_ACTIVATION_PHASE", phase)
            .env("STILLHARBOUR_ACTIVATION_TXN", &prepared.transaction_id)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        assert_eq!(OwnedChild(child).finish().code(), Some(code));
        assert_eq!(fs::read(path.join(DEFAULT_CATALOG)).unwrap(), original);
        assert_eq!(
            fs::read(prepared.pre_restore.native_path().unwrap()).unwrap(),
            prior
        );
        fixture.audit_source();
    }
    let store = ActivationStore::open(&path).unwrap();
    let selected = store.startup_selection().unwrap();
    assert!(!selected.activated_now);
    assert_eq!(selected.path, prepared.candidate.native_path().unwrap());
    let catalog = Catalog::open_bound_existing(
        selected.path.clone(),
        selected.identity.clone(),
        selected.volume.clone(),
    )
    .unwrap();
    assert_eq!(catalog.summary().unwrap().id, prepared.catalog_id);
    drop(catalog);
    drop(selected);
    drop(store);
}

#[cfg(target_os = "macos")]
#[test]
fn remount_reopens_only_the_sealed_catalog_with_live_handles() {
    let owned = tempfile::tempdir().unwrap();
    let path = owned.path().canonicalize().unwrap();
    let file = path.join(DEFAULT_CATALOG);
    let id = Catalog::open(file.clone()).unwrap().summary().unwrap().id;
    let live = binding(&file).unwrap();
    let store = ActivationStore::open(&path).unwrap();
    let live_scope = store.scope.clone();
    let owner = store.restores.path.join("owner.json");
    let previous = live.identity.volume + 1;
    // Reproduce the v1 bytes independently of the compatibility reader.
    let ancestors = store
        .chain
        .identities()
        .iter()
        .map(|i| (previous, i.file))
        .collect::<Vec<_>>();
    let scope = hash(&encode(&(native::encode_path(&path), ancestors)).unwrap());
    let marker = encode(&(1u32, &scope, previous, store.restores.identity.file)).unwrap();
    drop(store);
    fs::write(&owner, &marker).unwrap();
    let store = ActivationStore::open(&path).unwrap();
    assert_eq!(store.scope, scope);
    assert!(
        store.startup_selection().is_err(),
        "no enrollment on remount"
    );
    assert!(authority::read(&scope).unwrap().is_none());

    let mut original = live.clone();
    original.identity.volume = previous;
    let confirmed = authority::initialize(
        &scope,
        authority::Selector {
            transaction_id: None,
            digest: current_seal(&original).unwrap(),
        },
        false,
    )
    .unwrap();
    let _authority = OwnedAuthority(scope.clone());
    let mut wrong_volume = confirmed.clone();
    original.volume.push('0');
    wrong_volume.active.digest = current_seal(&original).unwrap();
    assert!(store.active(&wrong_volume, false).is_err());
    assert!(!confirmed.initializing);
    let selected = store.startup_selection().unwrap();
    assert!(!selected.creation_allowed);
    assert_eq!(selected.identity, live.identity);
    let catalog = Catalog::open_bound_existing(
        selected.path.clone(),
        selected.identity.clone(),
        selected.volume.clone(),
    )
    .unwrap();
    assert_eq!(catalog.summary().unwrap().id, id);
    store.confirm_initialized(&selected).unwrap();
    assert_eq!(authority::read(&scope).unwrap(), Some(confirmed));
    assert!(authority::read(&live_scope).unwrap().is_none());
    assert_eq!(fs::read(&owner).unwrap(), marker);
    drop(catalog);
    drop(selected);

    // Same path, same bytes, different file ID.
    let retained = path.join("retained");
    fs::rename(&file, &retained).unwrap();
    fs::copy(&retained, &file).unwrap();
    assert!(store.startup_selection().is_err());
    let moved = path.with_file_name("moved");
    assert!(remounted_scope(&moved, &store.chain, &store.restores, &marker).is_err());
}
