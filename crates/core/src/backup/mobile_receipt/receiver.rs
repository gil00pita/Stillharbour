//! One generated resource per private staging directory. No production IPC,
//! user media paths, production credentials or live catalog. Calls are serialized.
use super::{MAX_CHUNK, MAX_RESOURCE, PHONE, Scope};
use crate::{
    domain::AppError,
    filesystem::{self, FileIdentity},
    jobs::paced_io::{IoStep, PacedIo},
};
use rusqlite::{Connection, params};
use std::{
    fs::{File, OpenOptions},
    io::{self, Write},
    sync::atomic::AtomicBool,
};
use tempfile::TempDir;

#[derive(Debug, thiserror::Error)]
enum Error {
    #[error("Review required")]
    Review,
    #[error("Device grant is no longer valid")]
    Denied,
    #[error("Interrupted before acknowledgement")]
    Interrupted,
    #[error(transparent)]
    Storage(#[from] rusqlite::Error),
    #[error(transparent)]
    File(#[from] io::Error),
    #[error(transparent)]
    Native(#[from] AppError),
}

type Result<T> = std::result::Result<T, Error>;

#[derive(Clone, Copy)]
struct Peer<'a> {
    scope: Scope,
    generation: u32,
    name: &'a str,
    source: &'a [u8],
}

impl Peer<'_> {
    fn binding(&self) -> Result<Vec<u8>> {
        if self.source.is_empty() || self.source.len() > MAX_RESOURCE || self.name.len() > 255 {
            return Err(Error::Review);
        }
        Ok(serde_json::to_vec(&(
            self.scope,
            self.generation,
            self.name,
            self.source.len(),
            blake3::hash(self.source).as_bytes(),
        ))
        .unwrap())
    }
}

struct Receiver {
    root: TempDir,
    budget: PacedIo,
    canceled: AtomicBool,
}

// Faults occur at boundaries where the filesystem and SQLite can disagree.
#[derive(Clone, Copy, PartialEq)]
enum Fault {
    None,
    FullAfter(usize),
    AfterFlush,
    AfterPublish,
}

struct LimitedWriter<'a> {
    file: &'a mut File,
    remaining: usize,
}

impl Write for LimitedWriter<'_> {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        if self.remaining == 0 {
            return Err(io::ErrorKind::StorageFull.into());
        }
        let n = self.file.write(&bytes[..bytes.len().min(self.remaining)])?;
        self.remaining -= n;
        Ok(n)
    }
    fn flush(&mut self) -> io::Result<()> {
        self.file.flush()
    }
}

#[derive(Debug, PartialEq)]
enum Receipt {
    Offset(usize),
    Published,
}

impl Receiver {
    fn open(&self) -> Result<Connection> {
        let db = Connection::open(self.root.path().join("journal.sqlite"))?;
        db.pragma_update(None, "synchronous", "FULL")?;
        Ok(db)
    }

