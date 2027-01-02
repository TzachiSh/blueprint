//! The stories of the way in: who may do what, the limits and the versions.
//! They speak only by asks, as contract/trial/story.py does, with `grant` in place of `write`.
//! Each one begins on a store with nothing in it, so each gets a harness of its own.

use crate::{answering::decided, passes::Harness, planning::Plan};
use blueprint_core::{
    Core, Parts, VERSION,
    ports::{After, Done, Events, Line, Lined, Place, Record, Refused, Store, Version, Which},
};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicI64, AtomicU64, Ordering},
};
use std::time::Duration;
use tokio::{
    sync::Notify,
    time::{Instant, timeout},
};

pub(crate) const PAGE: &str = "key of page";
pub(crate) const CLI: &str = "key of cli";

/// Nobody listens.
pub(crate) struct Quiet;
impl Events for Quiet {
    async fn tell(&self, _: &str, _: Option<&str>) {}
}

/// What a client sends in place of a key.
pub(crate) fn seal(key: &str) -> String {
    let hex: String = Sha256::digest(key.as_bytes())
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    format!("sha256:{hex}")
}

/// One Blueprint with its owner, as it is after the first start.
pub(crate) struct World<S: Store> {
    pub core: Core<S, Quiet>,
    pub owner: String,
    n: AtomicU64,
}

/// A refusal has these four texts, and beside them nothing but its facts, by their names.
pub(crate) fn has_its_parts(why: &Value) -> bool {
    let Some(why) = why.as_object() else {
        return false;
    };
    why.iter().all(|(name, part)| match name.as_str() {
        "code" | "field" | "says" | "instead" => part.is_string(),
        "details" => part.as_object().is_some_and(|facts| !facts.is_empty()),
        _ => false,
    }) && ["code", "field", "says", "instead"].map(|part| why.contains_key(part)) == [true; 4]
}

/// The store on the harness's data.
pub(crate) async fn open<H: Harness>(h: &H) -> H::Store {
    let store = h.open().await;
    store.unwrap_or_else(|said| panic!("the store doesn't open: {said}"))
}

/// A start on the harness's data. The key is there only at the first one.
async fn start<H: Harness>(h: &H) -> (Core<H::Store, Quiet>, Option<String>) {
    let start = Core::open(open(h).await, Quiet, Parts::default()).await;
    let start = start.unwrap_or_else(|said| panic!("it doesn't start: {said}"));
    let lines = start.0.make_lines(|_| ()).await;
    lines.unwrap_or_else(|said| panic!("it doesn't make the lines: {said}"));
    start
}

impl<S: Store> World<S> {
    async fn new<H: Harness<Store = S>>(h: &H) -> Self {
        let (core, key) = start(h).await;
        Self {
            core,
            owner: key.expect("the first start gives the owner's key"),
            n: AtomicU64::new(0),
        }
    }

    /// The first two connections, in project `p`.
    pub async fn with_both<H: Harness<Store = S>>(h: &H) -> Self {
        let world = Self::new(h).await;
        let page = json!({ "to": "page", "can": ["read", "search", "answer", "approve"], "key": seal(PAGE) });
        let cli = json!({ "to": "cli", "can": ["read", "search", "write"], "key": seal(CLI) });
        world.own("grant", Some("p"), page).await;
        world.own("grant", Some("p"), cli).await;
        world
    }

    /// Another start on the same data, after something was done to it.
    pub async fn again<H: Harness<Store = S>>(
        self,
        h: &H,
        between: impl Future<Output = ()>,
    ) -> Self {
        let Self { core, owner, n } = self;
        drop(core);
        between.await;
        let (core, _) = start(h).await;
        Self { core, owner, n }
    }

    /// One ask with a new id.
    async fn ask(&self, key: &str, name: &str, project: Option<&str>, args: Value) -> Value {
        let id = self.n.fetch_add(1, Ordering::SeqCst).to_string();
        let mut ask = json!({ "v": VERSION, "id": id, "do": name, "args": args });
        if let Some(project) = project {
            ask["project"] = json!(project);
        }
        self.core.ask(key, "w1", ask).await
    }

    /// The owner asks, and it is done.
    pub async fn own(&self, name: &str, project: Option<&str>, args: Value) -> Value {
        let answer = self.ask(&self.owner, name, project, args).await;
        assert_eq!(answer["ok"], true, "{name}: {answer}");
        answer
    }

    /// The field of the refusal that this ask gets.
    async fn refused(&self, key: &str, name: &str, project: Option<&str>, args: Value) -> String {
        let answer = self.ask(key, name, project, args).await;
        assert_eq!(answer["ok"], false, "{name} should be refused: {answer}");
        assert!(has_its_parts(&answer["why"]), "{answer}");
        answer["why"]["field"].as_str().unwrap().to_string()
    }

    /// What Blueprint makes of this key in a project, seen from outside: it asks for something that only the owner may.
    /// `connection`: nobody has the key. `project`: it has nothing there. `do`: it is known there.
    async fn seen(&self, key: &str, project: &str) -> String {
        let args = json!({ "to": "x", "can": ["read"] });
        self.refused(key, "grant", Some(project), args).await
    }

    /// The table as the owner sees it: name -> project -> capabilities.
    async fn table(&self) -> Value {
        let all = self.own("connections", None, json!({})).await;
        let all = all["result"].as_array().unwrap().iter();
        all.map(|one| {
            (
                one["name"].as_str().unwrap().to_string(),
                one["can"].clone(),
            )
        })
        .collect::<serde_json::Map<_, _>>()
        .into()
    }
}

pub async fn another_version<H: Harness>(h: &H) {
    let world = World::new(h).await;
    let ask = json!({ "v": "0.1", "id": "1", "do": "connections" });
    let answer = world.core.ask(&world.owner, "", ask).await;
    assert_eq!(answer["id"], "1");
    assert_eq!(answer["why"]["field"], "v", "{answer}");
    let says = answer["why"]["says"].as_str().unwrap();
    assert!(says.contains(VERSION) && says.contains("0.1"), "{says}");
    // No version at all is another one too.
    let answer = world
        .core
        .ask(&world.owner, "", json!({ "id": "2", "do": "connections" }))
        .await;
    assert_eq!(answer["why"]["field"], "v", "{answer}");
}

