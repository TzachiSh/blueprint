//! The stories from the agent's plan to what the owner reads, as contract/trial/story.py tells them.
//! They speak only by asks. Where that file needs an ask that isn't turned on yet, another `write` stands in its place.
//! Each one begins on a store with nothing in it, so each gets a harness of its own.

use crate::{
    passes::Harness,
    refusals::has_each,
    way_in::{CLI, PAGE, World, has_its_parts, open, seal},
};
use blueprint_core::{
    Core, Parts, VERSION,
    ports::{Events, Store},
};
use serde_json::{Map, Value, json};
use std::{
    sync::atomic::{AtomicU64, Ordering},
    time::{Duration, Instant},
};

/// Who asks: the key and the window.
pub(crate) type By = (&'static str, &'static str);
pub(crate) const AGENT: By = (CLI, "w1");
pub(crate) const ANOTHER: By = (CLI, "w2");
pub(crate) const OWNER: By = (PAGE, "");

pub(crate) fn decision(decided: Value, instead: Value) -> Value {
    json!({ "about": "d", "decided": decided, "why": "w", "today": "t", "instead": [way(instead)],
        "weight": "large", "settles": ["new-one/p"], "name": "n", "good": "g", "bad": "b" })
}

/// Another way of a decision.
pub(crate) fn way(says: Value) -> Value {
    json!({ "says": says, "means": "-", "name": "n", "good": "g", "bad": "b" })
}

/// The short texts that `send` needs, with the reasons for what isn't as it was approved.
pub(crate) fn short(was: Value) -> Value {
    json!({ "gets": "g", "lost": [], "was": was })
}

pub(crate) fn step(on: &[&str]) -> Value {
    json!({ "title": "t", "depends_on": on })
}

pub(crate) fn line(says: &str, step: &str) -> Value {
    json!({ "says": says, "step": step, "check": { "does": "d", "gives": "g" } })
}

/// A plan with everything that `send` needs.
pub(crate) fn full() -> Map<String, Value> {
    let plan = json!({
        "title": "t", "about": "a", "why": "w", "today": "t", "build": "b", "short": short(json!([])),
        "things/new-one": { "name": "n", "label": "feature", "about": "a", "state": "new", "uses": [] },
        "contract/new-one/p": line("p", "s2"),
        "contract/new-one/m": line("m", "s1"),
        "steps/s1": step(&[]),
        "steps/s2": step(&["s1"]),
        "decisions/d": decision(json!("a"), json!("b")),
    });
    plan.as_object().cloned().unwrap_or_default()
}

/// A plan in project `p`, with the page and the CLI. It is `x`, until a check names another one.
pub(crate) struct Plan<S: Store> {
    pub world: World<S>,
    pub name: String,
    pub n: AtomicU64,
}

impl<S: Store> Plan<S> {
    pub async fn new<H: Harness<Store = S>>(h: &H) -> Self {
        Self {
            world: World::with_both(h).await,
            name: "x".into(),
            n: AtomicU64::new(0),
        }
    }

    /// Written whole, and with the owner.
    pub async fn sent<H: Harness<Store = S>>(h: &H) -> Self {
        let plan = Self::new(h).await;
        plan.ok(AGENT, "write", json!({ "rev": 0, "set": full() }))
            .await;
        plan.ok(AGENT, "send", json!({ "rev": 1 })).await;
        plan
    }

    /// One ask with a new id, about this plan where the ask is about one.
    pub async fn ask(&self, (key, window): By, name: &str, args: Value) -> Value {
        let id = format!("plan-{}", self.n.fetch_add(1, Ordering::SeqCst));
        let mut ask = json!({ "v": VERSION, "id": id, "do": name, "project": "p", "args": args });
        if !["list", "todo"].contains(&name) {
            ask["plan"] = json!(self.name);
        }
        self.world.core.ask(key, window, ask).await
    }

