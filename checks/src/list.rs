//! The line that is saved beside each plan. Until the list reads it, these are its readers.

use crate::{
    passes::Harness,
    planning::{AGENT, ANOTHER, OWNER, Plan, full},
    way_in::{Quiet, open},
};
use blueprint_core::{
    Core, Parts,
    ports::{After, Done, Line, Lined, Place, Record, Refused, Store, Version, Which},
};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, BTreeSet},
    sync::{
        Arc, Mutex,
        atomic::{AtomicUsize, Ordering},
    },
};

const P: &str = "contract/new-one/p";

/// Each saved line with what `list` and `todo` work out today from the whole plan, for all plans of the project. It gives the
/// lines, or says which one is wrong.
async fn compared<S: Store>(
    store: &impl Store,
    plan: &Plan<S>,
) -> Result<BTreeMap<String, Line>, String> {
    let list = plan.ok(OWNER, "list", json!({})).await;
    let what = async |by| {
        let todo = plan.ok(by, "todo", json!({})).await;
        let all = todo["result"].as_array().unwrap().clone();
        let all = all.into_iter().map(|mut one| {
            let what = one["what"].take();
            (one["plan"].as_str().unwrap().to_string(), what)
        });
        all.collect::<BTreeMap<String, Value>>()
    };
    let (owners, first, second) = (what(OWNER).await, what(AGENT).await, what(ANOTHER).await);
    let p = ["p".to_string()];
    let mut lines = store.lines(&p, Which::Open).await.unwrap();
    let done = Which::Done {
        after: None,
        most: 1000,
    };
    lines.extend(store.lines(&p, done).await.unwrap());
    let count = lines.len();
    let lines: BTreeMap<String, Line> = lines.into_iter().map(|one| (one.key, one.line)).collect();
    let plans = list["result"].as_array().unwrap();
    let unreadable = list["unreadable"].as_array().into_iter().flatten();
    let unreadable: Vec<&str> = unreadable.map(|name| name.as_str().unwrap()).collect();
    let mut names: Vec<&str> = plans
        .iter()
        .map(|one| one["plan"].as_str().unwrap())
        .collect();
    names.extend(&unreadable);
    names.sort();
    if count != lines.len() || !lines.keys().eq(&names) {
        return Err(format!(
            "{count} lines for {:?}, and the plans are {names:?}",
            lines.keys()
        ));
    }
    for name in unreadable {
        let line = &lines[name];
        if !line.is_open || !line.short.is_null() {
            return Err(format!("{name} can't be read, and its line is {line:?}"));
        }
    }
    for one in plans {
        let name = one["plan"].as_str().unwrap();
        let (line, stage) = (&lines[name], &one["stage"]);
        let of = |todo: &BTreeMap<String, Value>| -> Vec<Value> {
            let what = todo.get(name).and_then(Value::as_array);
            what.cloned().unwrap_or_default()
        };
        let asks = |items: &[Value]| -> Vec<Value> {
            let asks = items.iter().filter(|one| one.get("line").is_some());
            asks.cloned().collect()
        };
        let mut should: BTreeMap<&str, Value> =
            ["title", "stage", "has", "steps", "accepted", "bugs"]
                .map(|field| (field, one[field].clone()))
                .into();
        let mut is_open = false;
        // Of a dropped one `todo` says nothing.
        if stage != "dropped" {
            let items = of(&owners);
            let waits = asks(&items);
            let words = waits.first().map(|first| {
                let words = first["words"].as_str().unwrap().chars();
                words.take(200).collect::<String>()
            });
            let agents = of(if one["has"] == ANOTHER.1 {
                &second
            } else {
                &first
            });
            let is_agents_turn = !asks(&agents).is_empty();
            is_open = stage != "done" || !waits.is_empty() || is_agents_turn;
            should.insert("words", json!(words));
            should.insert("asks", json!(waits.len()));
            should.insert("is_agents_turn", json!(is_agents_turn));
            let find = |field: &str| items.iter().find_map(|one| one[field].as_array());
            if let Some(handled) = find("handled") {
                should.insert("handled", json!(handled.len()));
            }
            if stage == "approved" {
                should.insert("unready", json!(find("set up").map_or(0, Vec::len)));
            }
        }
        if line.is_open != is_open {
            return Err(format!("{name} is open: {is_open}, and not in its line"));
        }
        for (field, should) in should {
            if line.short[field] != should {
                return Err(format!(
                    "{name}, {field}: {should} is right, and the line is {}",
                    line.short
                ));
            }
        }
    }
    Ok(lines)
}