pub async fn depth_and_numbers<H: Harness>(h: &H) {
    let world = World::new(h).await;
    let mut deep = json!({});
    for _ in 0..40 {
        deep = json!({ "a": deep });
    }
    for value in [
        deep,
        json!(2u64.pow(60)),
        json!(-(2i64.pow(60))),
        json!(1e300),
        json!(2u64.pow(53) + 1),
        json!(-(2i64.pow(53) + 1)),
        json!(u64::MAX),
    ] {
        let args = json!({ "to": "cli", "can": ["read"], "key": seal(CLI), "new": value });
        assert_eq!(
            world.refused(&world.owner, "grant", Some("p"), args).await,
            "ask"
        );
    }
    // 2^53 itself comes back exactly, and so does a number that isn't whole. Then only the field is wrong.
    for value in [json!(2u64.pow(53)), json!(-(2i64.pow(53))), json!(0.5)] {
        let args = json!({ "to": "cli", "can": ["read"], "key": seal(CLI), "new": value });
        assert_eq!(
            world.refused(&world.owner, "grant", Some("p"), args).await,
            "args/new"
        );
    }
    // The ask and its args are two levels. With 30 more it is 32 deep and passes, and with 31 more it doesn't.
    let nested = |levels: usize| (1..levels).fold(json!({}), |inside, _| json!({ "a": inside }));
    for (levels, field) in [(30, "args/new"), (31, "ask")] {
        let args = json!({ "to": "cli", "can": ["read"], "key": seal(CLI), "new": nested(levels) });
        assert_eq!(
            world.refused(&world.owner, "grant", Some("p"), args).await,
            field,
            "{levels} levels"
        );
    }
    assert_eq!(world.table().await, json!({}));
}

pub async fn the_other_limits<H: Harness>(h: &H) {
    let world = World::new(h).await;
    let long = |n: usize| "x".repeat(n);
    let grant = |project: &str, id: &str, words: &str| {
        json!({ "v": VERSION, "id": id, "do": "grant", "project": project,
            "args": { "to": "cli", "can": ["read"], "key": seal(CLI), "words": words } })
    };
    let field = |answer: Value| answer["why"]["field"].as_str().map(str::to_string);
    let owner = world.owner.as_str();
    // More than 1 MB.
    let answer = world
        .core
        .ask(owner, "", grant("p", "1", &long(1_000_001)))
        .await;
    assert_eq!(field(answer), Some("ask".into()));
    // A project name over 100 characters, and an id over 200. The answer to such an id has one of its own.
    let answer = world.core.ask(owner, "", grant(&long(101), "2", "")).await;
    assert_eq!(field(answer), Some("project".into()));
    let mut ids = HashSet::new();
    for sent in [long(201), long(201), String::new(), String::new()] {
        let answer = world.core.ask(owner, "", grant("p", &sent, "")).await;
        let id = answer["id"].as_str().expect("an id").to_string();
        assert!(!id.is_empty() && id.chars().count() <= 200, "{id}");
        assert!(!long(201).contains(&id), "a part of what was sent: {id}");
        assert_eq!(field(answer), Some("id".into()));
        assert!(ids.insert(id), "two answers have the same id");
    }
    // A window name over 200.
    let ask = json!({ "v": VERSION, "id": "3", "do": "connections" });
    let answer = world.core.ask(owner, &long(201), ask.clone()).await;
    assert_eq!(field(answer), Some("connection".into()));
    assert_eq!(world.core.ask(owner, &long(200), ask).await["ok"], true);
    // An ask of a wrong shape never crashes anything, and each refusal has its three parts.
    let q = json!({ "v": VERSION, "id": "q", "project": "p" });
    let with = |more: Value| {
        let mut ask = q.clone();
        ask.as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        ask
    };
    let bad = [
        Value::Null,
        json!([]),
        json!("x"),
        json!({}),
        json!({ "id": 1 }),
        with(json!({ "do": "fly" })),
        with(json!({ "do": 7 })),
        with(json!({ "do": "grant" })),
        with(json!({ "do": "grant", "args": [] })),
        with(json!({ "do": "grant", "args": { "to": "A b", "can": ["read"] } })),
        with(json!({ "do": "grant", "args": { "to": "cli", "can": "read" } })),
        with(json!({ "do": "grant", "id": "" , "args": {} })),
        with(json!({ "do": "revoke", "args": { "from": "cli", "can": [] } })),
        with(json!({ "do": "connections", "more": 1 })),
        with(json!({ "do": "connections", "args": { "zz": 1 } })),
    ];
    for ask in bad {
        for key in [owner, "nobody"] {
            let answer = world.core.ask(key, "w1", ask.clone()).await;
            assert_eq!(answer["ok"], false);
            assert!(has_its_parts(&answer["why"]), "{ask}: {answer}");
        }
    }
    assert_eq!(world.table().await, json!({}));
}

