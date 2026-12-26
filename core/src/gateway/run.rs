//! Who asks, may they, is it well formed. Then load what the feature names, hand it over, save, tell.
//! It knows no ask by name.

use super::{Core, shape::Shape, table_place};
use crate::{
    No,
    entities::access::{Table, who_is},
    features::{Ask, Load, Loaded, ON, Who},
    no,
    ports::{Done, Events, Refused, Store},
};
use serde_json::{Map, Value, json};
use sha2::{Digest, Sha256};
use std::{
    sync::atomic::Ordering,
    time::{SystemTime, UNIX_EPOCH},
};

/// The first part of a field that the trace may hold. Whatever else stands there may be somebody's words.
const FIELDS: &[&str] = &[
    "ask",
    "v",
    "id",
    "do",
    "project",
    "plan",
    "args",
    "connection",
    "store",
    "blueprint",
    "to",
    "from",
    "can",
    "key",
];

impl<S: Store, E: Events> Core<S, E> {
    /// One ask. `key` is the key of the connection and `window` the name of its window, or empty.
    /// It never fails: what can't be done is a refusal that names the field.
    pub async fn ask(&self, key: &str, window: &str, ask: Value) -> Value {
        let id = ask.get("id").and_then(Value::as_str);
        let id = id.filter(|id| id.chars().count() <= self.shapes.longest_id);
        match self.answer(key, window, &ask, id).await {
            Ok(answer) => {
                tracing::info!(id, ok = true, "out");
                answer
            }
            Err(no) => {
                let field = no.field.split('/').next().unwrap_or_default();
                let field = if FIELDS.contains(&field) { field } else { "?" };
                tracing::info!(id, ok = false, field, "out");
                json!({ "id": id, "ok": false, "why": { "field": no.field, "says": no.says, "instead": no.instead } })
            }
        }
    }

    async fn answer(
        &self,
        key: &str,
        window: &str,
        ask: &Value,
        id: Option<&str>,
    ) -> Result<Value, No> {
        let (fields, name, shape) = self.shapes.outside(ask)?;
        let table = self.table().await?.1;
        let who = who_is(table.as_ref(), key)?;
        let Some(table) = table else {
            return no("connection", "nobody has this key", "the owner grants");
        };
        if window.chars().count() > 200 {
            return no(
                "connection",
                "the name of the window is too long",
                "200 characters at most",
            );
        }
        tracing::info!(id, who, window, ask = name, "in");
        let project = fields.get("project").and_then(Value::as_str);
        if shape.in_project && project.is_none() {
            return no("project", "which project", "list, without a project");
        }
        self.may(shape, &table, &who, project, window)?;
        self.shapes.inside(shape, ask)?;
        let Some(feature) = ON
            .iter()
            .flat_map(|asks| asks.iter())
            .find(|a| a.name == name)
        else {
            return no(
                "do",
                "this Blueprint can't do that yet",
                "ask whoever runs it for a newer one",
            );
        };
        let args = fields.get("args").cloned().unwrap_or_else(|| json!({}));
        let who = Who {
            name: &who,
            project,
            at: self.now(),
        };
        let id = id.unwrap_or_default();
        if !feature.loads.iter().any(changes) {
            let mut got = Loaded {
                access: Some(table),
            };
            return Ok(done(id, (feature.run)(&mut got, &args, &who)?));
        }
        let plan = fields.get("plan").and_then(Value::as_str);
        self.change(feature, &args, &who, window, id, name, plan)
            .await
    }

    /// The capability that the schema names, in this project. An ask that needs none is for every known connection.
    fn may(
        &self,
        shape: &Shape,
        table: &Table,
        who: &str,
        project: Option<&str>,
        window: &str,
    ) -> Result<(), No> {
        let Some(needs) = shape.needs else {
            return Ok(());
        };
        table.may(who, project, needs)?;
        if needs.names_window() && window.is_empty() {
            return no("connection", "no window name", "name the window");
        }
        Ok(())
    }

