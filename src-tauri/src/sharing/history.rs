//! The owner's saved record of what was shared, kept after links end.
//! It never holds a link secret, passcode or password, so it cannot restore access.
use serde::{Deserialize, Serialize};
use std::{
    fs, io,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use stillharbour_core::{
    domain::{AppError, ErrorCode, Result},
    library::model::{SharedLink, SharedPhoto},
};
use uuid::Uuid;

const MAX_RECORDS: usize = 50;
const MAX_FILE: u64 = 4 * 1024 * 1024;

#[derive(Default)]
pub(super) struct History {
    directory: Option<PathBuf>,
    catalog: String,
    records: Vec<Record>,
}

pub(super) struct Record {
    created: u128,
    pub(super) link: SharedLink,
    pub(super) photos: Vec<SharedPhoto>,
}

#[derive(Deserialize, Serialize)]
struct Saved {
    catalog: String,
    created: u128,
    link: SharedLink,
}

fn failed(_: impl std::fmt::Debug) -> AppError {
    AppError::new(ErrorCode::Io, "Could not update the saved shared list.")
}

fn ended(link: &SharedLink) -> SharedLink {
    let mut link = link.clone();
    link.password_required |= link.passcode.is_some();
    link.passcode = None;
    link.url = String::new();
    link.active = false;
    link
}

fn link_file(directory: &Path, id: &str) -> PathBuf {
    directory.join(format!("{id}.json"))
}

fn photos_file(directory: &Path, id: &str) -> PathBuf {
    directory.join(format!("{id}.photos.json"))
}

fn read<T: serde::de::DeserializeOwned>(path: &Path) -> Option<T> {
    let metadata = fs::symlink_metadata(path).ok()?;
    if !metadata.is_file() || metadata.len() > MAX_FILE {
        return None;
    }
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}

fn write(path: &Path, value: &impl Serialize) -> Result<()> {
    let directory = path.parent().ok_or_else(|| failed("parent"))?;
    fs::create_dir_all(directory).map_err(failed)?;
    let mut file = tempfile::NamedTempFile::new_in(directory).map_err(failed)?;
    serde_json::to_writer(&mut file, value).map_err(failed)?;
    file.as_file().sync_all().map_err(failed)?;
    file.persist(path).map_err(failed)?;
    Ok(())
}

fn delete(path: &Path) -> Result<()> {
    match fs::remove_file(path) {
        Err(error) if error.kind() != io::ErrorKind::NotFound => Err(failed(error)),
        _ => Ok(()),
    }
}

// Only names this module creates are ever removed.
fn owned_file(name: &str) -> bool {
    name.starts_with(".tmp")
        || name
            .strip_suffix(".json")
            .map(|stem| stem.strip_suffix(".photos").unwrap_or(stem))
            .is_some_and(|id| Uuid::try_parse(id).is_ok())
}

impl History {
    /// Loads the records of `catalog` and deletes those left by any other catalog.
    pub(super) fn open(directory: PathBuf, catalog: String) -> Self {
        let mut records = Vec::new();
        for entry in fs::read_dir(&directory).into_iter().flatten().flatten() {
            let Some(id) = entry
                .file_name()
                .to_str()
                .and_then(|name| name.strip_suffix(".json"))
                .filter(|id| Uuid::try_parse(id).is_ok())
                .map(str::to_owned)
            else {
                continue;
            };
            let Some(saved) = read::<Saved>(&entry.path()) else {
                continue;
            };
            if saved.catalog != catalog {
                let _ = delete(&photos_file(&directory, &id));
                let _ = delete(&entry.path());
            } else if saved.link.id == id {
                records.push(Record {
                    created: saved.created,
                    link: ended(&saved.link),
                    photos: read(&photos_file(&directory, &id)).unwrap_or_default(),
                });
            }
        }
        records.sort_by_key(|record| record.created);
        Self {
            directory: Some(directory),
            catalog,
            records,
        }
    }

    pub(super) fn records(&self) -> &[Record] {
        &self.records
    }

    fn save(&self, record: &Record) -> Result<()> {
        let Some(directory) = &self.directory else {
            return Ok(());
        };
        write(
            &link_file(directory, &record.link.id),
            &Saved {
                catalog: self.catalog.clone(),
                created: record.created,
                link: record.link.clone(),
            },
        )
    }

    pub(super) fn add(
        &mut self,
        link: &SharedLink,
        photos: &[SharedPhoto],
        active: &[String],
    ) -> Result<()> {
        let record = Record {
            created: SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_err(failed)?
                .as_nanos(),
            link: ended(link),
            photos: photos.to_vec(),
        };
        if let Some(directory) = &self.directory {
            write(&photos_file(directory, &link.id), &record.photos)?;
        }
        self.save(&record)?;
        self.records.push(record);
        while self.records.len() > MAX_RECORDS {
            let Some(oldest) = self
                .records
                .iter()
                .map(|record| &record.link.id)
                .find(|id| !active.contains(id))
                .cloned()
            else {
                break;
            };
            self.remove(&oldest)?;
        }
        Ok(())
    }

    pub(super) fn update(&mut self, link: &SharedLink) -> Result<()> {
        let Some(index) = self.records.iter().position(|r| r.link.id == link.id) else {
            return Ok(());
        };
        self.records[index].link = ended(link);
        self.save(&self.records[index])
    }

    pub(super) fn remove(&mut self, id: &str) -> Result<()> {
        let Some(index) = self.records.iter().position(|r| r.link.id == id) else {
            return Ok(());
        };
        if let Some(directory) = &self.directory {
            delete(&photos_file(directory, id))?;
            delete(&link_file(directory, id))?;
        }
        self.records.remove(index);
        Ok(())
    }

    /// Drops the list from memory without touching the saved copy.
    pub(super) fn unload(&mut self) {
        self.records.clear();
    }

    /// Deletes the saved list because its catalog is being replaced or reset.
    pub(super) fn forget(&mut self) -> Result<()> {
        self.records.clear();
        let Some(directory) = &self.directory else {
            return Ok(());
        };
        let entries = match fs::read_dir(directory) {
            Ok(entries) => entries,
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(()),
            Err(error) => return Err(failed(error)),
        };
        for entry in entries {
            let entry = entry.map_err(failed)?;
            if entry.file_name().to_str().is_some_and(owned_file) {
                delete(&entry.path())?;
            }
        }
        let _ = fs::remove_dir(directory);
        Ok(())
    }
}

#[test]
fn shared_list_survives_restarts_without_secrets_and_ends_with_its_catalog() {
    let temporary = tempfile::tempdir().unwrap();
    let directory = temporary.path().join("shared-history");
    let open = |catalog: &str| History::open(directory.clone(), catalog.into());
    let photo = SharedPhoto {
        name: "Coast.jpg".into(),
        preview: "AA==".into(),
    };
    let link = SharedLink {
        id: Uuid::new_v4().to_string(),
        album: None,
        cover: photo.clone(),
        title: "Coast".into(),
        count: 1,
        url: "https://photos.example/s/x#private-secret".into(),
        passcode: Some("private-code".into()),
        password_required: false,
        download: false,
        upload: false,
        expires: "2000000000000".into(),
        opens: 0,
        last_opened: None,
        active: true,
    };
    let mut history = open("first");
    history
        .add(&link, std::slice::from_ref(&photo), &[])
        .unwrap();
    history
        .update(&SharedLink {
            opens: 2,
            ..link.clone()
        })
        .unwrap();
    for entry in fs::read_dir(&directory).unwrap() {
        let saved = fs::read_to_string(entry.unwrap().path()).unwrap();
        assert!(!saved.contains("private-secret") && !saved.contains("private-code"));
    }

    let reopened = open("first");
    let [record] = reopened.records() else {
        panic!("one saved share");
    };
    assert!(!record.link.active && record.link.url.is_empty());
    assert!(record.link.password_required);
    assert_eq!((record.link.opens, record.photos.len()), (2, 1));

    assert!(open("second").records().is_empty());
    assert!(open("first").records().is_empty());

    let mut history = open("first");
    history.add(&link, &[photo], &[]).unwrap();
    let neighbor = directory.join("keep.txt");
    fs::write(&neighbor, "unrelated").unwrap();
    history.forget().unwrap();
    assert!(neighbor.exists() && open("first").records().is_empty());
}