pub async fn a_refusal_names_the_field_and_not_what_was_written<H: Harness>(h: &H) {
    let world = World::with_both(h).await;
    let owner = world.owner.as_str();
    for (args, field) in [
        (json!({ "can": ["read"] }), "args/to"),
        (
            json!({ "to": "hunter2 hunter2", "can": ["read"] }),
            "args/to",
        ),
        (
            json!({ "to": "new", "can": ["read", "hunter2"] }),
            "args/can/1",
        ),
        (
            json!({ "to": "new", "can": ["read"], "key": "hunter2" }),
            "args/key",
        ),
        (
            json!({ "to": "new", "can": ["read"], "note": "hunter2" }),
            "args/note",
        ),
    ] {
        let answer = world.ask(owner, "grant", Some("p"), args).await;
        assert_eq!(answer["why"]["field"], field, "{answer}");
        assert!(!answer.to_string().contains("hunter2"), "{answer}");
        // The name of a field stands in `field` only, so that the trace can leave it out.
        let name = field.rsplit('/').next().unwrap_or_default();
        let says = answer["why"]["says"].as_str().unwrap_or_default();
        assert!(
            name.parse::<u8>().is_ok() || !says.contains(name),
            "{answer}"
        );
    }
    // A key that somebody wrote is no value, and still isn't repeated when it is written wrong or too long for a key.
    let report = |args: Value| {
        let ask = json!({ "v": VERSION, "id": "k", "do": "report", "project": "p", "plan": "x", "args": args });
        async { world.core.ask(CLI, "w1", ask).await }
    };
    let thing =
        json!({ "name": "n", "label": "feature", "about": "a", "state": "there", "uses": [] });
    let answer = report(json!({ "found": { "Hunter2 Secret": thing } })).await;
    assert_eq!(answer["why"]["field"], "args/found", "{answer}");
    assert!(
        !answer.to_string().to_lowercase().contains("hunter2"),
        "{answer}"
    );
    let long = "hunter2".repeat(700);
    let answer = report(json!({ "rev": 1, "tried": { long: { "state": "kept" } } })).await;
    assert_eq!(answer["why"]["field"], "args/tried/text", "{answer}");
    assert!(!answer.to_string().contains("hunter2"), "{answer}");
    // `say` and `report` have several forms. The fields that are there pick one, and the refusal is about that one.
    // `report` is turned on by a later task: a well formed one is refused with `do` until then. There is no plan `x`.
    let say = |args: Value| {
        let ask = json!({ "v": VERSION, "id": "s", "do": "say", "project": "p", "plan": "x", "args": args });
        async { world.core.ask(PAGE, "", ask).await["why"]["field"].clone() }
    };
    assert_eq!(
        say(json!({ "on": "decisions/d", "seen": true })).await,
        "args/saw"
    );
    assert_eq!(
        say(json!({ "on": "decisions/d", "choose": "", "saw": "m" })).await,
        "args/choose"
    );
    assert_eq!(
        say(json!({ "on": "setup/k", "ready": "yes", "saw": "m" })).await,
        "args/ready"
    );
    assert_eq!(
        say(json!({ "on": "line/x", "taken": true })).await,
        "args/on"
    );
    assert_eq!(
        say(json!({ "on": "plan", "stop": true, "words": "w" })).await,
        "args/stop"
    );
    assert_eq!(say(json!({ "on": "plan", "words": "w" })).await, "plan");
    let report = |args: Value| {
        let ask = json!({ "v": VERSION, "id": "r", "do": "report", "project": "p", "plan": "x", "args": args });
        async { world.core.ask(CLI, "w1", ask).await["why"]["field"].clone() }
    };
    assert_eq!(
        report(json!({ "rev": 1, "step": "s1", "state": "built" })).await,
        "args/text"
    );
    assert_eq!(
        report(json!({ "bug": { "seen": "s", "harm": "h" } })).await,
        "args/bug/issue"
    );
    assert_eq!(
        report(json!({ "bug": { "seen": "s", "cause": "c" } })).await,
        "args/bug/fix"
    );
    assert_eq!(
        report(json!({ "rev": 1, "tried": { "l": { "state": "kept" } } })).await,
        "args/tried/l/text"
    );
    // Whoever has `write` also names its window.
    let ask =
        json!({ "v": VERSION, "id": "r", "do": "report", "project": "p", "plan": "x", "args": {} });
    assert_eq!(
        world.core.ask(CLI, "", ask).await["why"]["field"],
        "connection"
    );
}

/// What the trace says, for as long as the guard is there.
#[derive(Clone, Default)]
pub(crate) struct Lines(Arc<Mutex<Vec<u8>>>);

impl std::io::Write for Lines {
    fn write(&mut self, text: &[u8]) -> std::io::Result<usize> {
        self.0.lock().unwrap().extend_from_slice(text);
        Ok(text.len())
    }
    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

impl Lines {
    pub fn caught() -> (Self, tracing::subscriber::DefaultGuard) {
        let lines = Self::default();
        let to = lines.clone();
        let trace = tracing_subscriber::fmt()
            .with_writer(move || to.clone())
            .finish();
        (lines, tracing::subscriber::set_default(trace))
    }