    fn approve(peer: Peer<'_>) -> Result<Self> {
        let binding = peer.binding()?;
        let receiver = Self {
            root: tempfile::tempdir()?,
            budget: PacedIo::new(1024 * 1024)?,
            canceled: AtomicBool::new(false),
        };
        let db = receiver.open()?;
        db.execute_batch(
            "CREATE TABLE intent (
            id INTEGER PRIMARY KEY CHECK(id=1), asset_id TEXT NOT NULL, binding BLOB NOT NULL,
            directory BLOB NOT NULL, stage BLOB, offset INTEGER NOT NULL DEFAULT 0,
            publishing INTEGER NOT NULL DEFAULT 0, published INTEGER NOT NULL DEFAULT 0,
            revoked INTEGER NOT NULL DEFAULT 0) STRICT;",
        )?;
        let directory = filesystem::open_directory_readonly(receiver.root.path())?;
        db.execute(
            "INSERT INTO intent(id,binding,directory,asset_id) VALUES(1,?1,?2,?3)",
            params![
                binding,
                directory_identity(&directory)?,
                uuid::Uuid::new_v4().to_string()
            ],
        )?;
        let stage = File::create_new(receiver.root.path().join("stage"))?;
        stage.sync_all()?;
        db.execute("UPDATE intent SET stage=?1", [identity(&stage)?])?;
        Ok(receiver)
    }

    fn verify(&self, name: &str, expected: &[u8], id: &[u8]) -> Result<()> {
        let mut file = filesystem::open_readonly(&self.root.path().join(name))?;
        if identity(&file)? != id || file.metadata()?.len() != expected.len() as u64 {
            return Err(Error::Review);
        }
        let mut buffer = vec![0; MAX_CHUNK];
        let mut remaining = expected;
        while !remaining.is_empty() {
            let size = remaining.len().min(MAX_CHUNK);
            let IoStep::Completed(n) =
                self.budget
                    .read(&mut file, &mut buffer[..size], &self.canceled)?
            else {
                return Err(Error::Interrupted);
            };
            if n == 0 || remaining[..n] != buffer[..n] {
                return Err(Error::Review);
            }
            remaining = &remaining[n..];
        }
        Ok(())
    }

    // A fresh simulated grant is presented on each call. A name stays in
    // the binding as provenance and is never joined to a filesystem path.
    fn receive(
        &mut self,
        peer: Peer<'_>,
        chunk: Option<(usize, &[u8])>,
        fault: Fault,
    ) -> Result<Receipt> {
        let db = self.open()?;
        let (binding, directory, stage, offset, publishing, published, revoked) = db.query_row(
            "SELECT binding, directory, stage, offset, publishing, published, revoked
             FROM intent WHERE id=1",
            [],
            |row| {
                Ok((
                    row.get::<_, Vec<u8>>(0)?,
                    row.get::<_, Vec<u8>>(1)?,
                    row.get::<_, Vec<u8>>(2)?,
                    row.get::<_, u32>(3)? as usize,
                    row.get::<_, bool>(4)?,
                    row.get::<_, bool>(5)?,
                    row.get::<_, bool>(6)?,
                ))
            },
        )?;
        if revoked || binding != peer.binding()? {
            return Err(Error::Denied);
        }
        let root = self.root.path();
        let guard = filesystem::open_directory_readonly(root)?;
        if directory_identity(&guard)? != directory || offset > peer.source.len() {
            return Err(Error::Review);
        }
        let path = root.join("stage");
        let destination = root.join("resource");
        if let Some((start, bytes)) = chunk {
            let end = start.checked_add(bytes.len()).ok_or(Error::Review)?;
            if bytes.is_empty()
                || bytes.len() > MAX_CHUNK
                || peer.source.get(start..end) != Some(bytes)
                || start > offset
                || (start < offset && end > offset)
            {
                return Err(Error::Review);
            }
        }
        if published || (publishing && !path.try_exists()?) {
            if path.try_exists()? || offset != peer.source.len() {
                return Err(Error::Review);
            }
            self.verify("resource", peer.source, &stage)?;
            db.execute("UPDATE intent SET published=1", [])?;
            return Ok(Receipt::Published);
        }
        self.verify("stage", &peer.source[..offset], &stage)?;
        if let Some((start, bytes)) = chunk {
            if start == offset {
                let mut file = OpenOptions::new().append(true).open(&path)?;
                if identity(&file)? != stage || file.metadata()?.len() != offset as u64 {
                    return Err(Error::Review);
                }
                let mut writer = LimitedWriter {
                    file: &mut file,
                    remaining: match fault {
                        Fault::FullAfter(n) => n,
                        _ => bytes.len(),
                    },
                };
                if let IoStep::Canceled =
                    self.budget.write_all(&mut writer, bytes, &self.canceled)?
                {
                    return Err(Error::Interrupted);
                }
                file.sync_all()?;
                if fault == Fault::AfterFlush {
                    return Err(Error::Interrupted);
                }
                let next = offset + bytes.len();
                db.execute("UPDATE intent SET offset=?1", [next as i64])?;
                return Ok(Receipt::Offset(next));
            }
            return Ok(Receipt::Offset(offset));
        }
        if offset != peer.source.len() {
            return Ok(Receipt::Offset(offset));
        }
        db.execute("UPDATE intent SET publishing=1", [])?;
        #[cfg(windows)]
        {
            let expected: FileIdentity =
                serde_json::from_slice(&stage).map_err(|_| Error::Review)?;
            filesystem::catalog_snapshot::publish(&path, &destination, &expected)?;
        }
        #[cfg(target_os = "macos")]
        {
            filesystem::publish_noreplace(&path, &destination)?;
            filesystem::sync_directory(root)?;
        }
        if fault == Fault::AfterPublish {
            return Err(Error::Interrupted);
        }
        self.verify("resource", peer.source, &stage)?;
        db.execute("UPDATE intent SET published=1", [])?;
        Ok(Receipt::Published)
    }
}

// APFS counts directory entries as links, including the stage and SQLite journal.
fn directory_identity(directory: &File) -> Result<Vec<u8>> {
    let id = filesystem::identity(directory)?;
    Ok(serde_json::to_vec(&(id.volume, id.file)).unwrap())
}

fn identity(file: &File) -> Result<Vec<u8>> {
    let id: FileIdentity = filesystem::identity(file)?;
    if file.metadata()?.is_file() && id.links != 1 {
        return Err(Error::Review);
    }
    Ok(serde_json::to_vec(&id).unwrap())
}

const PEER: Peer<'static> = Peer {
    scope: PHONE,
    generation: 1,
    name: "../..\\CON:stream.jpg",
    source: super::SOURCE,
};

