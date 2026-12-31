//! The list of the plans: what a line says, the pages, and what it never does.

use crate::{
    passes::Harness,
    planning::{AGENT, ANOTHER, By, OWNER, Plan, full},
    way_in::{CLI, PAGE, Quiet, World, open, seal},
};
use blueprint_core::{
    Core, Parts, VERSION,
    ports::{After, Done, Line, Lined, Place, Record, Refused, Store, Version, Which},
};
use serde_json::{Value, json};
use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};
use tokio::sync::Notify;

const P: &str = "contract/new-one/p";

impl<S: Store> Plan<S> {
    /// The list of all projects.
    async fn list(&self, (key, window): By, args: Value) -> Value {
        let id = format!("list-{}", self.n.fetch_add(1, Ordering::SeqCst));
        let ask = json!({ "v": VERSION, "id": id, "do": "list", "args": args });
        self.world.core.ask(key, window, ask).await
    }

    /// All lines, page after page, and `waiting` is the same on each.
    async fn pages(&self, by: By, args: Value) -> Vec<String> {
        let (mut all, mut args, mut waiting) = (Vec::new(), args, None);
        loop {
            let got = self.list(by, args.clone()).await;
            assert_eq!(got["ok"], true, "{got}");
            assert_eq!(
                *waiting.get_or_insert(got["waiting"].clone()),
                got["waiting"]
            );
            assert_eq!(got.get("projects").is_some(), all.is_empty());
            let lines = got["result"].as_array().unwrap();
            let size = args["page_size"].as_u64().unwrap_or(100) as usize;
            assert!(lines.len() <= size, "{got}");
            all.extend(lines.iter().map(name));
            match got.get("next_page_token") {
                Some(token) => args["page_token"] = token.clone(),
                None => return all,
            }
            assert_eq!(lines.len(), size, "only the last page is shorter");
        }
    }

    /// A plan of another name or project, with the owner when `is_sent`.
    async fn also(&self, project: &str, plan: &str, is_sent: bool) {
        let ask = async |name: &str, args: Value| {
            let id = format!("also-{}", self.n.fetch_add(1, Ordering::SeqCst));
            let ask = json!({ "v": VERSION, "id": id, "do": name, "project": project, "plan": plan, "args": args });
            let answer = self.world.core.ask(AGENT.0, AGENT.1, ask).await;
            assert_eq!(answer["ok"], true, "{answer}");
        };
        ask("write", json!({ "rev": 0, "set": full() })).await;
        if is_sent {
            ask("send", json!({ "rev": 1 })).await;
        }
    }

    /// The line of the only plan says what `read` and `todo` say, for each connection.
    async fn agrees(&self) -> Value {
        let read = self.ok(OWNER, "read", json!({})).await;
        let screen = &read["result"];
        for by in [
            OWNER,
            AGENT,
            ("a key that answers", ""),
            ("a key that approves", ""),
        ] {
            let done = json!({ "done": screen["stage"] == "dropped" });
            let args = if done["done"] == true {
                done
            } else {
                json!({})
            };
            let got = self.list(by, args).await;
            let line = &got["result"][0];
            let steps = screen["plan"]["steps"].as_array().map_or(0, Vec::len);
            assert_eq!(line["title"], screen["plan"]["title"], "{got}");
            assert_eq!(line["stage"], screen["stage"]);
            assert_eq!(line["has"], screen["has"]);
            assert_eq!(line["steps"], steps);
            let what = self.ok(by, "todo", json!({})).await["result"][0]["what"].clone();
            let should = match by == AGENT {
                true => Value::Null,
                false => waits(&what),
            };
            assert_eq!(line["waits"], should, "for {}: {what}", by.0);
            assert_eq!(got["waiting"], u64::from(!should.is_null()));
        }
        self.list(OWNER, json!({})).await["result"][0]["waits"].clone()
    }
}