    pub fn text(&self) -> String {
        String::from_utf8(self.0.lock().unwrap().clone()).unwrap()
    }
}

/// On a runtime of one thread, and before anything else asked in this program:
/// the trace is caught on the thread that asks, and `tracing` remembers for each line whether anybody listens.
pub async fn no_text_in_the_trace<H: Harness>(h: &H) {
    let (lines, _on) = Lines::caught();
    let world = World::with_both(h).await;
    let owner = world.owner.as_str();
    let key = seal("Secret key");
    world
        .own(
            "grant",
            Some("p"),
            json!({ "to": "secret-agent", "can": ["read"], "key": key }),
        )
        .await;
    world
        .refused(
            owner,
            "grant",
            Some("Secret project"),
            json!({ "to": "Secret words", "can": ["read"] }),
        )
        .await;
    world
        .refused(
            owner,
            "grant",
            Some("p"),
            json!({ "to": "new", "can": ["read"], "Secret words/x": 1 }),
        )
        .await;
    world
        .refused(
            owner,
            "grant",
            Some("p"),
            json!({ "to": "new", "can": ["Secret"], "key": "Secret" }),
        )
        .await;
    world
        .refused("Secret key of nobody", "connections", None, json!({}))
        .await;
    world
        .refused(
            PAGE,
            "say",
            Some("p"),
            json!({ "on": "plan", "words": "Secret words" }),
        )
        .await;

    let text = lines.text().to_lowercase();
    assert!(
        text.contains("saved") && text.contains("grant") && text.contains("owner"),
        "{text}"
    );
    assert!(!text.contains("secret"), "{text}");
    for key in [owner, PAGE, CLI] {
        assert!(
            !text.contains(&key.to_lowercase()) && !text.contains(&seal(key)),
            "{text}"
        );
    }
}

/// No key, a wrong one, and one that Blueprint made and nobody let in yet are three errors. The last one is said only to
/// whoever has that key.
pub async fn each_fault_of_a_key_has_its_code<H: Harness>(h: &H) {
    let mut world = World::new(h).await;
    let list = json!({ "v": VERSION, "id": "k", "do": "list" });
    let owner = world.owner.clone();
    for (key, code) in [
        ("", "key_missing"),
        ("nobody", "key_unknown"),
        (PAGE, "key_unknown"),
    ] {
        let answer = world.core.ask(key, "", list.clone()).await;
        assert_eq!(answer["why"]["code"], code, "{answer}");
    }
    world.core.knows(PAGE, CLI, &owner);
    for (key, code) in [
        ("", "key_missing"),
        ("nobody", "key_unknown"),
        (PAGE, "nobody_in"),
        (CLI, "nobody_in"),
    ] {
        let answer = world.core.ask(key, "", list.clone()).await;
        assert_eq!(answer["why"]["code"], code, "{answer}");
        assert!(has_its_parts(&answer["why"]), "{answer}");
    }
    // The owner reads their own words at the page, and a program its own.
    let page = world.core.ask(PAGE, "", list.clone()).await;
    let cli = world.core.ask(CLI, "", list).await;
    assert_ne!(page["why"]["says"], cli["why"]["says"], "{page}, {cli}");
}

/// Four start at once on one store that has nothing in it, and one of them gets the key.
pub async fn two_first_starts<H: Harness>(h: &H)
where
    H::Store: Clone,
{
    let store = open(h).await;
    let starts: Vec<_> = (0..4)
        .map(|_| {
            let store = store.clone();
            tokio::spawn(async move {
                let start = Core::open(store, Quiet, Parts::default()).await;
                start.map(|(_, key)| key)
            })
        })
        .collect();
    let mut keys = Vec::new();
    for start in starts {
        keys.push(start.await.expect("a start ends").expect("it starts"));
    }
    assert_eq!(keys.iter().flatten().count(), 1, "{keys:?}");
}

pub async fn table_that_cant_be_read<H: Harness>(h: &H) {
    drop(World::with_both(h).await);
    // After a stop and a start everything is as it was, and no second key is made.
    let (core, key) = start(h).await;
    assert!(key.is_none());
    drop(core);
    let table = Place {
        kind: "access",
        project: String::new(),
        key: String::new(),
    };
    h.spoil(&table).await.expect("the table is in the store");
    let start = Core::open(open(h).await, Quiet, Parts::default()).await;
    let said = start.err().expect("it refuses to start");
    assert!(said.contains("can't be read"), "{said}");
}

/// Gives both keys of the owner and those of the page and the CLI, so that whoever has the store can look that none is in it.
pub async fn grants<H: Harness>(h: &H) -> Vec<String> {
    let world = World::with_both(h).await;
    let owner = world.owner.clone();
    let owner = owner.as_str();
    let hash = |key: &str| json!(seal(key));

    // Only the owner's own key grants, and it opens nothing else.
    for key in [PAGE, CLI] {
        assert_eq!(
            world
                .refused(
                    key,
                    "grant",
                    Some("p"),
                    json!({ "to": "cli", "can": ["read"] })
                )
                .await,
            "do"
        );
        assert_eq!(
            world
                .refused(key, "revoke", Some("p"), json!({ "from": "page" }))
                .await,
            "do"
        );
        world.refused(key, "connections", None, json!({})).await;
    }
    assert_eq!(
        world
            .refused("nobody", "connections", None, json!({}))
            .await,
        "connection"
    );
    assert_eq!(
        world.refused("", "connections", None, json!({})).await,
        "connection"
    );
    let ask = |name: &str, args: Value| json!({ "v": VERSION, "id": name, "do": name, "project": "p", "plan": "x", "args": args });
    for ask in [
        ask("say", json!({ "on": "plan", "words": "w" })),
        ask("approve", json!({ "saw": "x" })),
        ask("drop", json!({})),
    ] {
        let answer = world.core.ask(owner, "w1", ask).await;
        assert_eq!(answer["why"]["field"], "do", "{answer}");
        assert!(
            answer["why"]["says"].as_str().unwrap().contains("may not"),
            "{answer}"
        );
    }

    // The table: who may do what and where, who changed it last, and never a key or its hash.
    let all = world.own("connections", None, json!({})).await;
    assert_eq!(
        world.table().await,
        json!({ "cli": { "p": ["read", "search", "write"] }, "page": { "p": ["read", "search", "answer", "approve"] } })
    );
    for one in all["result"].as_array().unwrap() {
        assert_eq!(one["changed"]["by"], "owner");
        assert!(one["changed"]["at"].as_u64().unwrap() > 1_600_000_000_000);
        assert_eq!(one.as_object().unwrap().len(), 3, "{one}");
    }
    assert!(!all.to_string().contains("sha256"), "{all}");

    // What is refused: whoever writes doesn't decide, a new connection without a key, the owner's name,
    // a key that isn't a hash or is taken, `grant` itself, and nothing at all.
    for (args, field) in [
        (json!({ "to": "cli", "can": ["approve"] }), "can"),
        (json!({ "to": "page", "can": ["write"] }), "can"),
        (json!({ "to": "new", "can": ["read"] }), "key"),
        (
            json!({ "to": "owner", "can": ["read"], "key": format!("sha256:{}", "0".repeat(64)) }),
            "to",
        ),
        (
            json!({ "to": "new", "can": ["read"], "key": "0".repeat(64) }),
            "args/key",
        ),
        (
            json!({ "to": "new", "can": ["read"], "key": hash(CLI) }),
            "key",
        ),
        (
            json!({ "to": "new", "can": ["read"], "key": hash(owner) }),
            "key",
        ),
        (
            json!({ "to": "new", "can": ["grant"], "key": hash("z") }),
            "args/can/0",
        ),
        (
            json!({ "to": "new", "can": [], "key": hash("z") }),
            "args/can",
        ),
        (
            json!({ "to": "new", "can": ["read"], "key": hash("") }),
            "key",
        ),
    ] {
        assert_eq!(
            world.refused(owner, "grant", Some("p"), args.clone()).await,
            field,
            "{args}"
        );
    }

    // A project is there once something is granted in it. What a connection may not see doesn't exist for it.
    assert_eq!(world.seen(CLI, "shop").await, "project");
    assert_eq!(world.seen(CLI, "nowhere").await, "project");
    let answer = world
        .own(
            "grant",
            Some("shop"),
            json!({ "to": "cli", "can": ["read"] }),
        )
        .await;
    assert_eq!(answer["can"], json!(["read"]));
    assert_eq!(
        world.table().await["cli"],
        json!({ "p": ["read", "search", "write"], "shop": ["read"] })
    );
    assert_eq!(world.seen(CLI, "shop").await, "do");
    assert_eq!(world.seen(CLI, "nowhere").await, "project");
    // It reads in `shop` and doesn't write there.
    let report = |project: &str| json!({ "v": VERSION, "id": "r", "do": "report", "project": project, "plan": "x", "args": { "bug": {} } });
    let answer = world.core.ask(CLI, "w1", report("shop")).await;
    assert_eq!(answer["why"]["field"], "do", "{answer}");
    assert_eq!(
        world.core.ask(CLI, "w1", report("p")).await["why"]["field"],
        "args/bug/seen"
    );
    // Capabilities add up, in the order of the contract.
    let answer = world
        .own(
            "grant",
            Some("shop"),
            json!({ "to": "cli", "can": ["write", "search", "read"] }),
        )
        .await;
    assert_eq!(answer["can"], json!(["read", "search", "write"]));

    // The same id again gets its first answer, and doesn't give back what was taken since.
    let same = json!({ "v": VERSION, "id": "same", "do": "grant", "project": "p", "args": { "to": "mcp", "can": ["read"], "key": hash("m") } });
    let first = world.core.ask(owner, "terminal", same.clone()).await;
    assert_eq!(first, json!({ "id": "same", "ok": true, "can": ["read"] }));
    assert_eq!(world.core.ask(owner, "terminal", same.clone()).await, first);
    assert_eq!(world.seen("m", "p").await, "do");
    assert_eq!(
        world
            .own("revoke", Some("p"), json!({ "from": "mcp" }))
            .await["can"],
        json!([])
    );
    assert_eq!(world.core.ask(owner, "terminal", same.clone()).await, first);
    assert_eq!(world.seen("m", "p").await, "project");
    // The same id with other content is refused, and another window is another asker.
    let mut other = same.clone();
    other["args"]["can"] = json!(["read", "search"]);
    assert_eq!(
        world.core.ask(owner, "terminal", other.clone()).await["why"]["field"],
        "id"
    );
    assert_eq!(
        world.core.ask(owner, "other", other).await["can"],
        json!(["read", "search"])
    );

    // A new key for a connection that is there replaces the old one, from the next ask.
    world
        .own(
            "grant",
            Some("p"),
            json!({ "to": "cli", "can": ["read"], "key": hash("new") }),
        )
        .await;
    assert_eq!(world.seen(CLI, "p").await, "connection");
    assert_eq!(world.seen("new", "p").await, "do");

    // Taking back some, all, and where there is nothing.
    let answer = world
        .own(
            "revoke",
            Some("p"),
            json!({ "from": "cli", "can": ["write"] }),
        )
        .await;
    assert_eq!(answer["can"], json!(["read", "search"]));
    assert_eq!(world.seen("new", "p").await, "do");
    assert_eq!(
        world
            .refused(owner, "revoke", Some("nope"), json!({ "from": "cli" }))
            .await,
        "from"
    );
    assert_eq!(
        world
            .refused(owner, "revoke", Some("p"), json!({ "from": "never" }))
            .await,
        "from"
    );
    assert_eq!(
        world
            .own("revoke", Some("shop"), json!({ "from": "cli" }))
            .await["can"],
        json!([])
    );
    assert_eq!(world.seen("new", "shop").await, "project");
    // A connection keeps its name for good, also with nothing left.
    world
        .own("revoke", Some("p"), json!({ "from": "mcp" }))
        .await;
    assert_eq!(world.table().await["mcp"], json!({}));
    assert_eq!(
        world
            .refused(
                owner,
                "grant",
                Some("p"),
                json!({ "to": "mcp", "can": ["read"], "key": hash("new") })
            )
            .await,
        "key"
    );

    // A new owner's key: the old one stops, and nothing else is touched.
    let before = world.table().await;
    let new = world.core.new_owner_key().await.unwrap();
    assert_eq!(
        world.refused(owner, "connections", None, json!({})).await,
        "connection"
    );
    let all = world.ask(&new, "connections", None, json!({})).await;
    assert_eq!(all["ok"], true, "{all}");
    assert_eq!(world.seen("new", "p").await, "do");
    assert_eq!(world.seen(PAGE, "p").await, "do");
    let old = owner.to_string();
    drop(world);
    let (core, key) = start(h).await;
    assert!(key.is_none());
    let world = World {
        core,
        owner: new,
        n: AtomicU64::new(1000),
    };
    assert_eq!(world.table().await, before);
    // The same id after a restart still gets its first answer.
    assert_eq!(world.core.ask(&world.owner, "terminal", same).await, first);
    assert_eq!(world.table().await, before);
    let keys = [&old, &world.owner, PAGE, CLI];
    keys.into_iter().map(str::to_string).collect()
}

/// A store that takes its time to say whether it knows an id, each time another one. So of asks that are sent
/// together one is done while another still waits for that answer.
struct Slow<S>(S, AtomicU64);
impl<S: Store> Store for Slow<S> {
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
        self.0.line(lines).await
    }
    async fn find(&self, who: &str, id: &str) -> Result<Option<Done>, Refused> {
        let found = self.0.find(who, id).await;
        let wait = self.1.fetch_add(1, Ordering::SeqCst) % 4;
        tokio::time::sleep(std::time::Duration::from_millis(wait)).await;
        found
    }
}

