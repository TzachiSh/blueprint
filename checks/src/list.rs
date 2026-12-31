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
use std::sync::{
    Arc,
    atomic::{AtomicBool, AtomicU64, Ordering},
};

const P: &str = "contract/new-one/p";

/// The saved line of the only plan says what `list` and `todo` work out from the whole plan. It gives the line.
async fn agrees<H: Harness>(h: &H, plan: &Plan<H::Store>) -> Value {
    let list = plan.ok(OWNER, "list", json!({})).await["result"][0].clone();
    let what = plan.ok(OWNER, "todo", json!({})).await["result"][0]["what"].clone();
    let items: Vec<&Value> = what.as_array().into_iter().flatten().collect();
    let store = open(h).await;
    let p = ["p".to_string()];
    let is_dropped = list["stage"] == "dropped";
    let mut lines = store.lines(&p, Which::Open).await.unwrap();
    assert_eq!(lines.len(), usize::from(!is_dropped), "{list}");
    let done = Which::Done { after: None, most: 9 };
    lines.extend(store.lines(&p, done).await.unwrap());
    let [one] = &lines[..] else {
        panic!("one plan has the lines {lines:?}");
    };
    let line = &one.line.short;
    for field in ["title", "stage", "has", "steps", "accepted", "bugs"] {
        assert_eq!(line[field], list[field], "{field}: {line}");
    }
    if is_dropped {
        return line.clone();
    }
    let mut asks = items.iter().filter(|one| one.get("line").is_some());
    let words = asks.clone().next().map(|first| {
        let words = first["words"].as_str().unwrap().chars();
        words.take(200).collect::<String>()
    });
    assert_eq!(line["words"], json!(words), "{what}");
    assert_eq!(line["asks"], asks.by_ref().count(), "{what}");
    for item in items {
        if let Some(handled) = item["handled"].as_array() {
            assert_eq!(line["handled"], handled.len(), "{what}");
        }
        if let Some(unready) = item["set up"].as_array() {
            assert_eq!(line["unready"], unready.len(), "{what}");
        }
    }
    line.clone()
}

/// Wherever the plan stands.
pub async fn a_line_says_what_list_and_todo_say<H: Harness>(h: &H) {
    let plan = Plan::new(h).await;
    plan.ok(AGENT, "write", json!({ "rev": 0, "set": full() }))
        .await;
    agrees(h, &plan).await;
    plan.write(json!({ "setup/mail": { "what": "two accounts" } }))
        .await;
    plan.send(&[]).await;
    agrees(h, &plan).await;
    let words = plan.words(P, "why?").await;
    let line = agrees(h, &plan).await;
    assert_eq!(line["is_agents_turn"], true, "{line}");
    let long = "אבג ".repeat(300);
    let how = json!([{ "n": words, "did": "not", "how": long }]);
    plan.send(how.as_array().unwrap()).await;
    let line = agrees(h, &plan).await;
    assert_ne!(line["asks"], 0, "{line}");
    let what = plan.ok(OWNER, "todo", json!({})).await["result"][0]["what"].clone();
    for line in what
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|one| one.get("line"))
    {
        plan.take(line).await;
    }
    agrees(h, &plan).await;
    plan.approve().await;
    assert_eq!(agrees(h, &plan).await["unready"], 1);
    let saw = plan.see().await["marks"]["setup/mail"].clone();
    let ready = json!({ "on": "setup/mail", "ready": true, "saw": saw });
    plan.ok(OWNER, "say", ready).await;
    assert_eq!(agrees(h, &plan).await["unready"], 0);
    plan.words("plan", "open it again").await;
    agrees(h, &plan).await;
    plan.ok(ANOTHER, "take", json!({})).await;
    agrees(h, &plan).await;
    plan.ok(OWNER, "drop", json!({})).await;
    agrees(h, &plan).await;
}

/// A store that refuses the lines of a start, as long as it is told to.
struct Refuses<S>(Arc<S>, Arc<AtomicBool>);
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
    ) -> Result<Vec<(Place, Option<Value>)>, Refused> {
        self.0.unlined(made_by, after, most).await
    }
    async fn line(&self, lines: Vec<(Place, Line)>) -> Result<(), Refused> {
        match self.1.load(Ordering::SeqCst) {
            true => Err(Refused::Busy("it is away".into())),
            false => self.0.line(lines).await,
        }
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
    let refuses = Arc::new(AtomicBool::new(true));
    let opens = async || {
        let store = Refuses(store.clone(), refuses.clone());
        let start = Core::open(store, Quiet, Parts::default()).await;
        start
            .unwrap_or_else(|said| panic!("it doesn't start: {said}"))
            .0
    };
    let p = ["p".to_string()];
    let lines = async |which| store.lines(&p, which).await.unwrap().len();
    let ends = opens().await.make_lines(|_| ()).await;
    assert!(ends.is_err(), "the store refused them");
    assert_eq!(lines(Which::Open).await, 1, "only the one that was saved with its line");
    refuses.store(false, Ordering::SeqCst);

    let core = opens().await;
    let told = AtomicU64::new(0);
    let ends = core.make_lines(|many| told.store(many as u64, Ordering::SeqCst));
    ends.await.expect("the store takes them all");
    assert_eq!(told.load(Ordering::SeqCst), ALL as u64);
    let again = core.make_lines(|many| panic!("{many} are made again"));
    again.await.expect("nothing is left to make");

    // The first one, all the old ones and the one that other code had made.
    let open = store.lines(&p, Which::Open).await.unwrap();
    assert_eq!(open.len(), ALL);
    let unknown = open.iter().find(|one| one.key == "unknown");
    assert!(unknown.is_some_and(|one| one.line.short.is_null()), "it can't be read");
    let other = open.iter().find(|one| one.key == "other");
    assert_eq!(other.unwrap().line.short["title"], value["plan"]["title"]);
    let done = Which::Done { after: None, most: 9 };
    let done = store.lines(&p, done).await.unwrap();
    let names: Vec<&str> = done.iter().map(|one| one.key.as_str()).collect();
    assert_eq!(names, ["gone"]);
    drop(plan);
}
