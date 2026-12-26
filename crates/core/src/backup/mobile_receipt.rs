//! Restart experiment only. Small generated resources live entirely in a
//! disposable SQLite database so bytes and offset have one commit boundary.
//! This does not model atomic publication to a separate filesystem.

use rusqlite::{Connection, TransactionBehavior, params};
use tempfile::TempDir;

#[cfg(any(windows, target_os = "macos"))]
mod receiver;

const MAX_RESOURCE: usize = 1024 * 1024;
const MAX_CHUNK: usize = 64 * 1024;

#[derive(Clone, Copy, serde::Serialize)]
struct Scope {
    catalog: &'static str,
    device: &'static str,
    destination: &'static str,
    plan: &'static str,
    asset: &'static str,
    revision: &'static str,
    role: &'static str,
}

#[derive(Debug, PartialEq)]
enum Progress {
    Receiving(usize),
    Received,
    Compared,
}

#[derive(Debug, thiserror::Error)]
enum Failure {
    #[error("Invalid resource or chunk bounds")]
    Bounds,
    #[error("Transfer scope or source changed")]
    Changed,
    #[error("Staged content differs from source")]
    Mismatch,
    #[error("Incomplete or out-of-order transfer")]
    Incomplete,
    #[error(transparent)]
    Storage(#[from] rusqlite::Error),
}

struct Fixture(TempDir);

impl Fixture {
    fn new() -> Self {
        let fixture = Self(tempfile::tempdir().unwrap());
        fixture
            .open()
            .unwrap()
            .execute_batch(
                "CREATE TABLE receipt (
                id TEXT PRIMARY KEY, binding BLOB NOT NULL, staged BLOB NOT NULL,
                compared INTEGER NOT NULL CHECK (compared IN (0,1))
            ) STRICT;",
            )
            .unwrap();
        fixture
    }

    fn open(&self) -> Result<Connection, Failure> {
        let db = Connection::open(self.0.path().join("receipt.sqlite"))?;
        db.pragma_update(None, "synchronous", "FULL")?;
        Ok(db)
    }