/// Asks at the same moment, on a runtime of several threads.
/// Each of several asks is saved, and one that is sent several times is done once and gets one answer.
pub async fn asks_at_once<H: Harness>(h: &H) {
    let start = Core::open(
        Slow(open(h).await, AtomicU64::new(0)),
        Quiet,
        Parts::default(),
    )
    .await;
    let (core, key) = start.expect("it starts");
    let world = Arc::new(World {
        core,
        owner: key.expect("the first start gives the owner's key"),
        n: AtomicU64::new(0),
    });
    let grants: Vec<_> = (0..8)
        .map(|i| {
            let world = world.clone();
            let args =
                json!({ "to": format!("c{i}"), "can": ["read"], "key": seal(&format!("key {i}")) });
            tokio::spawn(async move { world.own("grant", Some("p"), args).await })
        })
        .collect();
    for grant in grants {
        grant.await.expect("a grant ends");
    }
    let table = world.table().await;
    for i in 0..8 {
        assert_eq!(table[format!("c{i}")], json!({ "p": ["read"] }), "{table}");
    }
    // A client that hears nothing sends the same ask again, while the first is on its way.
    // It takes back all that the connection has in `q`. Done a second time it would find nothing there.
    for round in 0..40 {
        world
            .own("grant", Some("q"), json!({ "to": "c0", "can": ["search"] }))
            .await;
        let ask = json!({ "v": VERSION, "id": format!("at-once-{round}"), "do": "revoke", "project": "q",
            "args": { "from": "c0" } });
        let copies: Vec<_> = (0..4)
            .map(|_| {
                let (world, ask) = (world.clone(), ask.clone());
                tokio::spawn(async move { world.core.ask(&world.owner, "terminal", ask).await })
            })
            .collect();
        for copy in copies {
            let answer = copy.await.expect("an ask ends");
            let first = json!({ "id": format!("at-once-{round}"), "ok": true, "can": [] });
            assert_eq!(answer, first, "round {round}");
        }
    }
}