    pub async fn ok(&self, by: By, name: &str, args: Value) -> Value {
        let answer = self.ask(by, name, args).await;
        assert_eq!(answer["ok"], true, "{name}: {answer}");
        answer
    }

    /// The whole answer to an ask that has to be refused.
    pub async fn refused(&self, by: By, name: &str, args: Value) -> Value {
        let answer = self.ask(by, name, args.clone()).await;
        assert_eq!(
            answer["ok"], false,
            "{name} {args} should be refused: {answer}"
        );
        answer
    }

    /// Only why.
    pub async fn no(&self, by: By, name: &str, args: Value) -> Value {
        self.refused(by, name, args).await["why"].clone()
    }

    /// The same, and it says this.
    pub async fn says(&self, by: By, name: &str, args: Value, what: &str) {
        let why = self.no(by, name, args).await;
        let says = why["says"].as_str().unwrap_or_default();
        assert!(says.contains(what), "{what:?} isn't in {why}");
    }

    pub async fn see(&self) -> Value {
        self.ok(OWNER, "read", json!({})).await["result"].clone()
    }
}

pub async fn guide<H: Harness>(h: &H) {
    let plan = Plan::new(h).await;
    let ask = json!({ "v": VERSION, "id": "1", "do": "guide" });
    // For every key that Blueprint knows, without a window and without a project.
    for key in [CLI, PAGE, plan.world.owner.as_str()] {
        let answer = plan.world.core.ask(key, "", ask.clone()).await;
        let text = answer["text"].as_str().unwrap_or_default();
        for place in [
            "\"title\"",
            "\"decisions/<key>\"",
            "\"contract/<thing>/<line>\"",
            "\"build\"",
            // What `send` needs has no question mark, also inside of a part, and in an entry of a list that may be missing.
            "\"short\": {\"gets\": ",
            "\"limit\"?: \"...\", \"lost\": [",
            "\"instead\"?: [{\"says\": \"...\", \"means\": \"...\", \"name\": \"...\", \"good\": \"...\", \"bad\": \"...\", \"lost\"?",
            "\"setup/<key>\"?: {\"what\": \"...\", \"how\"?: \"...\", \"name\": ",
        ] {
            assert!(text.contains(place), "{place} isn't in {answer}");
        }
        assert!(!text.contains("\"extensions") && !text.contains("<!--"));
        // In the order of the schema.
        let at = [
            "\"title\"",
            "\"why\"",
            "\"contract/",
            "\"steps/",
            "\"build\"",
        ];
        let at = at.map(|place| text.find(place));
        assert!(at.is_sorted(), "{text}");
    }
    let answer = plan.world.core.ask("nobody", "", ask).await;
    assert_eq!(answer["why"]["field"], "connection", "{answer}");
    // Several faults at once, each by its place.
    let mut large = decision(json!("a"), json!("b"));
    large["weight"] = json!("x");
    let set =
        json!({ "title": 5, "about": "a", "steps/s1": { "depends_on": [] }, "decisions/d": large });
    let why = plan
        .no(AGENT, "write", json!({ "rev": 0, "set": set }))
        .await;
    has_each(&why, &["title:", "steps/s1/title:", "decisions/d/weight:"]);
    let set = json!({ "rev": 0, "set": full() });
    assert_eq!(plan.ok(AGENT, "write", set).await["words"], 28);
    let sent = plan.ok(AGENT, "send", json!({ "rev": 1 })).await;
    assert_eq!(sent["stage"], "with the owner");
}

/// Rule 1: one window has a plan, from the first `write`, and another one only after `take`.
/// And whoever writes or sends it does so on the newest `rev`.
pub async fn only_the_window_that_has_it<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let before = plan.see().await;
    let write = |rev: u64| json!({ "rev": rev, "set": { "title": "mine" } });
    plan.says(ANOTHER, "write", write(1), "another window has it: w1")
        .await;
    plan.says(
        ANOTHER,
        "send",
        json!({ "rev": 1 }),
        "another window has it: w1",
    )
    .await;
    assert_eq!(plan.see().await, before);
    plan.ok(ANOTHER, "take", json!({})).await;
    plan.ok(ANOTHER, "write", write(1)).await;
    plan.says(AGENT, "write", write(2), "another window has it: w2")
        .await;
}

