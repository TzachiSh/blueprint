//! The smallest real store. Everything is in memory, and every save is one line at the end of one file.
//! A line: `[who, id, mark, answer, [[kind, project, key, the record as text, its line for the list], ...]]`.
//! A save is one line, so all of it is there or none. A line cut off by a kill comes with #14.

use blueprint_core::ports::{
    After, Done, Line as Short, Lined, Place, Record as Saves, Refused, Store, Version, Which,
};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Write};
use std::path::Path;
use std::sync::{Arc, Mutex};

type Line = (String, String, String, Value, Vec<Record>);
/// kind, project, key, and the record as text, so that one that can't be read stays alone with it. And its line.
type Record = (String, String, String, String, Option<Short>);
type Key = (String, String, String);

/// A clone is a second handle on the same data. Two that were opened on one file don't see each other's saves.
#[derive(Clone)]
pub struct Small(Arc<Mutex<Kept>>);

struct Kept {
    file: File,
    /// Version n is at n - 1. One that can't be read is empty.
    records: BTreeMap<Key, Vec<Option<Value>>>,
    done: HashMap<(String, String), Done>,
    /// With the version that it is made from. What `line` gives is only here, and is made again after a restart.
    lines: BTreeMap<Key, (u64, Short)>,
}

impl Kept {
    fn keep(
        &mut self,
        done: Done,
        records: impl IntoIterator<Item = (Key, Option<Value>, Option<Short>)>,
    ) {
        for (key, value, line) in records {
            let versions = self.records.entry(key.clone()).or_default();
            versions.push(value);
            if let Some(line) = line {
                self.lines.insert(key, (versions.len() as u64, line));
            }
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
            lines: BTreeMap::new(),
        };
        for (who, id, mark, answer, records) in lines(&text, file)? {
            let done = Done {
                who,
                id,
                mark,
                answer,
            };
            let records = records.into_iter().map(|(kind, project, key, text, line)| {
                ((kind, project, key), serde_json::from_str(&text).ok(), line)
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
        .find(|(kind, project, key, ..)| (kind, project, key) == (&place.0, &place.1, &place.2))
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
    async fn add(&self, done: Done, records: Vec<Saves>) -> Result<(), Refused> {
        let mut kept = self.kept()?;
        if let Some(first) = kept.done.get(&(done.who.clone(), done.id.clone())) {
            return Err(Refused::Known(Box::new(first.clone())));
        }
        for (i, Saves { place, on, .. }) in records.iter().enumerate() {
            let newest = kept.records.get(&key(place)).map_or(0, Vec::len) as u64;
            if newest != *on || records[..i].iter().any(|before| before.place == *place) {
                return Err(Refused::First);
            }
        }
        let texts = records.iter().map(|one| {
            let (kind, project, key) = key(&one.place);
            (kind, project, key, one.value.to_string(), one.line.clone())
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
            records.map(|one| (key(&one.place), Some(one.value), one.line)),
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

    async fn numbers(
        &self,
        kind: &'static str,
        project: &str,
    ) -> Result<Vec<(String, u64)>, Refused> {
        let kept = self.kept()?;
        let of_it = kept
            .records
            .iter()
            .filter(|((k, p, _), _)| k == kind && p == project);
        let numbers = of_it.map(|((_, _, key), versions)| (key.clone(), versions.len() as u64));
        Ok(numbers.collect())
    }

    async fn lines(&self, projects: &[String], which: Which) -> Result<Vec<Lined>, Refused> {
        let kept = self.kept()?;
        let all = kept.records.iter();
        let of_them =
            all.filter(|((kind, project, _), _)| kind == "plan" && projects.contains(project));
        let lines = of_them.map(|(key, versions)| {
            let n = versions.len() as u64;
            let line = kept.lines.get(key).filter(|(of, _)| *of == n);
            Lined {
                project: key.1.clone(),
                key: key.2.clone(),
                n,
                line: line.map(|(_, line)| line.clone()),
            }
        });
        let is_open = |one: &Lined| one.line.as_ref().is_none_or(|line| line.is_open);
        Ok(match which {
            Which::Open => lines.filter(is_open).collect(),
            Which::Done { after, most } => {
                let after = after.unwrap_or_default();
                let done = lines.filter(|one| !is_open(one));
                let rest = done.filter(|one| (&one.project, &one.key) > (&after.0, &after.1));
                rest.take(most).collect()
            }
        })
    }

    async fn unlined(
        &self,
        made_by: &str,
        after: After,
        most: usize,
    ) -> Result<Vec<(Place, Version)>, Refused> {
        let kept = self.kept()?;
        let is_after = |(_, project, name): &Key| {
            let after = after.as_ref();
            after.is_none_or(|(p, n)| (project, name) > (p, n))
        };
        let plans = kept.records.iter().filter(|(key, versions)| {
            let line = kept.lines.get(*key);
            let is_right =
                |(n, line): &(u64, Short)| *n == versions.len() as u64 && line.made_by == made_by;
            key.0 == "plan" && is_after(key) && !line.is_some_and(is_right)
        });
        let plans = plans.filter_map(|((_, project, key), versions)| {
            let place = Place {
                kind: "plan",
                project: project.clone(),
                key: key.clone(),
            };
            let value = versions.last()?.clone();
            let n = versions.len() as u64;
            Some((place, Version { n, value }))
        });
        Ok(plans.take(most).collect())
    }

    async fn line(&self, lines: Vec<(Place, u64, Short)>) -> Result<(), Refused> {
        let mut kept = self.kept()?;
        for (place, n, line) in lines {
            let key = key(&place);
            if kept
                .records
                .get(&key)
                .is_some_and(|all| all.len() as u64 == n)
            {
                kept.lines.insert(key, (n, line));
            }
        }
        Ok(())
    }

    async fn find(&self, who: &str, id: &str) -> Result<Option<Done>, Refused> {
        let kept = self.kept()?;
        Ok(kept.done.get(&(who.to_owned(), id.to_owned())).cloned())
    }
}