/// A store that is busy for every save.
struct Busy<S>(S);
impl<S: Store> Store for Busy<S> {
    async fn add(&self, _: Done, _: Vec<Record>) -> Result<(), Refused> {
        Err(Refused::Busy("full".into()))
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
        self.0.line(lines).await
    }
    async fn find(&self, who: &str, id: &str) -> Result<Option<Done>, Refused> {
        self.0.find(who, id).await
    }
}

/// A store that gives no plans, and says why.
struct NoPlans<S>(S);
impl<S: Store> Store for NoPlans<S> {
    async fn add(&self, done: Done, records: Vec<Record>) -> Result<(), Refused> {
        self.0.add(done, records).await
    }
    async fn get(&self, place: &Place, at: Option<u64>) -> Result<Option<Version>, Refused> {
        self.0.get(place, at).await
    }
    async fn list(&self, _: &'static str, _: &str) -> Result<Vec<(String, Version)>, Refused> {
        Err(Refused::Busy("the disk is full".into()))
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
        self.0.line(lines).await
    }
    async fn find(&self, who: &str, id: &str) -> Result<Option<Done>, Refused> {
        self.0.find(who, id).await
    }
}

/// A start that the store doesn't let through says what the store said.
pub async fn a_start_without_the_store<H: Harness>(h: &H) {
    let world = World::new(h).await;
    let args = json!({ "to": "cli", "can": ["read"], "key": seal(CLI) });
    world.own("grant", Some("p"), args).await;
    drop(world);
    let start = Core::open(NoPlans(open(h).await), Quiet, Parts::default()).await;
    let says = start.err().expect("it doesn't start");
    assert!(says.contains("the disk is full"), "{says}");
}

/// Any ask while the store is busy is refused, and says to ask again.
pub async fn a_busy_store<H: Harness>(h: &H) {
    let owner = World::new(h).await.owner;
    let start = Core::open(Busy(open(h).await), Quiet, Parts::default()).await;
    let world = World {
        core: start.expect("it starts").0,
        owner,
        n: AtomicU64::new(0),
    };
    let args = json!({ "to": "cli", "can": ["read"], "key": seal(CLI) });
    let answer = world.ask(&world.owner, "grant", Some("p"), args).await;
    assert_eq!(answer["why"]["field"], "store", "{answer}");
    let instead = answer["why"]["instead"].as_str().unwrap_or_default();
    assert!(instead.contains("again"), "{answer}");
    assert_eq!(world.table().await, json!({}));
}

/// A store that stands still at one of its steps, once, until it may go on. `left`: so many steps go before that one.
struct Still<S> {
    store: S,
    left: Arc<AtomicI64>,
    stands: Arc<Notify>,
    goes_on: Arc<Notify>,
}
impl<S> Still<S> {
    async fn step(&self) {
        if self.left.fetch_sub(1, Ordering::SeqCst) == 0 {
            self.stands.notify_one();
            self.goes_on.notified().await;
        }
    }
}
impl<S: Store> Store for Still<S> {
    async fn add(&self, done: Done, records: Vec<Record>) -> Result<(), Refused> {
        self.step().await;
        self.store.add(done, records).await
    }
    async fn get(&self, place: &Place, at: Option<u64>) -> Result<Option<Version>, Refused> {
        self.step().await;
        self.store.get(place, at).await
    }
    async fn list(
        &self,
        kind: &'static str,
        project: &str,
    ) -> Result<Vec<(String, Version)>, Refused> {
        self.store.list(kind, project).await
    }
    async fn numbers(
        &self,
        kind: &'static str,
        project: &str,
    ) -> Result<Vec<(String, u64)>, Refused> {
        self.store.numbers(kind, project).await
    }
    async fn lines(&self, projects: &[String], which: Which) -> Result<Vec<Lined>, Refused> {
        self.store.lines(projects, which).await
    }
    async fn unlined(
        &self,
        made_by: &str,
        after: After,
        most: usize,
    ) -> Result<Vec<(Place, Version)>, Refused> {
        self.store.unlined(made_by, after, most).await
    }
    async fn line(&self, lines: Vec<(Place, u64, Line)>) -> Result<(), Refused> {
        self.store.line(lines).await
    }
    async fn find(&self, who: &str, id: &str) -> Result<Option<Done>, Refused> {
        self.step().await;
        self.store.find(who, id).await
    }
}