pub async fn an_old_rev_is_refused<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let write = |rev: Value, title: &str| json!({ "rev": rev, "set": { "title": title } });
    plan.ok(AGENT, "write", write(json!(1), "second")).await;
    let before = plan.see().await;
    // Older, not there yet, and as if it were a new plan.
    for rev in [1, 3, 0] {
        let why = plan.no(AGENT, "write", write(json!(rev), "lost")).await;
        assert_eq!(why["field"], "rev", "{why}");
        let why = plan.no(AGENT, "send", json!({ "rev": rev })).await;
        assert_eq!(why["field"], "rev", "{why}");
    }
    assert_eq!(plan.see().await, before);
    // For JSON 2.0 is the same whole number.
    plan.ok(AGENT, "write", write(json!(2.0), "third")).await;
    assert_eq!(plan.see().await["plan"]["title"], "third");
}

pub async fn plans_that_dont_hold_together<H: Harness>(h: &H) {
    let plan = Plan::new(h).await;
    plan.ok(AGENT, "write", json!({ "rev": 0, "set": full() }))
        .await;
    let circle = json!({ "rev": 1, "set": { "steps/s1": step(&["s2"]) } });
    plan.says(AGENT, "write", circle, "a circle").await;
    let out = json!({ "rev": 1, "remove": ["steps/s2"] });
    plan.ok(AGENT, "write", out).await;
    plan.says(AGENT, "send", json!({ "rev": 2 }), "s2").await;
}

pub async fn the_plan_hangs_together<H: Harness>(h: &H) {
    let plan = Plan::new(h).await;
    plan.ok(AGENT, "write", json!({ "rev": 0, "set": full() }))
        .await;
    let mut settles = decision(json!("a"), json!("b"));
    settles["settles"] = json!(["new-one/zz"]);
    let mut rev = 1;
    for (place, value, says) in [
        ("steps/s3", step(&[]), "step s3 keeps no line"),
        ("contract/new-one/p", line("p", "s9"), "kept by s9"),
        ("contract/mail/x", line("p", "s2"), "is about mail"),
        ("decisions/d", settles, "settles new-one/zz"),
    ] {
        let write = json!({ "rev": rev, "set": { place: value } });
        plan.ok(AGENT, "write", write).await;
        let send = json!({ "rev": rev + 1 });
        plan.says(AGENT, "send", send, says).await;
        let back = match full().get(place) {
            Some(old) => json!({ "rev": rev + 1, "set": { place: old } }),
            None => json!({ "rev": rev + 1, "remove": [place] }),
        };
        plan.ok(AGENT, "write", back).await;
        rev += 2;
    }
    let mut checked = step(&[]);
    checked["checks"] = json!([{ "does": "d", "gives": "g" }]);
    let write = json!({ "rev": rev, "set": { "steps/s3": checked } });
    plan.ok(AGENT, "write", write).await;
    plan.ok(AGENT, "send", json!({ "rev": rev + 1 })).await;
}

pub async fn a_line_has_an_example<H: Harness>(h: &H) {
    let plan = Plan::new(h).await;
    let place = "contract/new-one/p";
    let without = |why: Option<&str>| {
        let mut line = json!({ "says": "p", "step": "s2" });
        if let Some(why) = why {
            line["no_check"] = json!(why);
        }
        line
    };
    let mut set = full();
    set.insert(place.into(), without(None));
    plan.ok(AGENT, "write", json!({ "rev": 0, "set": set }))
        .await;
    plan.says(AGENT, "send", json!({ "rev": 1 }), "check").await;
    let set = json!({ place: without(Some("only a person can see it")) });
    plan.ok(AGENT, "write", json!({ "rev": 1, "set": set }))
        .await;
    let set = json!({ place: without(Some(" ")) });
    plan.no(AGENT, "write", json!({ "rev": 2, "set": set }))
        .await;
    plan.ok(AGENT, "send", json!({ "rev": 2 })).await;
}

