//! Who is connected, with what key, and what each may do in which project.
//! In: a key, a project, a capability. Out: who it is, and whether they may.
//! Check: checks/tests/way_in.rs
//!
//! One record, the table. It never holds a key, only its hash.

use crate::{No, no};
use blueprint_contract::asks::Capability;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{collections::BTreeMap, fmt};

/// The name of whoever holds the owner's key. It may only grant, in every project, and can't lose that.
pub const OWNER: &str = "owner";

/// What an ask needs, as `x-needs` in the contract names it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Need {
    /// Only the owner's own key has it, and nobody can be given it.
    #[serde(rename = "grant")]
    Grant,
    #[serde(untagged)]
    Can(Capability),
}

impl fmt::Display for Need {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Grant => f.write_str("grant"),
            Self::Can(capability) => capability.fmt(f),
        }
    }
}

// The two rules that name a capability. Everywhere else one is like the other.

impl Need {
    /// Whoever has `write` also names its window.
    pub fn names_window(self) -> bool {
        self == Self::Can(Capability::Write)
    }

    /// The same, for what a connection has.
    pub fn any_names_window(can: &[Capability]) -> bool {
        can.iter().any(|one| Self::Can(*one).names_window())
    }
}

/// Whoever writes doesn't also decide.
fn writes_and_decides(can: &[Capability]) -> bool {
    can.contains(&Capability::Write)
        && (can.contains(&Capability::Answer) || can.contains(&Capability::Approve))
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Table {
    v: u32,
    owner: String,
    connections: BTreeMap<String, Connection>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Connection {
    key: String,
    /// By project, in the order of the contract. A project with nothing isn't there.
    can: BTreeMap<String, Vec<Capability>>,
    changed: Changed,
}

/// Who changed a connection last, and when.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Changed {
    pub by: String,
    pub at: u64,
}

/// What `grant` gets in place of a key: `sha256:` and its SHA-256 in hex.
pub fn seal(key: &str) -> String {
    let hex: String = Sha256::digest(key.as_bytes())
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    format!("sha256:{hex}")
}

impl Table {
    /// The first one: an owner, and nobody else.
    pub fn new(owner: String) -> Self {
        Self {
            v: 1,
            owner,
            connections: BTreeMap::new(),
        }
    }

    /// Nothing when it isn't a table that this version knows.
    pub fn read(record: &Value) -> Option<Self> {
        let table: Self = serde_json::from_value(record.clone()).ok()?;
        (table.v == 1).then_some(table)
    }

    /// The old owner's key stops, and nothing else is touched.
    pub fn new_owner(&mut self, owner: String) {
        self.owner = owner;
    }

    /// What a connection may do in a project. Where that is nothing, the project isn't there for it.
    fn there(&self, name: &str, project: Option<&str>) -> Result<&[Capability], No> {
        let can = project
            .and_then(|project| self.connections.get(name)?.can.get(project))
            .filter(|can| !can.is_empty());
        match can {
            Some(can) => Ok(can),
            None => no(
                "project",
                "there is no such project here",
                "the owner adds it, or list without a project",
            ),
        }
    }

    /// What a connection may do in a project, and nothing where it isn't there.
    pub fn can(&self, name: &str, project: Option<&str>) -> &[Capability] {
        self.there(name, project).unwrap_or_default()
    }

    /// The projects that this name sees, with what it may do in each. The owner's key sees all of them.
    pub fn projects(&self, name: &str) -> BTreeMap<&str, Vec<Need>> {
        let all = self.connections.iter();
        let seen = all.filter(|(connection, _)| name == OWNER || *connection == name);
        let seen = seen.flat_map(|(_, known)| &known.can);
        seen.map(|(project, can)| match name {
            OWNER => (project.as_str(), vec![Need::Grant]),
            _ => (
                project.as_str(),
                can.iter().map(|c| Need::Can(*c)).collect(),
            ),
        })
        .collect()
    }

    /// Whether this name may do in the project what an ask needs. The owner's key only grants, in every project.
    pub fn may(&self, name: &str, project: Option<&str>, need: Need) -> Result<(), No> {
        let may = match need {
            _ if name == OWNER => need == Need::Grant,
            Need::Grant => {
                self.there(name, project)?;
                false
            }
            Need::Can(capability) => self.there(name, project)?.contains(&capability),
        };
        if may {
            return Ok(());
        }
        let instead = match need {
            Need::Grant => "only the owner",
            Need::Can(_) => "the owner can grant it",
        };
        no("do", format!("this connection may not {need}"), instead)
    }

    /// Adds capabilities, and gives all that the connection has in the project now.
    pub fn give(
        &mut self,
        project: &str,
        to: &str,
        can: &[Capability],
        key: Option<&str>,
        when: Changed,
    ) -> Result<Vec<Capability>, No> {
        if to == OWNER {
            return no("to", "the owner's own key opens only this", "another name");
        }
        let known = self.connections.get(to);
        if known.is_none() && key.is_none() {
            return no(
                "key",
                "a new connection needs one",
                "the hash of a key that you made",
            );
        }
        if key == Some(seal("").as_str()) {
            return no(
                "key",
                "it is the hash of no key",
                "the hash of a key that you made",
            );
        }
        if let Some(key) = key {
            let others = self.connections.iter().filter(|(name, _)| *name != to);
            if key == self.owner || others.into_iter().any(|(_, other)| other.key == key) {
                return no("key", "it is taken", "a new one");
            }
        }
        let mut now: Vec<Capability> = known
            .and_then(|known| known.can.get(project))
            .into_iter()
            .flatten()
            .chain(can)
            .copied()
            .collect();
        now.sort();
        now.dedup();
        if writes_and_decides(&now) {
            return no(
                "can",
                "whoever writes doesn't also decide",
                "two connections",
            );
        }
        match self.connections.get_mut(to) {
            Some(known) => {
                if let Some(key) = key {
                    known.key = key.into();
                }
                known.can.insert(project.into(), now.clone());
                known.changed = when;
            }
            None => {
                let connection = Connection {
                    key: key.unwrap_or_default().into(),
                    can: BTreeMap::from([(project.into(), now.clone())]),
                    changed: when,
                };
                self.connections.insert(to.into(), connection);
            }
        }
        Ok(now)
    }

    /// Takes these back, or all of them, and gives what is left in the project.
    pub fn take_back(
        &mut self,
        project: &str,
        from: &str,
        can: Option<&[Capability]>,
        when: Changed,
    ) -> Result<Vec<Capability>, No> {
        let known = self.connections.get_mut(from);
        let Some((known, has)) = known.and_then(|known| {
            let has = known.can.get(project)?.clone();
            Some((known, has))
        }) else {
            return no("from", "it has nothing here", "connections");
        };
        let left: Vec<Capability> = match can {
            Some(can) => has.into_iter().filter(|one| !can.contains(one)).collect(),
            None => Vec::new(),
        };
        if left.is_empty() {
            known.can.remove(project);
        } else {
            known.can.insert(project.into(), left.clone());
        }
        known.changed = when;
        Ok(left)
    }

    /// Everybody, with what each may do and where. No key and no hash.
    pub fn connections(&self) -> Vec<Value> {
        let line = |(name, known): (&String, &Connection)| serde_json::json!({ "name": name, "can": known.can, "changed": known.changed });
        self.connections.iter().map(line).collect()
    }
}

/// Whose key this is. Blueprint knows a connection by its key, and not by what it says of itself.
pub fn who_is(table: Option<&Table>, key: &str) -> Result<String, No> {
    let hash = seal(key);
    let name = table.filter(|_| !key.is_empty()).and_then(|table| {
        if table.owner == hash {
            return Some(OWNER.to_string());
        }
        let mut all = table.connections.iter();
        all.find(|(_, known)| known.key == hash)
            .map(|(name, _)| name.clone())
    });
    match name {
        Some(name) => Ok(name),
        None => no("connection", "nobody has this key", "the owner grants"),
    }
}