/// Two asks about one record, and the second comes while the store stands still for the first: at each step that the
/// first one takes. The later one counts, also when the first comes once more after it. A yes that comes after words
/// was for the plan without them. A look, and an ask about something else, are done meanwhile.
pub async fn the_later_ask_counts<H: Harness>(on: impl Fn(&str) -> H) {
    for name in ["choose", "ready", "grant", "approve"] {
        let mut step = 0;
        while the_later_counts(&on(&format!("{name}-{step}")), name, step).await {
            step += 1;
        }
        assert!(step >= 4, "{name}: the first one took only {step} steps");
    }
}

/// Whether the first ask has as many steps as this.
async fn the_later_counts<H: Harness>(h: &H, name: &str, step: i64) -> bool {
    let which = format!("{name}: the store stood still at step {step} of the first");
    let plan = Plan::sent(h).await;
    let set = json!({ "setup/mail": { "name": "n", "what": "an account" }, "decisions/d": decided("a", &["b", "c"]) });
    plan.write(set).await;
    plan.send(&[]).await;
    let owner = plan.world.owner.clone();
    let see = plan.see().await;
    let (marks, view) = (&see["marks"], &see["view"]);
    drop(plan);
    let left = Arc::new(AtomicI64::new(i64::MAX));
    let (stands, goes_on) = (Arc::new(Notify::new()), Arc::new(Notify::new()));
    let store = Still {
        store: open(h).await,
        left: left.clone(),
        stands: stands.clone(),
        goes_on: goes_on.clone(),
    };
    let core = Core::open(store, Quiet, Parts::default()).await;
    let core = Arc::new(core.expect("it starts").0);
    let ask = |id: &str, key: &str, what: &str, plan: Option<&str>, args: Value| {
        let mut ask = json!({ "v": VERSION, "id": id, "do": what, "project": "p", "args": args });
        if let Some(plan) = plan {
            ask["plan"] = json!(plan);
        }
        let (core, key) = (core.clone(), key.to_owned());
        tokio::spawn(async move { core.ask(&key, "", ask).await })
    };
    let grant = |id: &str, to: &str, can: Value| {
        let args = json!({ "to": to, "can": can, "key": seal(to) });
        ask(id, &owner, "grant", None, args)
    };
    let say = |id: &str, args: Value| ask(id, PAGE, "say", Some("x"), args);
    let press = |id: &str, is_first: bool| match name {
        "choose" => {
            let way = if is_first { "b" } else { "c" };
            let saw = &marks["decisions/d"];
            say(
                id,
                json!({ "on": "decisions/d", "choose": way, "saw": saw }),
            )
        }
        "ready" => {
            let saw = &marks["setup/mail"];
            say(
                id,
                json!({ "on": "setup/mail", "ready": is_first, "saw": saw }),
            )
        }
        "approve" if is_first => say(id, json!({ "on": "plan", "words": "hi" })),
        "approve" => ask(id, PAGE, name, Some("x"), json!({ "saw": view })),
        _ if is_first => grant(id, "x", json!(["read"])),
        _ => ask(id, &owner, "revoke", None, json!({ "from": "x" })),
    };
    left.store(step, Ordering::SeqCst);
    let mut first = press("first", true);
    let is_there = tokio::select! {
        () = stands.notified() => true,
        done = &mut first => {
            assert_eq!(done.expect("it ends")["ok"], true, "{which}");
            false
        }
    };
    if !is_there {
        return false;
    }
    let mut second = press("second", false);
    let look = ask("look", PAGE, "read", Some("x"), json!({}));
    let look = timeout(Duration::from_secs(10), look).await;
    let look = look.unwrap_or_else(|_| panic!("{which}, and a look waits too"));
    assert_eq!(look.expect("it ends")["ok"], true, "{which}");
    let all = json!({ "v": VERSION, "id": "all plans", "do": "list" });
    let all = timeout(Duration::from_secs(8), core.ask(PAGE, "", all)).await;
    let all = all.unwrap_or_else(|_| panic!("{which}, and the list of all projects waits too"));
    assert_eq!(all["ok"], true, "{which}: {all}");
    let other = match name {
        "grant" => say("other", json!({ "on": "plan", "words": "hi" })),
        _ => grant("other", "y", json!(["read"])),
    };
    let other = timeout(Duration::from_secs(10), other).await;
    let other = other.unwrap_or_else(|_| panic!("{which}, and another record waits too"));
    assert_eq!(other.expect("it ends")["ok"], true, "{which}");
    // Without an order it is done long before that.
    let early = timeout(Duration::from_millis(150), &mut second).await;
    goes_on.notify_one();
    let first = first.await.expect("it ends");
    assert_eq!(first["ok"], true, "{which}: {first}");
    let second = match early {
        Ok(second) => second,
        Err(_) => second.await,
    };
    let second = second.expect("it ends");
    if name == "approve" {
        assert_eq!(second["why"]["code"], "new_since", "{which}: {second}");
        return true;
    }
    assert_eq!(second["ok"], true, "{which}: {second}");
    assert_eq!(
        press("first", true).await.expect("it ends"),
        first,
        "{which}"
    );
    if name == "grant" {
        let all = json!({ "v": VERSION, "id": "all", "do": "connections" });
        let all = core.ask(&owner, "", all).await["result"].clone();
        let mut all = all.as_array().unwrap().iter();
        assert!(
            all.all(|one| one["can"]["p"].is_null() || one["name"] != "x"),
            "{which}"
        );
        return true;
    }
    let see = ask("see", PAGE, "read", Some("x"), json!({})).await;
    let see = see.expect("it ends")["result"].clone();
    if name == "ready" {
        assert_eq!(see["ready"], json!({}), "{which}");
        return true;
    }
    let lines = see["lines"].as_array().unwrap().iter();
    let open = lines.filter(|line| line["closed"] != true);
    let open: Vec<_> = open.map(|line| &line["words"]).collect();
    assert_eq!(open, [&json!("c")], "{which}");
    true
}

