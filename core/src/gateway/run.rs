//! Who asks, may they, is it well formed. Then load what the feature names, hand it over, save, tell.
//! It knows no ask by name.

use super::{Core, Id, PLANS, plan_place, shape::Shape, table_place};
use crate::{
    No,
    clock::By,
    entities::{
        access::{Need, Table, who_is},
        plan::{Plan, line},
    },
    fault::says,
    features::{Ask, Lines, Load, Loaded, ON, Page, Plans, Who, whole},
    mark::mark,
    no,
    ports::{Done, Events, Place, Record, Refused, Store, Which},
    turns::Turn,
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

/// What an ask that waits saw when it looked last. As long as the first two are the same, so is the third.
struct Seen {
    /// Of all plans of the project.
    mark: String,
    can: Vec<Capability>,
    news: Option<Value>,
}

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
        let limit = feature(ask["do"].as_str()).and_then(|one| one.limit);
        let answer = self.answer(key, window, &ask, its, gone);
        let answer = match limit {
            // Its connection to the store goes with it, and the next ask gets another one.
            Some(limit) => timeout(limit, answer)
                .await
                .unwrap_or_else(|_| no(code!("store_busy"), "store", [])),
            None => answer.await,
        };
        match answer {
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
                let reader = self.reader(key);
                let says = says(&no, reader);
                refusal(id, no.code, &no.field, says, &no.details, reader)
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
        let field = |name: &str| fields.get(name).and_then(Value::as_str);
        let asked = Asked {
            id,
            key,
            window,
            name,
            shape,
            feature: feature(Some(name)),
            project: field("project"),
            plan: field("plan"),
            args: fields.get("args").cloned().unwrap_or_else(|| json!({})),
        };
        // It stands in line before it asks the store for anything, so those that change one record go in the order in
        // which they came. One that is refused leaves the line right then.
        let (turn, (feature, mut table, mut who)) =
            tokio::try_join!(biased; self.turn(&asked), self.let_in(&asked, ask))?;
        if let Some((turn, has_waited)) = turn {
            // What was taken back meanwhile counts.
            if has_waited {
                (table, who) = self.known(&asked).await?;
                may(&asked, &table, &who)?;
            }
            return self.change(&asked, feature, &table, &who, turn).await;
        }
        self.look(&asked, feature, table, who, gone).await
    }

    /// Its turn, and whether it had to wait for it. Nothing for an ask that changes nothing, or that doesn't name its plan: that one is refused when it loads it.
    async fn turn(&self, asked: &Asked<'_>) -> Result<Option<(Turn, bool)>, No> {
        let loads = asked.feature.map_or(&[][..], |feature| feature.loads);
        let place = loads.iter().find_map(|load| match load {
            Load::ChangePlan { .. } => Some(plan_place(asked.project?, asked.plan?)),
            Load::ChangeAccess => Some(table_place()),
            _ => None,
        });
        let Some(place) = place else {
            return Ok(None);
        };
        match self.turns.wait(place).await {
            Some(turn) => Ok(Some(turn)),
            None => no(code!("store_busy"), "store", []),
        }
    }

    /// Who has this key now, and the newest table.
    async fn known(&self, asked: &Asked<'_>) -> Result<(Table, String), No> {
        let table = self.table().await.map_err(refused)?.1;
        let who = who_is(table.as_ref(), asked.key, &self.made)?;
        match table {
            Some(table) => Ok((table, who)),
            None => no(code!("key_unknown"), "connection", []),
        }
    }

    /// Who asks, whether they may, and whether what they send is well formed.
    async fn let_in<'a>(
        &self,
        asked: &Asked<'a>,
        ask: &Value,
    ) -> Result<(&'a Ask, Table, String), No> {
        let (id, key, window, shape) = (asked.id, asked.key, asked.window, asked.shape);
        let (table, who) = self.known(asked).await?;
        let longest = self.shapes.longest_window;
        if window.chars().count() > longest {
            let most = [("most", longest.into())];
            return no(code!("window_name"), "connection", most);
        }
        let hidden = |text| self.secrets.hide(key, text);
        let (whose, from) = (hidden(&who), hidden(window));
        tracing::info!(id, who = whose, window = from, ask = asked.name, "in");
        if shape.in_project && asked.project.is_none() {
            return no(code!("field_missing"), "project", []);
        }
        may(asked, &table, &who)?;
        if let Some((project, window)) = agent(asked, &table, &who) {
            self.agents.asks(project, window, &self.clock);
        }
        self.shapes.inside(shape, ask)?;
        match asked.feature {
            Some(feature) => Ok((feature, table, who)),
            None => not_built_yet(),
        }
    }

    /// Changes nothing. An ask that waits sleeps until something is saved, and looks again. It ends only when that is news
    /// for whoever asks.
    async fn look(
        &self,
        asked: &Asked<'_>,
        feature: &Ask,
        mut table: Table,
        mut who: String,
        gone: impl Future<Output = ()> + Send,
    ) -> Result<Value, No> {
        let wait = feature.news.and_then(|_| whole(&asked.args["wait"]));
        let mut until = Instant::now() + Duration::from_secs(wait.unwrap_or_default());
        let mut news = self.news.subscribe();
        let mut gone = pin!(gone);
        let mut waits = None;
        let mut before: Option<Seen> = None;
        loop {
            // Before the look: what is saved during it wakes this ask once more.
            let stops = *news.borrow_and_update();
            let asks = self.who(asked, &table, &who);
            // Every save of every project wakes it, and most are in another one.
            let is_as_before = match &before {
                Some(seen) if !stops && Instant::now() < until && seen.can == asks.can => {
                    seen.mark == self.mark(asked.project).await.map_err(refused)?
                }
                _ => false,
            };
            if !is_as_before {
                let (mut got, _) = self.load(asked, feature, Some(&table)).await?;
                let now = feature.news.map(|news| news(&got, &asks));
                if feature.loads.contains(&Load::Lines) {
                    // It is about many projects, and what may be read there can be another by now.
                    let newest = self.table().await.map_err(refused)?.1;
                    if newest.as_ref() != Some(&table) {
                        who = who_is(newest.as_ref(), asked.key, &self.made)?;
                        table = newest.unwrap_or(table);
                        may(asked, &table, &who)?;
                        continue;
                    }
                }
                let same = match &before {
                    None => asked.args["mark"] == got.plans.mark.as_str(),
                    Some(before) => before.news == now,
                };
                if wait.is_none() || !same || stops || Instant::now() >= until {
                    let out = (feature.run)(&mut got, &asked.args, &asks)?;
                    return Ok(done(asked.id, out));
                }
                before = Some(Seen {
                    mark: got.plans.mark,
                    can: asks.can.to_vec(),
                    news: now,
                });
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
        turn: Turn,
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
            let loaded = self.load(asked, feature, None).await;
            // After the load: whatever it shows of this id is in the store by now. The other way round, it could run on what an
            // earlier try saved so late that its answer was given up, and get a refusal for what was done.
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
                let (value, line) = match place.kind {
                    PLANS => (
                        json!(got.plan),
                        Some(line(got.plan.as_ref(), &self.made_by)),
                    ),
                    _ => (json!(got.access), None),
                };
                Record {
                    place,
                    on: n,
                    value,
                    line,
                }
            });
            match self.store.add(done, records.collect()).await {
                Ok(()) => {
                    tracing::info!(id, "saved");
                    self.wake();
                    // Whoever comes next doesn't wait for the bell.
                    drop(turn);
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
    ) -> Result<(Loaded<'_>, Vec<(Place, u64)>), No> {
        let mut on = Vec::new();
        let mut got = Loaded {
            form: &self.form,
            parts: &self.parts,
            agents: &self.agents,
            access: None,
            plan: None,
            plans: Plans::default(),
            lines: Lines::default(),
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
                Load::Plans => got.plans = self.plans(asked.project).await.map_err(refused)?,
                Load::Lines => {
                    let table = table.cloned();
                    got.lines = self.lines(asked, table.as_ref()).await?;
                    got.access = table;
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

    /// The lines for one page of all projects where whoever asks may do what the ask needs. The list of one project has its
    /// plans, and takes nothing.
    async fn lines(&self, asked: &Asked<'_>, table: Option<&Table>) -> Result<Lines, No> {
        if asked.project.is_some() {
            let args = asked.args.as_object().into_iter().flatten();
            let args = args.map(|(name, _)| format!("args/{name}"));
            return match args.min() {
                Some(field) => no(code!("field_unknown"), field, []),
                None => Ok(Lines::default()),
            };
        }
        let page = Page::read(&asked.args)?;
        let who = who_is(table, asked.key, &self.made)?;
        let all = table
            .map(|table| table.projects(&who))
            .into_iter()
            .flatten();
        let all =
            all.filter(|(_, can)| asked.shape.needs.is_some_and(|needs| can.contains(&needs)));
        let projects: Vec<String> = all.map(|(project, _)| project.to_string()).collect();
        if projects.is_empty() {
            return Ok(Lines::default());
        }
        let open = self.store.lines(&projects, Which::Open).await;
        let open = open.map_err(refused)?;
        let done = match page.done_ones() {
            Some((after, most)) => {
                let done = self.store.lines(&projects, Which::Done { after, most });
                done.await.map_err(refused)?
            }
            None => Vec::new(),
        };
        Ok(Lines { open, done })
    }

    /// All plans of a project. One that can't be read is named, and hides no other.
    pub(super) async fn plans(&self, project: Option<&str>) -> Result<Plans, Refused> {
        let Some(project) = project else {
            return Ok(Plans::default());
        };
        let mut found = self.store.list(PLANS, project).await?;
        found.sort_by(|a, b| a.0.cmp(&b.0));
        let mut plans = Plans {
            mark: mark_of(found.iter().map(|(id, version)| (id, version.n))),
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

    /// The mark that `plans` would give, without reading a plan.
    async fn mark(&self, project: Option<&str>) -> Result<String, Refused> {
        let Some(project) = project else {
            return Ok(Plans::default().mark);
        };
        let mut found = self.store.numbers(PLANS, project).await?;
        found.sort();
        Ok(mark_of(found.iter().map(|(id, n)| (id, *n))))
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

fn feature(name: Option<&str>) -> Option<&'static Ask> {
    ON.iter()
        .copied()
        .flatten()
        .find(|ask| Some(ask.name) == name)
}

/// Of the plans of a project, by their id, each with its number.
fn mark_of<'a>(plans: impl Iterator<Item = (&'a String, u64)>) -> String {
    mark(&plans.map(|plan| json!(plan)).collect())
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
    let waits = asked.feature.is_some_and(|ask| ask.news.is_some());
    let names =
        needs.names_window() || waits && Need::any_names_window(table.can(who, asked.project));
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
