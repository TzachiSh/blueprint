//! Who asks, may they, is it well formed. Then load what the feature names, hand it over, save, tell.
//! It knows no ask by name.

use super::{Core, Id, PLANS, plan_place, shape::Shape, table_place};
use crate::{
    No,
    clock::By,
    entities::{
        access::{Need, Table, who_is},
        plan::Plan,
    },
    fault::says,
    features::{Ask, Each, Load, Loaded, ON, Plans, Who, whole},
    mark::mark,
    no,
    ports::{Done, Events, Place, Refused, Store, Version},
};
use blueprint_contract::{asks::Capability, code, errors::refusal};
use serde_json::{Map, Value, json};
use std::{
    future::{Future, pending},
    pin::pin,
    time::Duration,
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
        let its = self.id(key, &ask);
        self.ask_as(&its, key, window, ask, pending()).await
    }

    /// The same, for who has asked for the `id` of the answer already.
    /// One that waits ends its wait when `gone` ends: nobody is there any more to hear the answer.
    pub async fn ask_as(
        &self,
        its: &Id,
        key: &str,
        window: &str,
        ask: Value,
        gone: impl Future<Output = ()> + Send,
    ) -> Value {
        let id = its.text.as_str();
        match self.answer(key, window, &ask, its, gone).await {
            Ok(answer) => {
                tracing::info!(id, ok = true, "out");
                answer
            }
            Err(no) => {
                let no = self.secrets.clean(key, no);
                let field = no.field.split('/').next().unwrap_or_default();
                let known = FIELDS.contains(&field) || self.form.knows(field);
                let field = if known { field } else { "?" };
                tracing::info!(id, ok = false, code = no.code.name(), field, "out");
                let says = says(&no, self.reader(key));
                refusal(id, no.code, &no.field, says, &no.details)
            }
        }
    }

    async fn answer(
        &self,
        key: &str,
        window: &str,
        ask: &Value,
        id: &Id,
        gone: impl Future<Output = ()> + Send,
    ) -> Result<Value, No> {
        let (fields, name, shape) = self.shapes.outside(ask)?;
        // The `id` stands in every answer and in the log, so one with a key in it does nothing.
        if !id.is_of_ask {
            return no(code!("misfit"), "id", []);
        }
        let id = id.text.as_str();
        let table = self.table().await.map_err(refused)?.1;
        let who = who_is(table.as_ref(), key, &self.made)?;
        let Some(table) = table else {
            return no(code!("key_unknown"), "connection", []);
        };
        let longest = self.shapes.longest_window;
        if window.chars().count() > longest {
            let most = [("most", longest.into())];
            return no(code!("window_name"), "connection", most);
        }
        let hidden = |text| self.secrets.hide(key, text);
        let (whose, from) = (hidden(&who), hidden(window));
        tracing::info!(id, who = whose, window = from, ask = name, "in");
        let field = |name: &str| fields.get(name).and_then(Value::as_str);
        let asked = Asked {
            id,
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
            return no(code!("field_missing"), "project", []);
        }
        may(&asked, &table, &who)?;
        if let Some((project, window)) = agent(&asked, &table, &who) {
            self.agents.asks(project, window, &self.clock);
        }
        self.shapes.inside(shape, ask)?;
        // A wait is for the news of one project.
        let has_args = asked.args.as_object().is_some_and(|args| !args.is_empty());
        if shape.or_all && asked.project.is_none() && has_args {
            return no(code!("field_missing"), "project", []);
        }
        let Some(feature) = asked.feature else {
            return not_built_yet();
        };
        if feature.loads.iter().any(changes) {
            return self.change(&asked, feature, &table, &who).await;
        }
        self.look(&asked, feature, table, who, gone).await
    }

    /// Changes nothing. An ask that waits sleeps until something is saved, and looks again.
    async fn look(
        &self,
        asked: &Asked<'_>,
        feature: &Ask,
        mut table: Table,
        mut who: String,
        gone: impl Future<Output = ()> + Send,
    ) -> Result<Value, No> {
        let wait = match waits(feature) {
            true => whole(&asked.args["wait"]),
            false => None,
        };
        let mut until = Instant::now() + Duration::from_secs(wait.unwrap_or_default());
        let mut news = self.news.subscribe();
        let mut gone = pin!(gone);
        let mut waits = None;
        loop {
            // Before the look: what is saved during it wakes this ask once more.
            let stops = *news.borrow_and_update();
            let (mut got, _) = self.load(asked, feature, Some(&table), &who).await?;
            let same = asked.args["mark"] == got.plans.mark.as_str();
            if wait.is_none() || !same || stops || Instant::now() >= until {
                let out = (feature.run)(&mut got, &asked.args, &self.who(asked, &table, &who))?;
                return Ok(done(asked.id, out));
            }
            if let (None, Some((project, window))) = (&waits, agent(asked, &table, &who)) {
                waits = Some(self.agents.waits(project, window, &self.clock));
            }
            tokio::select! {
                _ = timeout_at(until, news.changed()) => {}
                () = &mut gone => until = Instant::now(),
            }
            // The key may be another one by now, and what it may do too.
            let newest = self.table().await.map_err(refused)?.1;
            who = who_is(newest.as_ref(), asked.key, &self.made)?;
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
        let who = self.who(asked, table, who);
        let asker = format!("{}/{}", who.by.name, who.window);
        let mark = mark(&json!([asked.name, who.project, plan, args]));
        let same = |known: Done| match known.mark == mark {
            true => Ok(known.answer),
            false => no(code!("id_used"), "id", []),
        };
        for _ in 0..200 {
            let loaded = self.load(asked, feature, None, who.by.name).await;
            // After the load: whatever it shows of this id is in the store by now. The other way round, the same ask
            // sent twice at once could run on what its first copy saved, and get a refusal for what was done.
            if let Some(known) = self.store.find(&asker, id).await.map_err(refused)? {
                return same(known);
            }
            let (mut got, on) = loaded?;
            // It takes its times now, after the load, so they are later than everything in what this ask changes.
            let answer = done(id, (feature.run)(&mut got, args, &who)?);
            // Later than all of them: the next start goes on from this one.
            let at = self.clock.now();
            if let Some(plan) = &mut got.plan {
                plan.at = at;
            }
            if let Some(table) = &mut got.access {
                table.at = at;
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
        no(code!("too_many"), "ask", [])
    }

    /// Whoever waits looks again.
    fn wake(&self) {
        self.news.send_modify(|_| {});
    }

    fn who<'a>(&'a self, asked: &Asked<'a>, table: &'a Table, name: &'a str) -> Who<'a> {
        Who {
            by: By {
                name,
                ask: asked.id,
                clock: &self.clock,
            },
            window: asked.window,
            can: table.can(name, asked.project),
            project: asked.project,
        }
    }

    /// What the ask names, and where each record that it changes stands, with the number of its version.
    /// `table` is the newest one, for an ask that only looks.
    async fn load(
        &self,
        asked: &Asked<'_>,
        feature: &Ask,
        table: Option<&Table>,
        who: &str,
    ) -> Result<(Loaded<'_>, Vec<(Place, u64)>), No> {
        let mut on = Vec::new();
        let mut got = Loaded {
            form: &self.form,
            parts: &self.parts,
            agents: &self.agents,
            access: None,
            plan: None,
            plans: Plans::default(),
            each: Vec::new(),
        };
        for load in feature.loads {
            match *load {
                Load::Access => got.access = table.cloned(),
                Load::ChangeAccess => {
                    let (n, table) = self.table().await.map_err(refused)?;
                    // Never write over one that can't be read.
                    if table.is_none() {
                        return no(code!("key_unknown"), "connection", []);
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
                Load::Each => {
                    if let (None, Some(table)) = (asked.project, table) {
                        got.each = self.projects(asked, table, who).await?;
                    }
                }
                Load::Project | Load::ChangeProject => return not_built_yet(),
            }
        }
        Ok((got, on))
    }

    /// The plan that the ask names. `begins`: a new one when there is none.
    async fn plan(&self, asked: &Asked<'_>, begins: bool) -> Result<(Place, u64, Plan), No> {
        let (Some(project), Some(id)) = (asked.project, asked.plan) else {
            return no(code!("field_missing"), "plan", []);
        };
        let place = plan_place(project, id);
        let version = self.store.get(&place, None).await.map_err(refused)?;
        let Some(version) = version else {
            return match begins {
                true => Ok((place, 0, Plan::new(id, asked.window))),
                false => no(code!("plan_unknown"), "plan", []),
            };
        };
        let plan = version.value.as_ref();
        match plan.and_then(|plan| Plan::read(plan, &self.form)) {
            Some(plan) => Ok((place, version.n, plan)),
            None => no(code!("plan_unreadable"), "plan", []),
        }
    }

    /// All plans of a project. One that can't be read is named, and hides no other.
    pub(super) async fn plans(&self, project: Option<&str>) -> Result<Plans, Refused> {
        let Some(project) = project else {
            return Ok(Plans::default());
        };
        Ok(self.read(self.store.list(PLANS, project).await?))
    }

    /// Each project that this connection may read. One that isn't there in time has the reason in its place.
    async fn projects(&self, asked: &Asked<'_>, table: &Table, who: &str) -> Result<Vec<Each>, No> {
        let needs = |name: &&str| match asked.shape.needs {
            Some(needs) => table.may(who, Some(name), needs).is_ok(),
            None => true,
        };
        let names: Vec<&str> = table.projects(who).into_keys().filter(needs).collect();
        let lets = |name: &str| may_in(asked, table, who, Some(name));
        let open: Vec<&str> = names.iter().copied().filter(|n| lets(n).is_ok()).collect();
        let mut found = self.each(&open).await.map_err(refused)?;
        let each = names.into_iter().map(|name| {
            let late = || No::new(code!("project_not_read"), "project", []);
            let plans = lets(name).and_then(|()| found.remove(name).ok_or_else(late));
            Each {
                project: name.into(),
                can: table.can(who, Some(name)).to_vec(),
                plans: plans.map_err(|no| self.why(asked, &no)),
            }
        });
        Ok(each.collect())
    }

    /// What stands in the place of a project that this ask can't give.
    fn why(&self, asked: &Asked<'_>, no: &No) -> Value {
        let says = says(no, self.reader(asked.key));
        refusal(asked.id, no.code, &no.field, says, &no.details)["why"].take()
    }

    pub(super) fn read(&self, mut found: Vec<(String, Version)>) -> Plans {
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
        plans
    }

    /// The newest table and its number. Nothing when there is none, or when it can't be read.
    pub(super) async fn table(&self) -> Result<(u64, Option<Table>), Refused> {
        let version = self.store.get(&table_place(), None).await?;
        Ok(match version {
            Some(version) => (version.n, version.value.as_ref().and_then(Table::read)),
            None => (0, None),
        })
    }
}

/// The capability that the schema names, in this project. An ask that needs none is for every known connection,
/// and so is one that is about all projects: it gives only what this connection sees.
fn may(asked: &Asked, table: &Table, who: &str) -> Result<(), No> {
    if asked.shape.or_all && asked.project.is_none() {
        return Ok(());
    }
    may_in(asked, table, who, asked.project)
}

fn may_in(asked: &Asked, table: &Table, who: &str, project: Option<&str>) -> Result<(), No> {
    let Some(needs) = asked.shape.needs else {
        return Ok(());
    };
    table.may(who, project, needs)?;
    let waits = asked.feature.is_some_and(waits);
    let names = needs.names_window() || waits && Need::any_names_window(table.can(who, project));
    if names && asked.window.is_empty() {
        return no(code!("window_missing"), "connection", []);
    }
    Ok(())
}

/// The project and the window, when an agent asks: whoever may write there. The owner's page may not.
fn agent<'a>(asked: &Asked<'a>, table: &Table, who: &str) -> Option<(&'a str, &'a str)> {
    let writes = table.can(who, asked.project).contains(&Capability::Write);
    let project = asked
        .project
        .filter(|_| writes && !asked.window.is_empty())?;
    Some((project, asked.window))
}

fn not_built_yet<T>() -> Result<T, No> {
    no(code!("not_built_yet"), "do", [])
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
    match refused {
        Refused::Busy(_) => No::new(code!("store_busy"), "store", []),
        _ => No::new(code!("maybe_saved"), "blueprint", []),
    }
}
