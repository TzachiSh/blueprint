//! Who is connected, with what key, and what each may do in which project.
//! In: a key, a project, a capability. Out: who it is, and whether they may.
//! Check: checks/tests/way_in.rs
//!
//! One record, the table. It never holds a key, only its hash.

use crate::{No, no};
use blueprint_contract::asks::GrantArgsCanItem as Can;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;

/// The name of whoever holds the owner's key. It may only grant, in every project, and can't lose that.
pub const OWNER: &str = "owner";
/// The capability that only the owner's key has.
const GRANT: &str = "grant";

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
    can: BTreeMap<String, Vec<Can>>,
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

    /// What a project gives to this name, if anything.
    fn there(&self, name: &str, project: Option<&str>) -> Result<Vec<String>, No> {
        if name == OWNER {
            return Ok(vec![GRANT.into()]);
        }
        let can = project
            .and_then(|project| self.connections.get(name)?.can.get(project))
            .filter(|can| !can.is_empty());
        match can {
            Some(can) => Ok(can.iter().map(Can::to_string).collect()),
            None => no(
                "project",
                "there is no such project here",
                "the owner adds it, or list without a project",
            ),
        }
    }

    /// All that this name may do in the project, when the capability is among it.
    pub fn may(
        &self,
        name: &str,
        project: Option<&str>,
        capability: &str,
    ) -> Result<Vec<String>, No> {
        let can = self.there(name, project)?;
        if can.iter().any(|one| one == capability) {
            return Ok(can);
        }
        no(
            "do",
            format!("this connection may not {capability}"),
            if capability == GRANT {
                "only the owner"
            } else {
                "the owner can grant it"
            },
        )
    }

    /// Adds capabilities, and gives all that the connection has in the project now.
    pub fn give(
        &mut self,
        project: &str,
        to: &str,
        can: &[Can],
        key: Option<&str>,
        when: Changed,
    ) -> Result<Vec<Can>, No> {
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
        let mut now: Vec<Can> = known
            .and_then(|known| known.can.get(project))
            .into_iter()
            .flatten()
            .chain(can)
            .copied()
            .collect();
        now.sort();
        now.dedup();
        if now.contains(&Can::Write) && (now.contains(&Can::Answer) || now.contains(&Can::Approve))
        {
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
        can: Option<&[Can]>,
        when: Changed,
    ) -> Result<Vec<Can>, No> {
        let known = self.connections.get_mut(from);
        let Some((known, has)) = known.and_then(|known| {
            let has = known.can.get(project)?.clone();
            Some((known, has))
        }) else {
            return no("from", "it has nothing here", "connections");
        };
        let left: Vec<Can> = match can {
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