    // Reopen for every request, including the independent comparison. The
    // fixture supplies the original bytes again to prove revision continuity.
    fn request(
        &self,
        id: &str,
        scope: Scope,
        source: &[u8],
        action: Action<'_>,
    ) -> Result<Progress, Failure> {
        if source.is_empty() || source.len() > MAX_RESOURCE {
            return Err(Failure::Bounds);
        }
        let binding = serde_json::to_vec(&(scope, source.len(), blake3::hash(source).as_bytes()))
            .expect("serializable fixture scope");
        let mut db = self.open()?;
        let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
        if matches!(action, Action::Begin) {
            tx.execute(
                "INSERT INTO receipt VALUES (?1, ?2, X'', 0) ON CONFLICT(id) DO NOTHING",
                params![id, binding],
            )?;
        }
        let (stored, staged, mut compared): (Vec<u8>, Vec<u8>, bool) = tx.query_row(
            "SELECT binding, staged, compared FROM receipt WHERE id = ?1",
            [id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )?;
        if stored != binding {
            return Err(Failure::Changed);
        }
        if !source.starts_with(&staged) || (compared && staged.len() != source.len()) {
            return Err(Failure::Mismatch);
        }
        let mut received = staged.len();
        match action {
            Action::Begin => {}
            Action::Chunk(offset, bytes) => {
                let end = offset.checked_add(bytes.len()).ok_or(Failure::Bounds)?;
                if bytes.is_empty() || bytes.len() > MAX_CHUNK || end > source.len() {
                    return Err(Failure::Bounds);
                }
                if source.get(offset..end) != Some(bytes) {
                    return Err(Failure::Mismatch);
                }
                if offset == received {
                    tx.execute(
                        "UPDATE receipt SET staged = CAST(staged || ?2 AS BLOB) WHERE id = ?1",
                        params![id, bytes],
                    )?;
                    received = end;
                } else if end > received {
                    return Err(Failure::Incomplete);
                }
                // Fully repeated ranges already matched the reread prefix.
            }
            Action::Compare => {
                if staged.len() != source.len() {
                    return Err(Failure::Incomplete);
                }
                tx.execute("UPDATE receipt SET compared = 1 WHERE id = ?1", [id])?;
                compared = true;
            }
        }
        tx.commit()?;
        Ok(if compared {
            Progress::Compared
        } else if received == source.len() {
            Progress::Received
        } else {
            Progress::Receiving(received)
        })
    }
}

enum Action<'a> {
    Begin,
    Chunk(usize, &'a [u8]),
    Compare,
}

const PHONE: Scope = Scope {
    catalog: "catalog",
    device: "phone",
    destination: "volume",
    plan: "approved-fixture",
    asset: "asset",
    revision: "1",
    role: "photo",
};
const SOURCE: &[u8] = b"\xff\0abc\0def";

#[test]
fn reopen_after_each_commit_and_replay_lost_replies() {
    let fixture = Fixture::new();
    let send = |action| fixture.request("one", PHONE, SOURCE, action).unwrap();
    assert_eq!(send(Action::Begin), Progress::Receiving(0));
    assert_eq!(send(Action::Chunk(0, &SOURCE[..3])), Progress::Receiving(3));
    assert_eq!(send(Action::Begin), Progress::Receiving(3));
    assert_eq!(send(Action::Chunk(0, &SOURCE[..3])), Progress::Receiving(3));
    assert_eq!(send(Action::Chunk(3, &SOURCE[3..])), Progress::Received);
    assert_eq!(send(Action::Begin), Progress::Received);
    assert_eq!(send(Action::Compare), Progress::Compared);
    assert_eq!(send(Action::Chunk(3, &SOURCE[3..])), Progress::Compared);
    assert_eq!(send(Action::Begin), Progress::Compared);
}

#[test]
fn changed_binding_or_corrupt_staging_never_inherits_progress() {
    let fixture = Fixture::new();
    let send = |scope, source: &[u8], action| fixture.request("one", scope, source, action);
    send(PHONE, SOURCE, Action::Begin).unwrap();
    send(PHONE, SOURCE, Action::Chunk(0, SOURCE)).unwrap();
    send(PHONE, SOURCE, Action::Compare).unwrap();
    for scope in [
        Scope {
            device: "other",
            ..PHONE
        },
        Scope {
            catalog: "other",
            ..PHONE
        },
        Scope {
            destination: "other",
            ..PHONE
        },
        Scope {
            plan: "other",
            ..PHONE
        },
        Scope {
            asset: "other",
            ..PHONE
        },
        Scope {
            revision: "2",
            ..PHONE
        },
        Scope {
            role: "motion",
            ..PHONE
        },
    ] {
        assert!(matches!(
            send(scope, SOURCE, Action::Begin),
            Err(Failure::Changed)
        ));
    }
    assert!(matches!(
        send(PHONE, b"123456789", Action::Begin),
        Err(Failure::Changed)
    ));
    fixture
        .open()
        .unwrap()
        .execute("UPDATE receipt SET staged = zeroblob(length(staged))", [])
        .unwrap();
    assert!(matches!(
        send(PHONE, SOURCE, Action::Begin),
        Err(Failure::Mismatch)
    ));
}

#[test]
fn aborted_write_and_invalid_ranges_leave_the_previous_checkpoint() {
    let fixture = Fixture::new();
    let send = |action| fixture.request("one", PHONE, SOURCE, action);
    send(Action::Begin).unwrap();
    send(Action::Chunk(0, &SOURCE[..3])).unwrap();
    assert!(matches!(send(Action::Compare), Err(Failure::Incomplete)));
    assert!(matches!(
        send(Action::Chunk(4, &SOURCE[4..])),
        Err(Failure::Incomplete)
    ));
    assert!(matches!(
        send(Action::Chunk(2, &SOURCE[2..])),
        Err(Failure::Incomplete)
    ));
    assert!(matches!(
        send(Action::Chunk(0, b"bad")),
        Err(Failure::Mismatch)
    ));
    assert!(matches!(
        send(Action::Chunk(usize::MAX, SOURCE)),
        Err(Failure::Bounds)
    ));
    fixture
        .open()
        .unwrap()
        .execute_batch(
            "CREATE TRIGGER interrupt AFTER UPDATE ON receipt
         BEGIN SELECT RAISE(ABORT, 'fixture interruption'); END;",
        )
        .unwrap();
    assert!(matches!(
        send(Action::Chunk(3, &SOURCE[3..])),
        Err(Failure::Storage(_))
    ));
    assert_eq!(send(Action::Begin).unwrap(), Progress::Receiving(3));
}