/// `send` needs those by which the owner decides, and names all that are missing at once. An empty `lost` says that nothing
/// is lost. What the owner reads is what the agent wrote, with the fields that nobody knows.
pub async fn the_short_texts<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let mut asks = decision(json!("a"), json!("b"));
    for (field, text) in [("name", "n"), ("good", "g"), ("bad", "b"), ("lost", "l")] {
        asks[field] = json!(text);
        asks["instead"][0][field] = json!(text);
    }
    asks["story"] = json!("s");
    let texts = json!({ "gets": "g", "shows": [{ "of": "o", "now": "n", "then": "t" }, { "now": "n", "then": "t" }],
        "limit": "l", "lost": [{ "what": "w", "when": "w", "more": "m", "later": true }, { "what": "w" }],
        "was": [{ "line": "new-one/p", "name": "n", "why": "w" }], "odd": "kept" });
    let setup = json!({ "what": "w", "name": "n" });
    let set = json!({ "short": texts, "decisions/d": asks, "setup/k": setup });
    plan.ok(AGENT, "write", json!({ "rev": 1, "set": set }))
        .await;
    plan.ok(AGENT, "send", json!({ "rev": 2 })).await;
    let see = plan.see().await["plan"].clone();
    assert_eq!(see["short"], texts);
    let decision = &see["decisions"][0];
    assert_eq!(
        (&decision["story"], &decision["lost"]),
        (&json!("s"), &json!("l"))
    );
    assert_eq!(decision["instead"][0]["bad"], "b");
    assert_eq!(see["setup"][0]["name"], "n");
    // What needn't be there.
    let least = json!({ "gets": "g", "lost": [] });
    plan.ok(
        AGENT,
        "write",
        json!({ "rev": 2, "set": { "short": least } }),
    )
    .await;
    plan.ok(AGENT, "send", json!({ "rev": 3 })).await;
    assert_eq!(plan.see().await["plan"]["short"], least);
    // What has to be: each one alone, and all of them together.
    let mut rev = 3;
    let mut all = Vec::new();
    for (place, field, missing) in [
        ("short", "gets", "short/gets"),
        ("short", "lost", "short/lost"),
        ("decisions/d", "name", "decisions/d/name"),
        ("decisions/d", "good", "decisions/d/good"),
        ("decisions/d", "bad", "decisions/d/bad"),
        ("decisions/d", "instead/name", "decisions/d/instead/0/name"),
        ("decisions/d", "instead/good", "decisions/d/instead/0/good"),
        ("decisions/d", "instead/bad", "decisions/d/instead/0/bad"),
        ("setup/k", "name", "setup/k/name"),
    ] {
        let whole = json!({ "short": least, "decisions/d": asks, "setup/k": setup });
        let mut set = whole.clone();
        let (of, name) = match field.strip_prefix("instead/") {
            Some(name) => (&mut set[place]["instead"][0], name),
            None => (&mut set[place], field),
        };
        of.as_object_mut().unwrap().remove(name);
        plan.ok(AGENT, "write", json!({ "rev": rev, "set": set }))
            .await;
        let why = plan.no(AGENT, "send", json!({ "rev": rev + 1 })).await;
        assert_eq!(why["code"], "part_missing", "{why}");
        assert_eq!(why["details"]["part"], missing, "{why}");
        let says = format!("{missing} is missing");
        assert_eq!(why["says"], json!(says), "{why}");
        plan.ok(AGENT, "write", json!({ "rev": rev + 1, "set": whole }))
            .await;
        plan.ok(AGENT, "send", json!({ "rev": rev + 2 })).await;
        rev += 2;
        all.push(says);
    }
    let bare = |mut one: Value| {
        for field in ["name", "good", "bad"] {
            one.as_object_mut().unwrap().remove(field);
        }
        one
    };
    let mut none = bare(asks);
    none["instead"][0] = bare(none["instead"][0].clone());
    let set = json!({ "decisions/d": none, "setup/k": bare(setup) });
    let write = json!({ "rev": rev, "set": set, "remove": ["short"] });
    plan.ok(AGENT, "write", write).await;
    let why = plan.no(AGENT, "send", json!({ "rev": rev + 1 })).await;
    assert_eq!(why["says"], all.join(". "), "{why}");
}