/// What a line of the list has to say, by the items of `todo`.
fn waits(what: &Value) -> Value {
    let items: Vec<&Value> = what.as_array().into_iter().flatten().collect();
    let lines: Vec<&&Value> = items
        .iter()
        .filter(|one| one.get("line").is_some())
        .collect();
    if let Some(first) = lines.first() {
        let words = first["words"].as_str().unwrap().chars();
        let start: String = words.take(200).collect();
        return json!({ "for": "answer", "count": lines.len(), "words": start });
    }
    let Some(first) = items.first() else {
        return Value::Null;
    };
    if let Some(ready) = first["set up"].as_array() {
        return json!({ "for": "setup", "count": ready.len() });
    }
    let mut waits = json!({ "for": "approve", "count": 1 });
    if let Some(handled) = first["handled"].as_array().filter(|all| !all.is_empty()) {
        waits["handled"] = json!(handled.len());
    }
    waits
}

fn name(line: &Value) -> String {
    let [project, plan] = ["project", "plan"].map(|of| line[of].as_str().unwrap());
    format!("{project}/{plan}")
}

/// The same, for the page and the agent, in one more project.
async fn also_in<S: Store>(world: &World<S>, project: &str) {
    let page = json!({ "to": "page", "can": ["read", "answer", "approve"] });
    world.own("grant", Some(project), page).await;
    let cli = json!({ "to": "cli", "can": ["read", "write"] });
    world.own("grant", Some(project), cli).await;
}

/// A line says the same as `todo` and `read`, wherever the plan stands, and for whoever may do only a part.
pub async fn a_line_says_what_todo_says<H: Harness>(h: &H) {
    let plan = Plan::new(h).await;
    for (to, can) in [("answers", "answer"), ("approves", "approve")] {
        let key = seal(&format!("a key that {to}"));
        let grant = json!({ "to": to, "can": ["read", can], "key": key });
        plan.world.own("grant", Some("p"), grant).await;
    }
    plan.ok(AGENT, "write", json!({ "rev": 0, "set": full() }))
        .await;
    assert_eq!(plan.agrees().await, Value::Null);
    plan.write(json!({ "setup/mail": { "what": "two accounts" } }))
        .await;
    plan.send(&[]).await;
    assert_eq!(plan.agrees().await["for"], "approve");
    let words = plan.words(P, "why?").await;
    assert_eq!(plan.agrees().await, Value::Null, "it is the agent's turn");
    let long = "אבג ".repeat(300);
    let how = json!([{ "n": words, "did": "not", "how": long }]);
    plan.send(how.as_array().unwrap()).await;
    plan.agrees().await;
    let what = plan.ok(OWNER, "todo", json!({})).await["result"][0]["what"].clone();
    for line in what
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|one| one.get("line"))
    {
        plan.take(line).await;
    }
    assert_eq!(plan.agrees().await["for"], "approve");
    plan.approve().await;
    assert_eq!(plan.agrees().await, json!({ "for": "setup", "count": 1 }));
    let saw = plan.see().await["marks"]["setup/mail"].clone();
    let ready = json!({ "on": "setup/mail", "ready": true, "saw": saw });
    plan.ok(OWNER, "say", ready).await;
    assert_eq!(plan.agrees().await, Value::Null);
    plan.words("plan", "open it again").await;
    plan.agrees().await;
    plan.ok(ANOTHER, "take", json!({})).await;
    plan.agrees().await;
    plan.ok(OWNER, "drop", json!({})).await;
    plan.agrees().await;
    // Without a word of the ask it isn't there any more, and with it it is.
    assert_eq!(plan.pages(OWNER, json!({})).await, [""; 0]);
    let done = json!({ "done": true });
    assert_eq!(plan.pages(OWNER, done).await, ["p/x"]);
}