/// The store stands still for one ask, for longer than anybody waits. Whoever stands behind it hears in time that
/// nothing was saved, and nothing of it is saved later. The same ask again counts, once.
pub async fn nobody_waits_for_ever<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    drop(plan);
    let left = Arc::new(AtomicI64::new(i64::MAX));
    let (stands, goes_on) = (Arc::new(Notify::new()), Arc::new(Notify::new()));
    let store = Still {
        store: open(h).await,
        left: left.clone(),
        stands: stands.clone(),
        goes_on: goes_on.clone(),
    };
    let core = Core::open(store, Quiet, Parts::default()).await;
    let core = Arc::new(core.expect("it starts").0);
    let words = |id: &str| {
        let args = json!({ "on": "plan", "words": id });
        let ask = json!({ "v": VERSION, "id": id, "do": "say", "project": "p", "plan": "x", "args": args });
        let core = core.clone();
        tokio::spawn(async move { core.ask(PAGE, "", ask).await })
    };
    left.store(0, Ordering::SeqCst);
    let first = words("first");
    stands.notified().await;
    let began = Instant::now();
    for one in ["one", "two", "three"].map(&words) {
        let answer = one.await.expect("it ends");
        assert_eq!(answer["why"]["code"], "store_busy", "{answer}");
    }
    // A client gives an ask 30 seconds.
    let took = began.elapsed();
    assert!(took < Duration::from_secs(20), "{took:?}");
    goes_on.notify_one();
    assert_eq!(first.await.expect("it ends")["ok"], true);
    let lines = async || {
        let read = json!({ "v": VERSION, "id": "see", "do": "read", "project": "p", "plan": "x" });
        let see = core.ask(PAGE, "", read).await["result"].clone();
        let lines = see["lines"].as_array().unwrap().iter();
        lines.map(|line| line["words"].clone()).collect::<Vec<_>>()
    };
    tokio::time::sleep(Duration::from_secs(60)).await;
    assert_eq!(lines().await, ["first"]);
    for one in ["two", "two"].map(&words) {
        assert_eq!(one.await.expect("it ends")["ok"], true);
    }
    assert_eq!(lines().await, ["first", "two"]);
}

/// A key waits in line, and the owner takes something back from it. What was taken back counts, though the ask came
/// before that: it is refused, and nothing of it is saved. The owner doesn't wait for that line. What nobody took back
/// is saved, and so is what was done before.
pub async fn what_is_taken_back_counts_in_line<H: Harness>(on: impl Fn(&str) -> H) {
    // What is taken back, whose ask waits, and the code that it gets, if any.
    for (n, (from, can, code)) in [
        ("page", None, Some("project_unknown")),
        ("page", Some(json!(["answer"])), Some("may_not")),
        ("page", Some(json!(["search"])), None),
        ("cli", None, Some("project_unknown")),
        ("cli", Some(json!(["write"])), Some("may_not")),
    ]
    .into_iter()
    .enumerate()
    {
        let which = format!("{can:?} from {from}");
        let h = on(&format!("{n}"));
        let plan = Plan::sent(&h).await;
        let owner = plan.world.owner.clone();
        drop(plan);
        let left = Arc::new(AtomicI64::new(i64::MAX));
        let (stands, goes_on) = (Arc::new(Notify::new()), Arc::new(Notify::new()));
        let store = Still {
            store: open(&h).await,
            left: left.clone(),
            stands: stands.clone(),
            goes_on: goes_on.clone(),
        };
        let core = Core::open(store, Quiet, Parts::default()).await;
        let core = Arc::new(core.expect("it starts").0);
        let ask = |id: &str, key: &str, what: &str, plan: Option<&str>, args: Value| {
            let mut ask =
                json!({ "v": VERSION, "id": id, "do": what, "project": "p", "args": args });
            if let Some(plan) = plan {
                ask["plan"] = json!(plan);
            }
            let (core, key) = (core.clone(), key.to_owned());
            tokio::spawn(async move { core.ask(&key, "w1", ask).await })
        };
        let does = |id: &str| match from {
            "page" => ask(
                id,
                PAGE,
                "say",
                Some("x"),
                json!({ "on": "plan", "words": id }),
            ),
            _ => {
                let set = json!({ "why": id });
                ask(id, CLI, "write", Some("x"), json!({ "rev": 1, "set": set }))
            }
        };
        // Somebody else holds the line.
        left.store(0, Ordering::SeqCst);
        let first = match from {
            "page" => ask("first", CLI, "take", Some("x"), json!({})),
            _ => ask(
                "first",
                PAGE,
                "say",
                Some("x"),
                json!({ "on": "plan", "words": "first" }),
            ),
        };
        stands.notified().await;
        let behind = does("behind");
        // It was let in long before that, and stands there.
        tokio::time::sleep(Duration::from_millis(150)).await;
        assert!(!behind.is_finished(), "{which}");
        let mut args = json!({ "from": from });
        if let Some(can) = &can {
            args["can"] = can.clone();
        }
        let revoke = ask("revoke", &owner, "revoke", None, args);
        let revoke = timeout(Duration::from_secs(10), revoke).await;
        let revoke = revoke.unwrap_or_else(|_| panic!("{which}: the owner waits for that line"));
        assert_eq!(revoke.expect("it ends")["ok"], true, "{which}");
        goes_on.notify_one();
        assert_eq!(first.await.expect("it ends")["ok"], true, "{which}");
        let behind = behind.await.expect("it ends");
        match code {
            Some(code) => assert_eq!(behind["why"]["code"], code, "{which}: {behind}"),
            None => assert_eq!(behind["ok"], true, "{which}: {behind}"),
        }
        let place = Place {
            kind: "plan",
            project: "p".into(),
            key: "x".into(),
        };
        let kept = open(&h).await.get(&place, None).await.expect("it is there");
        let kept = kept
            .expect("it is there")
            .value
            .expect("it can be read")
            .to_string();
        assert_eq!(kept.contains("behind"), code.is_none(), "{which}: {kept}");
        // The other way round it came too late as well.
        let later = does("later").await.expect("it ends");
        assert_eq!(later["ok"], code.is_none(), "{which}: {later}");
    }
}