pub async fn too_much_or_no_text<H: Harness>(h: &H) {
    let plan = Plan::new(h).await;
    for wait in [json!(3601), json!(1e300), json!(-1), json!(0.5)] {
        plan.no(OWNER, "todo", json!({ "wait": wait })).await;
    }
    let set = json!({ "title": "t".repeat(2_000_000), "about": "a" });
    plan.no(AGENT, "write", json!({ "rev": 0, "set": set }))
        .await;
    for text in [json!(1), json!(""), Value::Null, json!({})] {
        for decision in [
            decision(text.clone(), json!("b")),
            decision(json!("a"), text),
        ] {
            let set = json!({ "title": "t", "about": "a", "decisions/d": decision });
            plan.no(AGENT, "write", json!({ "rev": 0, "set": set }))
                .await;
        }
    }
    // Whatever refuses changed nothing.
    let all = plan.ok(OWNER, "list", json!({})).await;
    assert_eq!(all["result"], json!([]));
}

pub async fn ids<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let ask = |name: &str, args: Value| json!({ "v": VERSION, "id": "same", "do": name, "project": "p", "plan": "x", "args": args });
    // An id is one of its window. The same ask again is done once: the second window keeps the plan.
    for (key, window) in [AGENT, ANOTHER, AGENT] {
        let answer = plan
            .world
            .core
            .ask(key, window, ask("take", json!({})))
            .await;
        assert_eq!(answer["ok"], true, "{answer}");
    }
    assert_eq!(plan.see().await["has"], "w2");
    let send = ask("send", json!({ "rev": 1 }));
    let answer = plan.world.core.ask(AGENT.0, AGENT.1, send).await;
    assert_eq!(answer["why"]["field"], "id", "{answer}");
    // The order of the fields makes no other ask.
    let write = |args: &str| {
        let head = format!(r#""v":"{VERSION}","id":"w","project":"p""#);
        let ask = format!(r#"{{{head},"do":"write","plan":"y","args":{args}}}"#);
        serde_json::from_str::<Value>(&ask).unwrap()
    };
    let one = write(r#"{"rev":0,"set":{"title":"t","extensions/a":{"b":1,"c":2}}}"#);
    let other = write(r#"{"set":{"extensions/a":{"c":2,"b":1},"title":"t"},"rev":0}"#);
    let first = plan.world.core.ask(AGENT.0, AGENT.1, one).await;
    assert_eq!(first["ok"], true, "{first}");
    assert_eq!(plan.world.core.ask(AGENT.0, AGENT.1, other).await, first);
}

pub async fn malformed<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let q = json!({ "v": VERSION, "id": "q", "project": "p" });
    let with = |more: Value| {
        let mut ask = q.clone();
        let more = more.as_object().cloned().unwrap_or_default();
        ask.as_object_mut().unwrap().extend(more);
        ask
    };
    let deep = (0..120).fold(json!({}), |inside, _| json!({ "a": inside }));
    let mut bad = vec![
        Value::Null,
        json!([]),
        json!("x"),
        json!({}),
        json!({ "id": 1 }),
        with(json!({ "do": "fly" })),
        with(json!({ "do": "read" })),
        json!({ "v": VERSION, "id": "q", "do": "read", "plan": "x" }),
        with(json!({ "do": "read", "plan": "nope" })),
        with(json!({ "do": "list", "v": "9" })),
        with(json!({ "do": "write", "plan": "y", "args": { "rev": 0, "set": { "deep": deep } } })),
    ];
    let schema: Value = serde_json::from_str(blueprint_contract::ASKS).unwrap();
    let names: Vec<&Value> = schema["$defs"].as_object().unwrap().values().collect();
    let names = names.iter().map(|def| &def["properties"]["do"]["const"]);
    let names: Vec<&str> = names.filter_map(Value::as_str).collect();
    assert_eq!(names.len(), schema["oneOf"].as_array().unwrap().len());
    let never = bad.len();
    for name in names {
        for args in [
            json!({ "rev": "1" }),
            json!({ "set": 3 }),
            json!({ "zz": 1 }),
            json!({ "on": "decisions/zz", "choose": "a", "saw": "x" }),
            json!({ "on": "decisions/d", "seen": true, "saw": "x" }),
            json!({ "on": "decisions/d" }),
            json!({ "on": "line/99", "taken": true }),
            json!({ "on": "small", "taken": true }),
            json!({ "rev": 1, "handled": [{ "n": 99, "did": "done", "how": "x" }] }),
            json!({ "rev": 1 }),
            json!({ "rev": 1, "set": { "steps": [] } }),
            json!({ "rev": 1, "set": { "steps/s1": null } }),
            json!({ "rev": 1, "set": { "": 1 } }),
            json!({ "rev": 1, "set": { "steps/A b": step(&[]) } }),
            json!({ "rev": 1, "set": { "decisions/e": {} } }),
            json!({ "rev": 1, "remove": ["title"] }),
            json!({ "on": "", "words": "x" }),
            json!({ "on": "//", "words": "x" }),
        ] {
            let id = format!("b{}", bad.len());
            bad.push(with(
                json!({ "id": id, "do": name, "plan": "x", "args": args }),
            ));
        }
    }
    let before = plan.see().await;
    for (i, ask) in bad.into_iter().enumerate() {
        for (key, window) in [OWNER, AGENT] {
            let answer = plan.world.core.ask(key, window, ask.clone()).await;
            if answer["ok"] == true && i >= never {
                continue;
            }
            assert!(has_its_parts(&answer["why"]), "{ask}: {answer}");
            assert_ne!(answer["why"]["field"], "blueprint", "{ask}: {answer}");
        }
    }
    // Two of them were right: `send` of what is there, which says nothing new, and the owner's words on `//`,
    // since words go on any place.
    let mut after = plan.see().await;
    let lines = after["lines"].as_array().unwrap();
    assert_eq!(lines.len(), 1, "{lines:?}");
    assert_eq!(
        (&lines[0]["on"], &lines[0]["words"]),
        (&json!("//"), &json!("x"))
    );
    for field in ["lines", "view"] {
        after[field] = before[field].clone();
    }
    assert_eq!(after, before);
}

/// The rest of `grants` in way_in: what a key may do on a plan, and what `list` and `todo` show it.
pub async fn grants_on_a_plan<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let (world, core) = (&plan.world, &plan.world.core);
    let ask = async |key: &str, window: &str, name: &str, project: Option<&str>| {
        let id = format!("grants-{}", plan.n.fetch_add(1, Ordering::SeqCst));
        let mut ask = json!({ "v": VERSION, "id": id, "do": name });
        if let Some(project) = project {
            ask["project"] = json!(project);
        }
        if ["read", "take", "write"].contains(&name) {
            ask["plan"] = json!("x");
        }
        if name == "write" {
            ask["args"] = json!({ "rev": 1, "set": { "title": "t" } });
        }
        core.ask(key, window, ask).await
    };
    let owner = world.owner.as_str();
    assert_eq!(
        ask("nobody", "", "list", None).await["why"]["field"],
        "connection"
    );
    assert_eq!(
        ask(owner, "", "read", Some("p")).await["why"]["field"],
        "do"
    );
    assert_eq!(
        ask(owner, "", "list", Some("p")).await["why"]["field"],
        "do"
    );

    // Without a project: those that it sees, with what it may do in each.
    let shop = json!({ "to": "cli", "can": ["read"] });
    world.own("grant", Some("shop"), shop).await;
    for (key, projects) in [
        (
            CLI,
            json!({ "p": ["read", "search", "write"], "shop": ["read"] }),
        ),
        (
            PAGE,
            json!({ "p": ["read", "search", "answer", "approve"] }),
        ),
        (owner, json!({ "p": ["grant"], "shop": ["grant"] })),
    ] {
        assert_eq!(ask(key, "", "list", None).await["projects"], projects);
    }
    assert_eq!(
        ask(CLI, "w1", "write", Some("shop")).await["why"]["field"],
        "do"
    );
    assert_eq!(
        ask(PAGE, "w1", "take", Some("p")).await["why"]["field"],
        "do"
    );
    assert_eq!(
        ask(PAGE, "", "list", Some("shop")).await["why"]["field"],
        "project"
    );
    let can = ask(PAGE, "", "list", Some("p")).await["can"].clone();
    assert_eq!(can, json!(["answer", "approve", "read", "search"]));

    // Whoever has `write` names its window for `todo` too. Where it only reads, it doesn't have to.
    for name in ["todo", "take"] {
        let answer = ask(CLI, "", name, Some("p")).await;
        assert_eq!(answer["why"]["field"], "connection", "{answer}");
    }
    assert_eq!(ask(CLI, "", "todo", Some("shop")).await["ok"], true);

    // A new key replaces the old one, and what is taken back is gone from the next ask on.
    let anew = json!({ "to": "cli", "can": ["read"], "key": seal("new") });
    world.own("grant", Some("p"), anew).await;
    assert_eq!(ask(CLI, "w1", "list", Some("p")).await["ok"], false);
    assert_eq!(ask("new", "w1", "list", Some("p")).await["ok"], true);
    let back = json!({ "from": "cli", "can": ["write"] });
    world.own("revoke", Some("p"), back).await;
    assert_eq!(ask("new", "", "todo", Some("p")).await["ok"], true);
    assert_eq!(
        ask("new", "w1", "take", Some("p")).await["why"]["field"],
        "do"
    );

    // Another connection takes the plan, and a new owner's key touches nothing else.
    assert_eq!(plan.see().await["has"], "w1");
    let second = json!({ "to": "cli2", "can": ["read", "write"], "key": seal("c2") });
    world.own("grant", Some("p"), second).await;
    let todo = ask("c2", "w9", "todo", Some("p")).await;
    let taken = json!([{ "plan": "x", "what": [{ "with another window": "w1" }] }]);
    assert_eq!(todo["result"], taken);
    assert_eq!(ask("c2", "w9", "take", Some("p")).await["ok"], true);
    core.new_owner_key().await.expect("a new owner's key");
    assert_eq!(plan.see().await["has"], "w9");
}

/// Asks, and changes something a moment later. Gives the answer and how long it took.
async fn meanwhile<S: Store>(
    plan: &Plan<S>,
    by: By,
    wait: u64,
    change: impl Future<Output = ()>,
) -> (Value, Duration) {
    let mark = plan.ok(by, "todo", json!({})).await["mark"].clone();
    let begun = Instant::now();
    let waits = async {
        let answer = plan.ask(by, "todo", json!({ "wait": wait, "mark": mark }));
        (answer.await, begun.elapsed())
    };
    let later = async {
        tokio::time::sleep(Duration::from_millis(200)).await;
        change.await;
    };
    tokio::join!(waits, later).0
}

pub async fn wait_hears_a_quick_change<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let mark = plan.ok(OWNER, "todo", json!({})).await["mark"].clone();
    let set = json!({ "decisions/d": decision(json!("new"), json!("b")) });
    plan.ok(AGENT, "write", json!({ "rev": 1, "set": set }))
        .await;
    plan.ok(AGENT, "send", json!({ "rev": 2 })).await;
    // It changed before the wait began, and is back at the same stage.
    let begun = Instant::now();
    let args = json!({ "wait": 5, "mark": mark });
    let answer = plan.ok(OWNER, "todo", args).await;
    assert!(begun.elapsed() < Duration::from_secs(1), "{answer}");
    let approve = json!([{ "approve": 2, "handled": [], "not looked at": ["d"] }]);
    assert_eq!(answer["result"][0]["what"], approve);

    // It changes while somebody waits.
    let write = async {
        let args = json!({ "rev": 2, "set": { "title": "another" } });
        plan.ok(AGENT, "write", args).await;
    };
    let (answer, took) = meanwhile(&plan, OWNER, 5, write).await;
    assert_eq!(answer["stages"]["x"], "writing", "{answer}");
    assert!(took < Duration::from_secs(2), "{took:?}");
    // Something else is saved, and it goes on until the seconds are over.
    let other = async {
        let args = json!({ "to": "cli", "can": ["read"] });
        plan.world.own("grant", Some("shop"), args).await;
    };
    let (answer, took) = meanwhile(&plan, OWNER, 1, other).await;
    assert_eq!(answer["ok"], true, "{answer}");
    assert!(took >= Duration::from_secs(1), "{took:?}");
    // Blueprint stops.
    let stop = async { plan.world.core.stop() };
    let (answer, took) = meanwhile(&plan, OWNER, 5, stop).await;
    assert_eq!(answer["ok"], true, "{answer}");
    assert!(took < Duration::from_secs(2), "{took:?}");
}