/// The way of a plan, step by step. Each needs the one before.
const STEPS: usize = 10;
async fn goes<S: Store>(plan: &Plan<S>, step: usize) {
    match step {
        0 => {
            let write = json!({ "rev": 0, "set": full() });
            plan.ok(AGENT, "write", write).await;
        }
        1 => {
            let setup = json!({ "setup/mail": { "what": "two accounts", "name": "n" } });
            plan.write(setup).await;
            plan.send(&[]).await;
        }
        2 => {
            plan.words(P, "why?").await;
        }
        3 => {
            let how = "אבג ".repeat(300);
            plan.send(&[json!({ "n": 1, "did": "not", "how": how })])
                .await;
        }
        4 => {
            let todo = plan.ok(OWNER, "todo", json!({})).await;
            let mut all = todo["result"].as_array().unwrap().iter();
            let its = all.find(|one| one["plan"] == plan.name.as_str()).unwrap();
            let lines = its["what"].as_array().unwrap().iter();
            for line in lines.filter_map(|one| one.get("line")) {
                plan.take(line).await;
            }
        }
        5 => {
            plan.approve().await;
        }
        6 => {
            let saw = plan.see().await["marks"]["setup/mail"].clone();
            let ready = json!({ "on": "setup/mail", "ready": true, "saw": saw });
            plan.ok(OWNER, "say", ready).await;
        }
        7 => {
            plan.words("plan", "open it again").await;
        }
        8 => {
            plan.ok(ANOTHER, "take", json!({})).await;
        }
        9 => {
            plan.ok(OWNER, "drop", json!({})).await;
        }
        _ => unreachable!("the way has {STEPS} steps"),
    }
}

/// For all plans in the store, wherever they stand, and again after each change to one of them. The others keep their lines.
pub async fn a_line_says_what_list_and_todo_say<H: Harness>(h: &H) {
    let store = Arc::new(open(h).await);
    let mut plan = Plan::new(&Same(store.clone())).await;
    let mut before = BTreeMap::new();
    let mut stages = BTreeSet::new();
    // One plan stays at each step of the way.
    for last in 0..STEPS {
        plan.name = format!("at-{last}");
        for step in 0..=last {
            goes(&plan, step).await;
            let now = compared(&*store, &plan).await;
            let now = now.unwrap_or_else(|said| panic!("{}, step {step}: {said}", plan.name));
            for (name, line) in &before {
                if *name != plan.name {
                    assert_eq!(now.get(name), Some(line), "{} changed {name}", plan.name);
                }
            }
            stages.insert(now[&plan.name].short["stage"].to_string());
            before = now;
        }
    }

    // No ask makes a plan done yet. So these come beside the core, and a start makes their lines.
    for (from, name, field, value) in [
        ("at-6", "done", "state", json!("done")),
        (
            "at-2",
            "done-and-waits-for-the-agent",
            "state",
            json!("done"),
        ),
        (
            "at-3",
            "done-and-waits-for-the-owner",
            "state",
            json!("done"),
        ),
        ("at-1", "unreadable", "nobody knows it", json!(1)),
    ] {
        let place = |key: &str| Place {
            kind: "plan",
            project: "p".into(),
            key: key.into(),
        };
        let kept = store.get(&place(from), None).await.unwrap().unwrap();
        let mut record = kept.value.unwrap();
        record["plan"]["id"] = json!(name);
        record[field] = value;
        let done = Done {
            who: "another/".into(),
            id: name.into(),
            mark: String::new(),
            answer: json!({}),
        };
        let saved = store.add(done, vec![(place(name), 0, record).into()]);
        saved.await.unwrap();
    }
    assert!(compared(&*store, &plan).await.is_err(), "four have no line");
    let made = plan.world.core.make_lines(|_| ()).await;
    made.expect("the store takes them");
    let lines = compared(&*store, &plan)
        .await
        .unwrap_or_else(|said| panic!("{said}"));
    assert_eq!(lines.len(), STEPS + 4);
    stages.insert(lines["done"].short["stage"].to_string());
    let all: Value = serde_json::from_str(blueprint_contract::ASKS).unwrap();
    let all = all["$defs"]["Stage"]["enum"].as_array().unwrap().iter();
    assert_eq!(
        stages,
        all.map(Value::to_string).collect(),
        "a stage is missing"
    );

    // And it tells when one line is wrong, in whichever field.
    let puts = async |name: &str, line: &Line| {
        let place = Place {
            kind: "plan",
            project: "p".into(),
            key: name.into(),
        };
        let n = store.get(&place, None).await.unwrap().unwrap().n;
        store.line(vec![(place, n, line.clone())]).await.unwrap();
    };
    let fields = lines["done"].short.as_object().unwrap().keys();
    for field in fields.map(String::as_str).chain(["is_open"]) {
        let mut told = 0;
        for (name, line) in &lines {
            let mut wrong = line.clone();
            if field == "is_open" {
                wrong.is_open = !line.is_open;
            } else if line.short.is_null() {
                continue;
            } else {
                let value = &mut wrong.short[field];
                *value = match &*value {
                    Value::Bool(is) => json!(!*is),
                    Value::Number(n) => json!(n.as_u64().unwrap() + 1),
                    Value::String(text) => json!(format!("{text}, and more")),
                    _ => json!("more"),
                };
            }
            puts(name, &wrong).await;
            if let Err(said) = compared(&*store, &plan).await {
                assert!(said.starts_with(name.as_str()), "{name}, {field}: {said}");
                told += 1;
            }
            puts(name, line).await;
        }
        assert!(told > 0, "a wrong {field} is in no comparison");
        // Not all of these can be seen by `list` and `todo` in each stage.
        if !["words", "asks", "is_agents_turn", "handled", "unready"].contains(&field) {
            let all = lines
                .values()
                .filter(|line| field == "is_open" || !line.short.is_null());
            assert_eq!(
                told,
                all.count(),
                "a wrong {field} wasn't told for each plan"
            );
        }
    }
    assert_eq!(
        compared(&*store, &plan).await,
        Ok(lines),
        "all are right again"
    );
}