    /// Done once for each id of a window: the same one again gets its first answer.
    #[expect(clippy::too_many_arguments, reason = "the parts of one ask")]
    async fn change(
        &self,
        feature: &Ask,
        args: &Value,
        who: &Who<'_>,
        window: &str,
        id: &str,
        name: &str,
        plan: Option<&str>,
    ) -> Result<Value, No> {
        let asker = format!("{}/{window}", who.name);
        let mark = mark(&json!([name, who.project, plan, args]));
        let same = |known: Done| match known.mark == mark {
            true => Ok(known.answer),
            false => no("id", "this id was another ask", "a new id"),
        };
        for _ in 0..200 {
            let (mut got, n) = self.load(feature.loads).await?;
            // After the load: whatever it shows of this id is in the store by now. The other way round, the same ask
            // sent twice at once could run on what its first copy saved, and get a refusal for what was done.
            if let Some(known) = self.store.find(&asker, id).await.map_err(refused)? {
                return same(known);
            }
            let answer = done(id, (feature.run)(&mut got, args, who)?);
            let Loaded {
                access: Some(table),
            } = got
            else {
                return no("blueprint", "it broke here", "tell whoever runs Blueprint");
            };
            let record = (table_place(), n, json!(table));
            let done = Done {
                who: asker.clone(),
                id: id.into(),
                mark: mark.clone(),
                answer: answer.clone(),
            };
            match self.store.add(done, vec![record]).await {
                Ok(()) => {
                    tracing::info!(id, "saved");
                    if let Some(project) = who.project {
                        self.events.tell(project, plan).await;
                    }
                    return Ok(answer);
                }
                Err(Refused::First) => {}
                Err(Refused::Known(known)) => return same(known),
                Err(other) => return Err(refused(other)),
            }
        }
        no("ask", "too many at once", "the same ask again")
    }

    /// What the ask names, and the number of the version that it stands on.
    async fn load(&self, loads: &[Load]) -> Result<(Loaded, u64), No> {
        let (mut got, mut n) = (Loaded { access: None }, 0);
        for load in loads {
            match load {
                Load::Access | Load::ChangeAccess => (n, got.access) = self.table().await?,
                _ => {
                    return no(
                        "do",
                        "this Blueprint can't do that yet",
                        "ask whoever runs it for a newer one",
                    );
                }
            }
        }
        Ok((got, n))
    }

    /// The newest table and its number. Nothing when there is none, or when it can't be read.
    async fn table(&self) -> Result<(u64, Option<Table>), No> {
        let version = self
            .store
            .get(&table_place(), None)
            .await
            .map_err(refused)?;
        Ok(match version {
            Some(version) => (version.n, version.value.as_ref().and_then(Table::read)),
            None => (0, None),
        })
    }

    /// In milliseconds since 1970, and never the same twice.
    fn now(&self) -> u64 {
        let clock = SystemTime::now().duration_since(UNIX_EPOCH);
        let clock = clock.map_or(0, |since| since.as_millis() as u64);
        // `last` is the next free one: the clock, or one more than the ask before in the same millisecond.
        self.last.fetch_max(clock, Ordering::SeqCst);
        self.last.fetch_add(1, Ordering::SeqCst)
    }
}

fn changes(load: &Load) -> bool {
    matches!(
        load,
        Load::ChangePlan { .. } | Load::ChangeProject | Load::ChangeAccess
    )
}

fn done(id: &str, out: Map<String, Value>) -> Value {
    let mut answer = Map::from_iter([
        ("id".to_string(), json!(id)),
        ("ok".to_string(), json!(true)),
    ]);
    answer.extend(out);
    Value::Object(answer)
}

fn refused(refused: Refused) -> No {
    let (field, says, instead) = match refused {
        Refused::Busy(_) => ("store", "it is busy", "the same ask again"),
        _ => (
            "blueprint",
            "it broke here, and may have been saved",
            "the same ask again, with the same id",
        ),
    };
    No {
        field: field.into(),
        says: says.into(),
        instead: instead.into(),
    }
}

/// A short hash of what was asked. The order of fields changes nothing.
fn mark(asked: &Value) -> String {
    fn sorted(value: &Value) -> Value {
        match value {
            Value::Object(all) => {
                let mut all: Vec<_> = all.iter().map(|(k, v)| json!([k, sorted(v)])).collect();
                all.sort_by_key(|pair| pair[0].as_str().map(str::to_string));
                json!({ "object": all })
            }
            Value::Array(all) => all.iter().map(sorted).collect(),
            other => other.clone(),
        }
    }
    let hash = Sha256::digest(sorted(asked).to_string().as_bytes());
    hash.iter()
        .take(8)
        .map(|byte| format!("{byte:02x}"))
        .collect()
}