/// What waits comes first, over all projects, and each plan once, however large a page is.
pub async fn what_waits_comes_first<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    for project in ["a", "z"] {
        also_in(&plan.world, project).await;
    }
    // The owner's page sees it, and may not read there. And the CLI alone may be in one.
    let search = json!({ "to": "page", "can": ["search"] });
    plan.world.own("grant", Some("closed"), search).await;
    let alone = json!({ "to": "cli", "can": ["read", "write"] });
    plan.world.own("grant", Some("closed"), alone).await;
    for (project, name, is_sent) in [
        ("a", "one", false),
        ("a", "two", true),
        ("z", "a", true),
        ("z", "b", false),
        ("p", "a", false),
        ("closed", "secret", true),
    ] {
        plan.also(project, name, is_sent).await;
    }
    let should = ["a/two", "p/x", "z/a", "a/one", "p/a", "z/b"];
    for size in [1, 2, 3, 5, 6, 7, 500] {
        let got = plan.pages(OWNER, json!({ "page_size": size })).await;
        assert_eq!(got, should, "{size} on a page");
    }
    let first = plan.list(OWNER, json!({ "page_size": 1 })).await;
    assert_eq!(first["waiting"], 3, "{first}");
    assert_eq!(first["projects"]["closed"], json!(["search"]));
    assert!(!first.to_string().contains("secret"), "{first}");
    // For the agent nothing waits here.
    let agents = plan.list(AGENT, json!({})).await;
    assert_eq!(
        (
            &agents["waiting"],
            agents["result"].as_array().unwrap().len()
        ),
        (&json!(0), 7)
    );
    // The owner's own key sees the projects, and no plan.
    let owner = plan.world.own("list", None, json!({})).await;
    assert_eq!(
        (&owner["result"], &owner["waiting"]),
        (&json!([]), &json!(0))
    );
    assert_eq!(owner["projects"]["closed"], json!(["grant"]));

    // Between two pages: one begins to wait, and one waits no more. None that stayed is left out.
    let size = json!({ "page_size": 4 });
    let one = plan.list(OWNER, size).await;
    plan.also("p", "b", true).await;
    plan.approve().await;
    let rest = json!({ "page_size": 4, "page_token": one["next_page_token"] });
    let two = plan.list(OWNER, rest).await;
    let names = |page: &Value| {
        page["result"]
            .as_array()
            .unwrap()
            .iter()
            .map(name)
            .collect::<Vec<_>>()
    };
    assert_eq!(names(&one), ["a/two", "p/x", "z/a", "a/one"]);
    assert_eq!(names(&two), ["p/a", "p/x", "z/b"]);
    assert_eq!((&one["waiting"], &two["waiting"]), (&json!(3), &json!(3)));
}

/// Those that are dropped come in pages of their own, and a token only fits its ask. The list of one project has all of its
/// plans, and takes none of it.
pub async fn done_ones_and_tokens<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    also_in(&plan.world, "q").await;
    for (project, name) in [("p", "a"), ("p", "b"), ("p", "c"), ("q", "a"), ("q", "b")] {
        plan.also(project, name, true).await;
        let drop = json!({ "v": VERSION, "id": format!("{project}{name}"), "do": "drop", "project": project, "plan": name });
        assert_eq!(plan.world.core.ask(PAGE, "", drop).await["ok"], true);
    }
    for size in [1, 2, 4, 5, 6] {
        let done = json!({ "done": true, "page_size": size });
        let got = plan.pages(OWNER, done).await;
        assert_eq!(got, ["p/a", "p/b", "p/c", "q/a", "q/b"], "{size} on a page");
    }
    assert_eq!(plan.pages(OWNER, json!({})).await, ["p/x"]);
    let done = json!({ "done": true, "page_size": 1 });
    let page = plan.list(OWNER, done).await;
    assert_eq!(page["waiting"], 1, "also what isn't on it");
    let token = page["next_page_token"].as_str().unwrap();
    let half = &token[..token.len() - 2];
    for args in [
        json!({ "page_token": token }),
        json!({ "done": true, "page_token": half }),
        json!({ "done": true, "page_token": "x" }),
        json!({ "done": true, "page_token": "é5" }),
        json!({ "done": true, "page_token": "{}" }),
    ] {
        let why = plan.list(OWNER, args.clone()).await["why"].clone();
        assert_eq!(why["code"], "page_token_unknown", "{args}: {why}");
        assert_eq!(why["field"], "args/page_token");
    }
    for args in [
        json!({ "page_size": 0 }),
        json!({ "page_size": 501 }),
        json!({ "page_size": 1.5 }),
        json!({ "page_size": "5" }),
        json!({ "page_token": "" }),
        json!({ "page_token": 5 }),
        json!({ "done": false }),
        json!({ "more": 1 }),
    ] {
        let got = plan.list(OWNER, args.clone()).await;
        assert_eq!(got["ok"], false, "{args}: {got}");
    }
    let one = json!({ "v": VERSION, "id": "one", "do": "list", "project": "q" });
    let got = plan.world.core.ask(OWNER.0, "", one).await;
    let stages = got["result"].as_array().unwrap().iter();
    let stages: Vec<&Value> = stages.map(|one| &one["stage"]).collect();
    assert_eq!(stages, ["dropped", "dropped"]);
    for (n, args) in [
        json!({ "done": true }),
        json!({ "page_size": 1 }),
        json!({ "page_token": token }),
    ]
    .iter()
    .enumerate()
    {
        let ask = json!({ "v": VERSION, "id": format!("not {n}"), "do": "list", "project": "q", "args": args });
        let why = plan.world.core.ask(OWNER.0, "", ask).await["why"].clone();
        assert_eq!(why["code"], "field_unknown", "{args}: {why}");
    }
}