#[test]
fn resume_and_reconcile_lost_replies_without_using_the_supplied_name() -> Result<()> {
    let mut receiver = Receiver::approve(PEER)?;
    let (first, last) = PEER.source.split_at(3);
    receiver.receive(PEER, Some((0, first)), Fault::None)?;
    assert_eq!(
        receiver.receive(PEER, None, Fault::None)?,
        Receipt::Offset(3)
    );
    assert_eq!(
        receiver.receive(PEER, Some((0, first)), Fault::None)?,
        Receipt::Offset(3)
    );
    receiver.receive(PEER, Some((3, last)), Fault::None)?;
    assert!(matches!(
        receiver.receive(PEER, None, Fault::AfterPublish),
        Err(Error::Interrupted)
    ));
    for _ in 0..2 {
        assert_eq!(
            receiver.receive(PEER, None, Fault::None)?,
            Receipt::Published
        );
    }
    assert!(!receiver.root.path().join("stage").try_exists()?);
    assert_eq!(
        std::fs::read(receiver.root.path().join("resource"))?,
        PEER.source
    );
    std::fs::write(receiver.root.path().join("resource"), b"corrupted")?;
    assert!(matches!(
        receiver.receive(PEER, None, Fault::None),
        Err(Error::Review)
    ));
    Ok(())
}

#[test]
fn reject_wrong_peer_expired_grant_changed_revision_and_revocation() -> Result<()> {
    let mut receiver = Receiver::approve(PEER)?;
    for other in [
        Peer {
            scope: Scope {
                device: "other",
                ..PHONE
            },
            ..PEER
        },
        Peer {
            generation: 2,
            ..PEER
        },
        Peer {
            scope: Scope {
                revision: "2",
                ..PHONE
            },
            ..PEER
        },
        Peer {
            scope: Scope {
                role: "motion",
                ..PHONE
            },
            ..PEER
        },
        Peer {
            scope: Scope {
                destination: "other",
                ..PHONE
            },
            ..PEER
        },
        Peer {
            source: b"changed",
            ..PEER
        },
    ] {
        assert!(matches!(
            receiver.receive(other, None, Fault::None),
            Err(Error::Denied)
        ));
    }
    receiver.receive(PEER, Some((0, PEER.source)), Fault::None)?;
    receiver
        .open()?
        .execute("UPDATE intent SET revoked=1", [])?;
    assert!(matches!(
        receiver.receive(PEER, None, Fault::None),
        Err(Error::Denied)
    ));
    assert!(!receiver.root.path().join("resource").try_exists()?);
    Ok(())
}

#[test]
fn unacknowledged_tail_requires_review_after_short_write_or_interruption() -> Result<()> {
    for fault in [Fault::FullAfter(2), Fault::AfterFlush] {
        let mut receiver = Receiver::approve(PEER)?;
        let result = receiver.receive(PEER, Some((0, PEER.source)), fault);
        match fault {
            Fault::FullAfter(_) => assert!(matches!(result, Err(Error::Native(_)))),
            _ => assert!(matches!(result, Err(Error::Interrupted))),
        }
        assert!(matches!(
            receiver.receive(PEER, None, Fault::None),
            Err(Error::Review)
        ));
        let offset: u32 = receiver
            .open()?
            .query_row("SELECT offset FROM intent", [], |row| row.get(0))?;
        assert_eq!(offset, 0);
        assert!(receiver.root.path().join("stage").try_exists()?);
        assert!(!receiver.root.path().join("resource").try_exists()?);
    }
    Ok(())
}

#[test]
fn preserve_a_colliding_destination_and_refuse_same_bytes_at_another_identity() -> Result<()> {
    let mut receiver = Receiver::approve(PEER)?;
    receiver.receive(PEER, Some((0, PEER.source)), Fault::None)?;
    let destination = receiver.root.path().join("resource");
    std::fs::write(&destination, b"existing")?;
    assert!(matches!(
        receiver.receive(PEER, None, Fault::None),
        Err(Error::Native(_))
    ));
    assert_eq!(std::fs::read(&destination)?, b"existing");
    let stage = receiver.root.path().join("stage");
    std::fs::rename(&stage, receiver.root.path().join("retained"))?;
    std::fs::write(&stage, PEER.source)?;
    assert!(matches!(
        receiver.receive(PEER, None, Fault::None),
        Err(Error::Review)
    ));
    Ok(())
}

#[test]
fn enforce_bounds_and_cancellation_before_writing() -> Result<()> {
    let large = vec![42; MAX_RESOURCE + 1];
    assert!(matches!(
        Receiver::approve(Peer {
            source: &large,
            ..PEER
        }),
        Err(Error::Review)
    ));
    let peer = Peer {
        source: &large[..MAX_RESOURCE],
        ..PEER
    };
    let mut receiver = Receiver::approve(peer)?;
    for chunk in [
        (0, &large[..=MAX_CHUNK]),
        (usize::MAX, &large[..1]),
        (1, &large[..1]),
        (0, &[][..]),
    ] {
        assert!(matches!(
            receiver.receive(peer, Some(chunk), Fault::None),
            Err(Error::Review)
        ));
    }
    receiver
        .canceled
        .store(true, std::sync::atomic::Ordering::Release);
    assert!(matches!(
        receiver.receive(peer, Some((0, &large[..1])), Fault::None),
        Err(Error::Interrupted)
    ));
    assert_eq!(
        receiver.receive(peer, None, Fault::None)?,
        Receipt::Offset(0)
    );
    Ok(())
}
mod immich;