/// Always this one store: the smallest one forgets the lines of a start when it is opened again.
struct Same<S>(Arc<S>);
impl<S: Store> Harness for Same<S> {
    type Store = Refuses<S>;
    async fn open(&self) -> Result<Self::Store, String> {
        Ok(Refuses(self.0.clone(), Arc::new(usize::MAX.into())))
    }
    async fn spoil(&self, _: &Place) -> Result<(), String> {
        Err("it stays open".into())
    }
}

/// A store that takes so many lines more of a start. The save that goes past it is refused, all of it. At `SECOND` another
/// Blueprint saves one of the plans first, and then it takes all.
struct Refuses<S>(Arc<S>, Arc<AtomicUsize>);
const SECOND: usize = usize::MAX - 1;
impl<S: Store> Store for Refuses<S> {
    async fn add(&self, done: Done, records: Vec<Record>) -> Result<(), Refused> {
        self.0.add(done, records).await
    }
    async fn get(&self, place: &Place, at: Option<u64>) -> Result<Option<Version>, Refused> {
        self.0.get(place, at).await
    }
    async fn list(
        &self,
        kind: &'static str,
        project: &str,
    ) -> Result<Vec<(String, Version)>, Refused> {
        self.0.list(kind, project).await
    }
    async fn numbers(
        &self,
        kind: &'static str,
        project: &str,
    ) -> Result<Vec<(String, u64)>, Refused> {
        self.0.numbers(kind, project).await
    }
    async fn lines(&self, projects: &[String], which: Which) -> Result<Vec<Lined>, Refused> {
        self.0.lines(projects, which).await
    }
    async fn unlined(
        &self,
        made_by: &str,
        after: After,
        most: usize,
    ) -> Result<Vec<(Place, Version)>, Refused> {
        self.0.unlined(made_by, after, most).await
    }
    async fn line(&self, lines: Vec<(Place, u64, Line)>) -> Result<(), Refused> {
        if self.1.load(Ordering::SeqCst) == SECOND {
            self.1.store(usize::MAX, Ordering::SeqCst);
            let (place, n, mut line) = lines[1].clone();
            let old = self.0.get(&place, None).await?.expect("the plan");
            line.short["title"] = json!("saved meanwhile");
            let record = Record {
                place,
                on: n,
                value: old.value.expect("a record"),
                line: Some(line),
            };
            let done = Done {
                who: "another/".into(),
                id: "meanwhile".into(),
                mark: String::new(),
                answer: json!({}),
            };
            self.0.add(done, vec![record]).await?;
            return Err(Refused::First);
        }
        let left = self.1.load(Ordering::SeqCst).checked_sub(lines.len());
        let Some(left) = left else {
            return Err(Refused::Busy("it is away".into()));
        };
        self.1.store(left, Ordering::SeqCst);
        self.0.line(lines).await
    }
    async fn find(&self, who: &str, id: &str) -> Result<Option<Done>, Refused> {
        self.0.find(who, id).await
    }
}