/// Counts what is read whole, and can hold up or change what happens while the lines are read.
struct Watched<S>(Arc<S>, Arc<Watch>);
#[derive(Default)]
struct Watch {
    whole: AtomicU64,
    lines: AtomicU64,
    /// So often the lines, or the plans of a project, are held up: `begins` says that they are asked for, and `ends` lets them go.
    holds: AtomicU64,
    begins: Notify,
    ends: Notify,
    /// Whether the store refuses the lines that a start makes.
    refuses: AtomicBool,
}
impl Watch {
    async fn hold(&self) {
        if self.holds.load(Ordering::SeqCst) > 0 {
            self.holds.fetch_sub(1, Ordering::SeqCst);
            self.begins.notify_one();
            self.ends.notified().await;
        }
    }
}
impl<S: Store> Store for Watched<S> {
    async fn add(&self, done: Done, records: Vec<Record>) -> Result<(), Refused> {
        self.0.add(done, records).await
    }
    async fn get(&self, place: &Place, at: Option<u64>) -> Result<Option<Version>, Refused> {
        if place.kind == "plan" {
            self.1.whole.fetch_add(1, Ordering::SeqCst);
        }
        self.0.get(place, at).await
    }
    async fn list(
        &self,
        kind: &'static str,
        project: &str,
    ) -> Result<Vec<(String, Version)>, Refused> {
        self.1.whole.fetch_add(1, Ordering::SeqCst);
        self.1.hold().await;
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
        self.1.lines.fetch_add(1, Ordering::SeqCst);
        let got = self.0.lines(projects, which).await;
        self.1.hold().await;
        got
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
        match self.1.refuses.load(Ordering::SeqCst) {
            true => Err(Refused::Busy("it is away".into())),
            false => self.0.line(lines).await,
        }
    }
    async fn find(&self, who: &str, id: &str) -> Result<Option<Done>, Refused> {
        self.0.find(who, id).await
    }
}

struct Watching<'a, H>(&'a H, Arc<Watch>);
impl<H: Harness> Harness for Watching<'_, H> {
    type Store = Watched<H::Store>;
    async fn open(&self) -> Result<Self::Store, String> {
        Ok(Watched(Arc::new(self.0.open().await?), self.1.clone()))
    }
    async fn spoil(&self, place: &Place) -> Result<(), String> {
        self.0.spoil(place).await
    }
}