pub async fn key_replaced_in_a_wait<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    // What this connection may see is taken back while it waits.
    let back = async {
        plan.world
            .own("revoke", Some("p"), json!({ "from": "page" }))
            .await;
    };
    let (answer, took) = meanwhile(&plan, OWNER, 5, back).await;
    assert_eq!(answer["why"]["field"], "project", "{answer}");
    assert!(took < Duration::from_secs(2), "{took:?}");
    // Its key is replaced, and then the plan changes under the new one.
    let anew = async {
        let args = json!({ "to": "cli", "can": ["read"], "key": seal("new one") });
        plan.world.own("grant", Some("p"), args).await;
        let args = json!({ "rev": 1, "set": { "title": "secret" } });
        plan.ok(("new one", "w1"), "write", args).await;
    };
    let (answer, took) = meanwhile(&plan, AGENT, 5, anew).await;
    assert_eq!(answer["why"]["field"], "connection", "{answer}");
    assert!(took < Duration::from_secs(2), "{took:?}");
}

/// Rings, and nobody ever picks up.
struct Hangs;
impl Events for Hangs {
    async fn tell(&self, _: &str, _: Option<&str>) {
        std::future::pending::<()>().await;
    }
}

/// Whoever calls this sets up a trace that can't be written. What was saved is answered all the same.
pub async fn bell_and_trace_that_break<H: Harness>(h: &H) {
    drop(World::with_both(h).await);
    let core = Core::open(open(h).await, Hangs, Parts::default()).await;
    let (core, _) = core.expect("it starts");
    let ask = json!({ "v": VERSION, "id": "1", "do": "write", "project": "p", "plan": "x",
        "args": { "rev": 0, "set": { "title": "t", "about": "a" } } });
    let answer = tokio::time::timeout(Duration::from_secs(5), core.ask(CLI, "w1", ask)).await;
    let answer = answer.expect("the bell holds the answer up");
    assert_eq!(answer["ok"], true, "{answer}");
}
