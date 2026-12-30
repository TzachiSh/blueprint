//! The smallest real store. Everything is in memory, and every save is one line at the end of one file.
//! A line: `[who, id, mark, answer, [[kind, project, key, the record as text], ...]]`.
//! A save is one line, so all of it is there or none. A line cut off by a kill comes with #14.

use blueprint_core::ports::{Done, Place, Refused, Store, Version};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Write};
use std::path::Path;
use std::sync::{Arc, Mutex};

type Line = (String, String, String, Value, Vec<Record>);
/// kind, project, key, and the record as text, so that one that can't be read stays alone with it.
type Record = (String, String, String, String);
type Key = (String, String, String);

/// A clone is a second handle on the same data. Two that were opened on one file don't see each other's saves.
#[derive(Clone)]
pub struct Small(Arc<Mutex<Kept>>);

struct Kept {
    file: File,
    /// Version n is at n - 1. One that can't be read is empty.
    records: BTreeMap<Key, Vec<Option<Value>>>,
    done: HashMap<(String, String), Done>,
}

impl Kept {
    fn keep(&mut self, done: Done, records: impl IntoIterator<Item = (Key, Option<Value>)>) {
        for (key, value) in records {
            self.records.entry(key).or_default().push(value);
        }
        self.done.insert((done.who.clone(), done.id.clone()), done);
    }
}

fn key(place: &Place) -> Key {
    (
        place.kind.to_owned(),
        place.project.clone(),
        place.key.clone(),
    )
}

fn lines(text: &str, file: &Path) -> io::Result<Vec<Line>> {
    let line = |(i, line)| {
        serde_json::from_str(line).map_err(|e| {
            let says = format!("line {} of {} isn't a save: {e}", i + 1, file.display());
            io::Error::new(io::ErrorKind::InvalidData, says)
        })
    };
    text.lines().enumerate().map(line).collect()
}

impl Small {
    /// Opens the file, or begins it.
    pub fn open(file: &Path) -> io::Result<Self> {
        let mut text = String::new();
        let mut options = OpenOptions::new();
        let mut opened = options.read(true).append(true).create(true).open(file)?;
        opened.read_to_string(&mut text)?;
        let mut kept = Kept {
            file: opened,
            records: BTreeMap::new(),
            done: HashMap::new(),
        };
        for (who, id, mark, answer, records) in lines(&text, file)? {
            let done = Done {
                who,
                id,
                mark,
                answer,
            };
            let records = records.into_iter().map(|(kind, project, key, text)| {
                ((kind, project, key), serde_json::from_str(&text).ok())
            });
            kept.keep(done, records);
        }
        Ok(Self(Arc::new(Mutex::new(kept))))
    }

    fn kept(&self) -> Result<std::sync::MutexGuard<'_, Kept>, Refused> {
        let broke = |_| Refused::Unknown("an ask before this one broke in the store".into());
        self.0.lock().map_err(broke)
    }
}

/// For a check, while no store is open on the file: the newest version of this record can't be read any more.
pub fn spoil(file: &Path, place: &Place) -> io::Result<()> {
    let mut all = lines(&fs::read_to_string(file)?, file)?;
    let place = key(place);
    let records = all.iter_mut().rev().flat_map(|line| line.4.iter_mut());
    let record = records
        .into_iter()
        .find(|(kind, project, key, _)| (kind, project, key) == (&place.0, &place.1, &place.2))
        .ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, "no such record"))?;
    record.3 = "{broken".into();
    let mut text = String::new();
    for line in all {
        text += &serde_json::to_string(&line)?;
        text += "\n";
    }
    fs::write(file, text)
}

impl Store for Small {
    async fn add(&self, done: Done, records: Vec<(Place, u64, Value)>) -> Result<(), Refused> {
        let mut kept = self.kept()?;
        if let Some(first) = kept.done.get(&(done.who.clone(), done.id.clone())) {
            return Err(Refused::Known(Box::new(first.clone())));
        }
        for (i, (place, on, _)) in records.iter().enumerate() {
            let newest = kept.records.get(&key(place)).map_or(0, Vec::len) as u64;
            if newest != *on || records[..i].iter().any(|(before, ..)| before == place) {
                return Err(Refused::First);
            }
        }
        let texts = records.iter().map(|(place, _, value)| {
            let (kind, project, key) = key(place);
            (kind, project, key, value.to_string())
        });
        let line: Line = (
            done.who.clone(),
            done.id.clone(),
            done.mark.clone(),
            done.answer.clone(),
            texts.collect(),
        );
        let mut line = serde_json::to_string(&line).map_err(|e| Refused::Busy(e.to_string()))?;
        line += "\n";
        let written = kept.file.write_all(line.as_bytes());
        let written = written.and_then(|()| kept.file.sync_data());
        written.map_err(|e| Refused::Unknown(e.to_string()))?;
        let records = records.into_iter();
        kept.keep(
            done,
            records.map(|(place, _, value)| (key(&place), Some(value))),
        );
        Ok(())
    }

    async fn get(&self, place: &Place, at: Option<u64>) -> Result<Option<Version>, Refused> {
        let kept = self.kept()?;
        let Some(versions) = kept.records.get(&key(place)) else {
            return Ok(None);
        };
        let n = at.unwrap_or(versions.len() as u64);
        let value = n.checked_sub(1).and_then(|i| versions.get(i as usize));
        Ok(value.map(|value| Version {
            n,
            value: value.clone(),
        }))
    }

    async fn list(
        &self,
        kind: &'static str,
        project: &str,
    ) -> Result<Vec<(String, Version)>, Refused> {
        let kept = self.kept()?;
        let of_it = kept
            .records
            .iter()
            .filter(|((k, p, _), _)| k == kind && p == project);
        let newest = of_it.filter_map(|((_, _, key), versions)| {
            let version = Version {
                n: versions.len() as u64,
                value: versions.last()?.clone(),
            };
            Some((key.clone(), version))
        });
        Ok(newest.collect())
    }

    async fn lists(
        &self,
        kind: &'static str,
        projects: &[&str],
    ) -> Result<Vec<(Place, Version)>, Refused> {
        let mut all = Vec::new();
        for project in projects {
            let found = self.list(kind, project).await?;
            all.extend(found.into_iter().map(|(key, version)| {
                let project = project.to_string();
                (Place { kind, project, key }, version)
            }));
        }
        Ok(all)
    }

    async fn find(&self, who: &str, id: &str) -> Result<Option<Done>, Refused> {
        let kept = self.kept()?;
        Ok(kept.done.get(&(who.to_owned(), id.to_owned())).cloned())
    }
}