/// The plans that were there before there were lines get theirs at a start, all or none. Then nothing is left to make, until the
/// code that makes them is another one.
pub async fn a_start_makes_all_lines_or_none<H: Harness>(h: &H) {
    const ALL: usize = 1200;
    let plan = Plan::sent(h).await;
    let store = open(h).await;
    let place = |key: String| Place {
        kind: "plan",
        project: "p".into(),
        key,
    };
    let kept = store.get(&place("x".into()), None).await;
    let value = kept.unwrap().unwrap().value.unwrap();
    let record = |key: String, value: Value, line| Record {
        place: place(key),
        on: 0,
        value,
        line,
    };
    let named = |key: &str| {
        let mut value = value.clone();
        value["plan"]["id"] = json!(key);
        value
    };
    let mut old: Vec<Record> = (0..ALL - 3)
        .map(|n| format!("old-{n:04}"))
        .map(|key| record(key.clone(), named(&key), None))
        .collect();
    let mut gone = named("gone");
    gone["state"] = json!("dropped");
    old.push(record("gone".into(), gone, None));
    let mut unknown = named("unknown");
    unknown["nobody knows it"] = json!(1);
    old.push(record("unknown".into(), unknown, None));
    // Other code made this line.
    let line = Line {
        is_open: false,
        short: json!({ "title": "made otherwise" }),
        made_by: "another".into(),
    };
    old.push(record("other".into(), named("other"), Some(line)));
    let done = Done {
        who: "another/".into(),
        id: "many".into(),
        mark: String::new(),
        answer: json!({}),
    };
    store.add(done, old).await.unwrap();
    // All starts are on this one: the smallest store forgets such lines when it is opened again.
    let store = Arc::new(store);
    // It takes all but the last one. A start that saves them in parts has some of them in by then.
    let takes = Arc::new(AtomicUsize::new(ALL - 1));
    let opens = async || {
        let store = Refuses(store.clone(), takes.clone());
        let start = Core::open(store, Quiet, Parts::default()).await;
        start
            .unwrap_or_else(|said| panic!("it doesn't start: {said}"))
            .0
    };
    let p = ["p".to_string()];
    let lines = async |which| store.lines(&p, which).await.unwrap().len();
    let ends = opens().await.make_lines(|_| ()).await;
    assert!(ends.is_err(), "the store refused them");
    assert_eq!(
        lines(Which::Open).await,
        1,
        "only the one that was saved with its line"
    );

    // Another Blueprint is there and saves one of them, with its line. The start makes the others.
    takes.store(SECOND, Ordering::SeqCst);
    let core = opens().await;
    let told = Mutex::new(Vec::new());
    let ends = core.make_lines(|many| told.lock().unwrap().push(many));
    ends.await.expect("the store takes them all");
    assert_eq!(*told.lock().unwrap(), [ALL, ALL - 1]);
    let again = core.make_lines(|many| panic!("{many} are made again"));
    again.await.expect("nothing is left to make");

    // The first one, all the old ones and the one that other code had made.
    let open = store.lines(&p, Which::Open).await.unwrap();
    assert_eq!(open.len(), ALL);
    let meanwhile = |one: &&Lined| one.line.short["title"] == "saved meanwhile";
    assert_eq!(open.iter().filter(meanwhile).count(), 1);
    let unknown = open.iter().find(|one| one.key == "unknown");
    assert!(
        unknown.is_some_and(|one| one.line.short.is_null()),
        "it can't be read"
    );
    let other = open.iter().find(|one| one.key == "other");
    assert_eq!(other.unwrap().line.short["title"], value["plan"]["title"]);
    let done = Which::Done {
        after: None,
        most: 9,
    };
    let done = store.lines(&p, done).await.unwrap();
    let names: Vec<&str> = done.iter().map(|one| one.key.as_str()).collect();
    assert_eq!(names, ["gone"]);
    drop(plan);
}