/// No plan is read whole. A right that is taken while it reads counts, and what never answers is refused in time.
pub async fn it_reads_no_whole_plan_and_ends<H: Harness>(h: &H) {
    let watch = Arc::new(Watch::default());
    let plan = Plan::sent(&Watching(h, watch.clone())).await;
    also_in(&plan.world, "q").await;
    plan.also("q", "secret", true).await;
    let before = watch.whole.load(Ordering::SeqCst);
    for args in [
        json!({}),
        json!({ "done": true }),
        json!({ "page_size": 1 }),
    ] {
        assert_eq!(plan.list(OWNER, args).await["ok"], true);
    }
    assert_eq!(watch.whole.load(Ordering::SeqCst), before);

    // `read` in q goes while the lines of both are on their way.
    watch.holds.store(1, Ordering::SeqCst);
    let taken = async {
        watch.begins.notified().await;
        plan.world
            .own("revoke", Some("q"), json!({ "from": "page" }))
            .await;
        watch.ends.notify_one();
    };
    let (got, ()) = tokio::join!(plan.list(OWNER, json!({})), taken);
    assert_eq!(
        (got["ok"].as_bool(), &got["waiting"]),
        (Some(true), &json!(1)),
        "{got}"
    );
    assert!(
        !got.to_string().contains("secret") && got["projects"].get("q").is_none(),
        "{got}"
    );
    for project in [None, Some("p")] {
        watch.holds.store(1, Ordering::SeqCst);
        let mut ask = json!({ "v": VERSION, "id": format!("held {project:?}"), "do": "list" });
        if let Some(project) = project {
            ask["project"] = json!(project);
        }
        let began = Instant::now();
        let got = plan.world.core.ask(CLI, "w1", ask).await;
        let took = began.elapsed();
        assert_eq!(got["why"]["code"], "store_busy", "{got}");
        assert!(
            took >= Duration::from_secs(9) && took < Duration::from_secs(12),
            "{project:?}: {took:?}"
        );
    }
    let next = plan.list((CLI, "w1"), json!({})).await;
    assert_eq!(next["ok"], true, "the next one isn't held up: {next}");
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
    let watch = Arc::new(Watch::default());
    let opens = async || {
        let store = Watched(store.clone(), watch.clone());
        let start = Core::open(store, Quiet, Parts::default()).await;
        start
            .unwrap_or_else(|said| panic!("it doesn't start: {said}"))
            .0
    };
    let p = ["p".to_string()];
    let lines = async |which| store.lines(&p, which).await.unwrap().len();
    watch.refuses.store(true, Ordering::SeqCst);
    let ends = opens().await.make_lines(|_| ()).await;
    assert!(ends.is_err(), "the store refused them");
    assert_eq!(lines(Which::Open).await, 1, "only the one that was saved with its line");
    watch.refuses.store(false, Ordering::SeqCst);

    let core = opens().await;
    let told = AtomicU64::new(0);
    let ends = core.make_lines(|many| told.store(many as u64, Ordering::SeqCst));
    ends.await.expect("the store takes them all");
    assert_eq!(told.load(Ordering::SeqCst), ALL as u64);
    let again = core.make_lines(|many| panic!("{many} are made again"));
    again.await.expect("nothing is left to make");

    let whole = watch.whole.load(Ordering::SeqCst);
    let ask = async |args: Value| {
        let id = args.to_string();
        let ask = json!({ "v": VERSION, "id": id, "do": "list", "args": args });
        let got = core.ask(OWNER.0, OWNER.1, ask).await;
        assert_eq!(got["ok"], true, "{got}");
        got
    };
    // The first one, all the old ones and the one that other code had made.
    let got = ask(json!({ "page_size": 500 })).await;
    assert_eq!(got["waiting"], json!(ALL - 1));
    let got = ask(json!({ "done": true })).await;
    let names: Vec<&Value> = got["result"].as_array().unwrap().iter().map(|one| &one["plan"]).collect();
    assert_eq!(names, ["gone"]);
    let open = store.lines(&p, Which::Open).await.unwrap();
    let unknown = open.iter().find(|one| one.key == "unknown");
    assert!(unknown.is_some_and(|one| one.line.short.is_null()), "it can't be read");
    let now = watch.whole.load(Ordering::SeqCst);
    assert_eq!(now, whole, "the list read a whole plan");
    drop(plan);
}
