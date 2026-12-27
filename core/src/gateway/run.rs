//! Who asks, may they, is it well formed. Then load what the feature names, hand it over, save, tell.
//! It knows no ask by name.

use super::{Core, PLANS, plan_place, shape::Shape, table_place};
use crate::{
    No,
    entities::{
        access::{Need, Table, who_is},
        plan::Plan,
    },
    features::{Ask, Load, Loaded, ON, Plans, Who, whole},
    mark::mark,
    no,
    ports::{Done, Events, Place, Refused, Store},
};
use serde_json::{Map, Value, json};
use std::{
    sync::atomic::Ordering,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tokio::time::{Instant, timeout, timeout_at};

/// The first part of a field that the trace may hold, beside the fields of a plan that the contract names.
/// Whatever else stands there may be somebody's words.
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
    "rev",
    "handled",
    "on",
    "saw",
    "choose",
    "says",
    "ready",
    "stop",
];

/// So long a bell that nobody answers may hold up what is saved already.
const BELL: Duration = Duration::from_secs(1);

/// One ask that is well formed on the outside.
struct Asked<'a> {
    id: &'a str,
    key: &'a str,
    window: &'a str,
    name: &'a str,
    shape: &'a Shape,
    /// Nothing when this Blueprint can't do it yet.
    feature: Option<&'a Ask>,
    project: Option<&'a str>,
    plan: Option<&'a str>,
    args: Value,
}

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
                let known = FIELDS.contains(&field) || self.form.knows(field);
                let field = if known { field } else { "?" };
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
        let table = self.table().await.map_err(refused)?.1;
        let who = who_is(table.as_ref(), key)?;
        let Some(table) = table else {
            return no("connection", "nobody has this key", "the owner grants");
        };
        let longest = self.shapes.longest_window;
        if window.chars().count() > longest {
            return no(
                "connection",
                "the name of the window is too long",
                &format!("{longest} characters at most"),
            );
        }
        tracing::info!(id, who, window, ask = name, "in");
        let field = |name: &str| fields.get(name).and_then(Value::as_str);
        let asked = Asked {
            id: id.unwrap_or_default(),
            key,
            window,
            name,
            shape,
            feature: ON.iter().copied().flatten().find(|ask| ask.name == name),
            project: field("project"),
            plan: field("plan"),
            args: fields.get("args").cloned().unwrap_or_else(|| json!({})),
        };
        if shape.in_project && asked.project.is_none() {
            return no("project", "which project", "list, without a project");
        }
        may(&asked, &table, &who)?;
        self.shapes.inside(shape, ask)?;
        let Some(feature) = asked.feature else {
            return not_yet();
        };
        if feature.loads.iter().any(changes) {
            return self.change(&asked, feature, &table, &who).await;
        }
        self.look(&asked, feature, table, who).await
    }

    /// Changes nothing. An ask that waits sleeps until something is saved, and looks again.
    async fn look(
        &self,
        asked: &Asked<'_>,
        feature: &Ask,
        mut table: Table,
        mut who: String,
    ) -> Result<Value, No> {
        let wait = match waits(feature) {
            true => whole(&asked.args["wait"]),
            false => None,
        };
        let until = Instant::now() + Duration::from_secs(wait.unwrap_or_default());
        let mut news = self.news.subscribe();
        loop {
            // Before the look: what is saved during it wakes this ask once more.
            let stops = *news.borrow_and_update();
            let (mut got, _) = self.load(asked, feature, Some(&table)).await?;
            let same = asked.args["mark"] == got.plans.mark.as_str();
            if wait.is_none() || !same || stops || Instant::now() >= until {
                let out = (feature.run)(&mut got, &asked.args, &self.who(asked, &table, &who))?;
                return Ok(done(asked.id, out));
            }
            let _ = timeout_at(until, news.changed()).await;
            // The key may be another one by now, and what it may do too.
            let newest = self.table().await.map_err(refused)?.1;
            who = who_is(newest.as_ref(), asked.key)?;
            table = newest.unwrap_or(table);
            may(asked, &table, &who)?;
        }
    }

    /// Done once for each id of a window: the same one again gets its first answer.
    async fn change(
        &self,
        asked: &Asked<'_>,
        feature: &Ask,
        table: &Table,
        who: &str,
    ) -> Result<Value, No> {
        let (id, plan, args) = (asked.id, asked.plan, &asked.args);
        let mut who = self.who(asked, table, who);
        let asker = format!("{}/{}", who.name, who.window);
        let mark = mark(&json!([asked.name, who.project, plan, args]));
        let same = |known: Done| match known.mark == mark {
            true => Ok(known.answer),
            false => no("id", "this id was another ask", "a new id"),
        };
        for _ in 0..200 {
            let loaded = self.load(asked, feature, None).await;
            // After the load: whatever it shows of this id is in the store by now. The other way round, the same ask
            // sent twice at once could run on what its first copy saved, and get a refusal for what was done.
            if let Some(known) = self.store.find(&asker, id).await.map_err(refused)? {
                return same(known);
            }
            let (mut got, on) = loaded?;
            // After the load, so that it is later than everything in what this ask changes.
            who.at = self.now();
            let answer = done(id, (feature.run)(&mut got, args, &who)?);
            if let Some(plan) = &mut got.plan {
                plan.at = who.at;
            }
            if let Some(table) = &mut got.access {
                table.at = who.at;
            }
            let done = Done {
                who: asker.clone(),
                id: id.into(),
                mark: mark.clone(),
                answer: answer.clone(),
            };
            let records = on.into_iter().map(|(place, n)| {
                let record = match place.kind {
                    PLANS => json!(got.plan),
                    _ => json!(got.access),
                };
                (place, n, record)
            });
            match self.store.add(done, records.collect()).await {
                Ok(()) => {
                    tracing::info!(id, "saved");
                    self.wake();
                    if let Some(project) = who.project {
                        // It may get lost: whoever waits hears of the change without it.
                        let _ = timeout(BELL, self.events.tell(project, plan)).await;
                    }
                    return Ok(answer);
                }
                Err(Refused::First) => {}
                Err(Refused::Known(known)) => return same(*known),
                Err(other) => {
                    // It may have been saved.
                    self.wake();
                    return Err(refused(other));
                }
            }
        }
        no("ask", "too many at once", "the same ask again")
    }

    /// Whoever waits looks again.
    fn wake(&self) {
        self.news.send_modify(|_| {});
    }

    fn who<'a>(&self, asked: &Asked<'a>, table: &'a Table, name: &'a str) -> Who<'a> {
        Who {
            name,
            window: asked.window,
            can: table.can(name, asked.project),
            project: asked.project,
            at: self.now(),
        }
    }

    /// What the ask names, and where each record that it changes stands, with the number of its version.
    /// `table` is the newest one, for an ask that only looks.
    async fn load(
        &self,
        asked: &Asked<'_>,
        feature: &Ask,
        table: Option<&Table>,
    ) -> Result<(Loaded<'_>, Vec<(Place, u64)>), No> {
        let mut on = Vec::new();
        let mut got = Loaded {
            form: &self.form,
            parts: &self.parts,
            access: None,
            plan: None,
            plans: Plans::default(),
        };
        for load in feature.loads {
            match *load {
                Load::Access => got.access = table.cloned(),
                Load::ChangeAccess => {
                    let (n, table) = self.table().await.map_err(refused)?;
                    // Never write over one that can't be read.
                    if table.is_none() {
                        return no("connection", "nobody has this key", "the owner grants");
                    }
                    got.access = table;
                    on.push((table_place(), n));
                }
                Load::Plan => got.plan = Some(self.plan(asked, false).await?.2),
                Load::ChangePlan { begins } => {
                    let (place, n, plan) = self.plan(asked, begins).await?;
                    plan.living()?;
                    got.plan = Some(plan);
                    on.push((place, n));
                }
                Load::Plans { .. } => {
                    got.plans = self.plans(asked.project).await.map_err(refused)?
                }
                Load::Project | Load::ChangeProject => return not_yet(),
            }
        }
        Ok((got, on))
    }

    /// The plan that the ask names. `begins`: a new one when there is none.
    async fn plan(&self, asked: &Asked<'_>, begins: bool) -> Result<(Place, u64, Plan), No> {
        let (Some(project), Some(id)) = (asked.project, asked.plan) else {
            return no("plan", "which plan", "list");
        };
        let place = plan_place(project, id);
        let version = self.store.get(&place, None).await.map_err(refused)?;
        let Some(version) = version else {
            return match begins {
                true => Ok((place, 0, Plan::new(id, asked.window))),
                false => no("plan", "there is no such plan", "list"),
            };
        };
        let plan = version.value.as_ref();
        match plan.and_then(|plan| Plan::read(plan, &self.form)) {
            Some(plan) => Ok((place, version.n, plan)),
            None => no("plan", "it can't be read", "list"),
        }
    }

    /// All plans of a project. One that can't be read is named, and hides no other.
    pub(super) async fn plans(&self, project: Option<&str>) -> Result<Plans, Refused> {
        let Some(project) = project else {
            return Ok(Plans::default());
        };
        let mut found = self.store.list(PLANS, project).await?;
        found.sort_by(|a, b| a.0.cmp(&b.0));
        let marks: Vec<_> = found.iter().map(|(id, v)| json!([id, v.n])).collect();
        let mut plans = Plans {
            mark: mark(&json!(marks)),
            ..Plans::default()
        };
        for (id, version) in found {
            let plan = version.value.as_ref();
            match plan.and_then(|plan| Plan::read(plan, &self.form)) {
                Some(plan) => plans.all.push(plan),
                None => plans.unreadable.push(id),
            }
        }
        Ok(plans)
    }

    /// The newest table and its number. Nothing when there is none, or when it can't be read.
    pub(super) async fn table(&self) -> Result<(u64, Option<Table>), Refused> {
        let version = self.store.get(&table_place(), None).await?;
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

/// The capability that the schema names, in this project. An ask that needs none is for every known connection,
/// and so is one that is about all projects: it gives only what this connection sees.
fn may(asked: &Asked, table: &Table, who: &str) -> Result<(), No> {
    let Some(needs) = asked.shape.needs else {
        return Ok(());
    };
    if asked.shape.or_all && asked.project.is_none() {
        return Ok(());
    }
    table.may(who, asked.project, needs)?;
    let waits = asked.feature.is_some_and(waits);
    let names =
        needs.names_window() || waits && Need::any_names_window(table.can(who, asked.project));
    if names && asked.window.is_empty() {
        return no("connection", "no window name", "name the window");
    }
    Ok(())
}

fn not_yet<T>() -> Result<T, No> {
    no(
        "do",
        "this Blueprint can't do that yet",
        "ask whoever runs it for a newer one",
    )
}

fn waits(feature: &Ask) -> bool {
    let waits = |load: &Load| matches!(load, Load::Plans { waits: true });
    feature.loads.iter().any(waits)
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
        Refused::Busy(_) => (
            "store",
            "it is away, or busy",
            "the same ask again. If it stays so, somebody has to start it",
        ),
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
