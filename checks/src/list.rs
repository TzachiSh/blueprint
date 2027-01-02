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
    collections::{BTreeMap, BTreeSet},
    sync::{
        Arc, Mutex,
        atomic::{AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};
use tokio::sync::Notify;

const P: &str = "contract/new-one/p";
/// Keys with a part of the rights.
const ANSWERS: By = ("a key that answers", "");
const APPROVES: By = ("a key that approves", "");
const READS: By = ("a key that reads", "");

impl<S: Store> Plan<S> {
    /// The list of all projects, or of one.
    async fn list(&self, (key, window): By, project: Option<&str>, args: Value) -> Value {
        let id = format!("list-{}", self.n.fetch_add(1, Ordering::SeqCst));
        let mut ask = json!({ "v": VERSION, "id": id, "do": "list", "args": args });
        if let Some(project) = project {
            ask["project"] = json!(project);
        }
        self.world.core.ask(key, window, ask).await
    }

    /// All lines, page after page, and `waiting` is the same on each.
    async fn pages(&self, by: By, project: Option<&str>, args: Value) -> Vec<String> {
        let (mut all, mut args, mut waiting) = (Vec::new(), args, None);
        loop {
            let got = self.list(by, project, args.clone()).await;
            assert_eq!(got["ok"], true, "{got}");
            assert_eq!(got.get("start_again"), None, "nothing changed: {got}");
            assert_eq!(
                *waiting.get_or_insert(got["waiting"].clone()),
                got["waiting"]
            );
            assert_eq!(
                got.get("projects").is_some(),
                project.is_none() && all.is_empty()
            );
            let lines = got["result"].as_array().unwrap();
            let size = args["page_size"].as_u64().unwrap_or(100) as usize;
            assert!(lines.len() <= size, "{got}");
            all.extend(lines.iter().map(|line| name(project, line)));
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

    /// The line of the only plan says what `read` says, and the list and `todo` give each connection what stands here. The
    /// two take it from the same function, so neither can say what is right.
    async fn gives(&self, owner: &Value, answers: &Value, approves: &Value) {
        let screen = self.see().await;
        let steps = screen["plan"]["steps"].as_array().map_or(0, Vec::len);
        let args = match screen["stage"] == "dropped" {
            true => json!({ "done": true }),
            false => json!({}),
        };
        for (by, waits) in [
            (OWNER, owner),
            (ANSWERS, answers),
            (APPROVES, approves),
            (READS, &Value::Null),
            (AGENT, &Value::Null),
        ] {
            let got = self.list(by, Some("p"), args.clone()).await;
            let line = &got["result"][0];
            assert_eq!(line["title"], screen["plan"]["title"], "{got}");
            assert_eq!(line["stage"], screen["stage"]);
            assert_eq!(line["has"], screen["has"]);
            assert_eq!(line["steps"], steps);
            assert_eq!(&line["waits"], waits, "the list, for {}", by.0);
            assert_eq!(got["waiting"], u64::from(!waits.is_null()), "{}", by.0);
            // `todo` of an agent is its work, and answering.rs looks at that.
            if by != AGENT {
                let todo = self.ok(by, "todo", json!({})).await;
                let what = &todo["result"][0]["what"];
                assert_eq!(&in_one(what), waits, "`todo`, for {}: {what}", by.0);
            }
        }
    }
}

/// The first 200 signs, and "…" when there are more.
fn start(words: &str) -> String {
    let start: String = words.chars().take(200).collect();
    match start == words {
        true => start,
        false => start + "…",
    }
}

/// The items that `todo` gives somebody who decides, as a line of the list has them. They are all of one kind.
fn in_one(what: &Value) -> Value {
    let items: Vec<&Value> = what.as_array().into_iter().flatten().collect();
    let Some(first) = items.first() else {
        return Value::Null;
    };
    if let Some(words) = first["words"].as_str() {
        assert!(items.iter().all(|one| one["line"].is_u64()), "{what}");
        return json!({ "for": "answer", "count": items.len(), "words": start(words) });
    }
    assert_eq!(items.len(), 1, "{what}");
    if let Some(ready) = first["set up"].as_array() {
        return json!({ "for": "setup", "count": ready.len() });
    }
    assert!(first["approve"].is_u64(), "{what}");
    let mut waits = json!({ "for": "approve", "count": 1 });
    if let Some(handled) = first["handled"].as_array().filter(|all| !all.is_empty()) {
        waits["handled"] = json!(handled.len());
    }
    waits
}

fn name(project: Option<&str>, line: &Value) -> String {
    let of = line["project"].as_str().or(project);
    format!("{}/{}", of.unwrap(), line["plan"].as_str().unwrap())
}

/// The same, for the page and the agent, in one more project.
async fn also_in<S: Store>(world: &World<S>, project: &str) {
    let page = json!({ "to": "page", "can": ["read", "answer", "approve"] });
    world.own("grant", Some(project), page).await;
    let cli = json!({ "to": "cli", "can": ["read", "write"] });
    world.own("grant", Some(project), cli).await;
}

/// Wherever the plan stands: what waits, and for whom. What the owner sets up goes with the right to answer.
pub async fn each_gets_what_it_may_do<H: Harness>(h: &H) {
    let plan = Plan::new(h).await;
    for (to, can) in [
        ("answers", json!(["read", "answer"])),
        ("approves", json!(["read", "approve"])),
        ("reads", json!(["read"])),
    ] {
        let key = seal(&format!("a key that {to}"));
        let grant = json!({ "to": to, "can": can, "key": key });
        plan.world.own("grant", Some("p"), grant).await;
    }
    let none = &Value::Null;
    plan.ok(AGENT, "write", json!({ "rev": 0, "set": full() }))
        .await;
    plan.gives(none, none, none).await;
    let setup = json!({ "setup/mail": { "what": "two accounts", "name": "n" }, "setup/key": { "what": "a key", "name": "n" } });
    plan.write(setup).await;
    plan.send(&[]).await;
    let approve = &json!({ "for": "approve", "count": 1 });
    plan.gives(approve, none, approve).await;
    // Hebrew, because a sign isn't a byte. With 200 all of it stands there, and a longer one ends with "…".
    for long in [200, 201, 1200] {
        let words = plan.words(P, "why?").await;
        plan.gives(none, none, none).await;
        // So much of the line comes from Blueprint.
        let own = format!("Not done, your line {words}: ");
        let how = "א".repeat(long - own.len());
        let not = json!([{ "n": words, "did": "not", "how": how }]);
        plan.send(not.as_array().unwrap()).await;
        let says = match long > 200 {
            true => format!("{own}{}…", "א".repeat(200 - own.len())),
            false => own + &how,
        };
        let answer = &json!({ "for": "answer", "count": 1, "words": says });
        plan.gives(answer, answer, none).await;
        // It waits for the answer also while the agent writes again.
        plan.write(json!({ "about": format!("about {long}") }))
            .await;
        assert_eq!(plan.see().await["stage"], "writing");
        plan.gives(answer, answer, none).await;
        plan.send(&[]).await;
        let todo = plan.ok(OWNER, "todo", json!({})).await;
        plan.take(&todo["result"][0]["what"][0]["line"]).await;
    }
    let approve = &json!({ "for": "approve", "count": 1, "handled": 3 });
    plan.gives(approve, none, approve).await;
    plan.approve().await;
    for count in [2, 1] {
        let setup = &json!({ "for": "setup", "count": count });
        plan.gives(setup, setup, none).await;
        let on = ["setup/mail", "setup/key"][count - 1];
        let saw = plan.see().await["marks"][on].clone();
        let ready = json!({ "on": on, "ready": true, "saw": saw });
        plan.ok(OWNER, "say", ready).await;
    }
    plan.gives(none, none, none).await;
    let words = plan.words("plan", "open it again").await;
    plan.gives(none, none, none).await;
    let not = json!([{ "n": words, "did": "not", "how": "no" }]);
    plan.send(not.as_array().unwrap()).await;
    let says = format!("Not done, your line {words}: no");
    let answer = &json!({ "for": "answer", "count": 1, "words": says });
    plan.gives(answer, answer, none).await;
    plan.ok(ANOTHER, "take", json!({})).await;
    plan.gives(answer, answer, none).await;
    // Dropped with that still open: nothing waits any more.
    plan.ok(OWNER, "drop", json!({})).await;
    plan.gives(none, none, none).await;
    // Without a word of the ask it isn't there any more, and with it it is.
    assert_eq!(plan.pages(OWNER, Some("p"), json!({})).await, [""; 0]);
    let done = json!({ "done": true });
    assert_eq!(plan.pages(OWNER, Some("p"), done).await, ["p/x"]);
}

/// Each line goes by the rights in its own project. One where a key has none isn't in its list.
pub async fn each_project_has_its_own_rights<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    also_in(&plan.world, "q").await;
    also_in(&plan.world, "z").await;
    plan.also("q", "x", true).await;
    plan.also("z", "x", true).await;
    for (to, in_p, in_q) in [
        ("in-p", json!(["read", "approve"]), json!(["read"])),
        ("in-q", json!(["read"]), json!(["read", "approve"])),
    ] {
        for (project, can) in [("p", in_p), ("q", in_q)] {
            let key = seal(&format!("a key that approves {to}"));
            let grant = json!({ "to": to, "can": can, "key": key });
            plan.world.own("grant", Some(project), grant).await;
        }
    }
    for (by, may) in [
        ("a key that approves in-p", "p"),
        ("a key that approves in-q", "q"),
    ] {
        let got = plan.list((by, ""), None, json!({})).await;
        let mut is: BTreeMap<String, Value> = BTreeMap::new();
        for line in got["result"].as_array().unwrap() {
            is.insert(name(None, line), line["waits"].clone());
        }
        let waits = |project: &str| match project == may {
            true => json!({ "for": "approve", "count": 1 }),
            false => Value::Null,
        };
        let should = ["p", "q"].map(|project| (format!("{project}/x"), waits(project)));
        assert_eq!(is, BTreeMap::from(should), "may approve only in {may}");
        assert_eq!(got["waiting"], 1, "{got}");
        for project in ["p", "q"] {
            let got = plan.list((by, ""), Some(project), json!({})).await;
            assert_eq!(got["result"][0]["waits"], waits(project), "{got}");
        }
    }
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
        let got = plan.pages(OWNER, None, json!({ "page_size": size })).await;
        assert_eq!(got, should, "{size} on a page");
    }
    assert_eq!(
        plan.pages(OWNER, Some("p"), json!({ "page_size": 1 }))
            .await,
        ["p/x", "p/a"]
    );
    let first = plan.list(OWNER, None, json!({ "page_size": 1 })).await;
    assert_eq!(first["waiting"], 3, "{first}");
    assert_eq!(first["projects"]["closed"], json!(["search"]));
    assert!(!first.to_string().contains("secret"), "{first}");
    // For the agent nothing waits here.
    let agents = plan.list(AGENT, None, json!({})).await;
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
    let one = plan.list(OWNER, None, size).await;
    plan.also("p", "b", true).await;
    plan.approve().await;
    let rest = json!({ "page_size": 4, "page_token": one["next_page_token"] });
    let two = plan.list(OWNER, None, rest).await;
    let names = |page: &Value| {
        page["result"]
            .as_array()
            .unwrap()
            .iter()
            .map(|x| name(None, x))
            .collect::<Vec<_>>()
    };
    assert_eq!(names(&one), ["a/two", "p/x", "z/a", "a/one"]);
    assert_eq!(names(&two), ["p/a", "p/x", "z/b"]);
    // As many wait as before, and they are others. So it has to say it.
    assert_eq!((&one["waiting"], &two["waiting"]), (&json!(3), &json!(3)));
    assert_eq!(
        (one.get("start_again"), &two["start_again"]),
        (None, &json!(true))
    );
    let again = plan.list(OWNER, None, json!({ "page_size": 4 })).await;
    assert_eq!(names(&again), ["a/two", "p/b", "z/a", "a/one"]);
    assert_eq!(again.get("start_again"), None);
}

/// Whoever goes through the pages hears it on each later one when other plans wait than at the first, however many they
/// are, and only then. With that, nothing that waits is on no page.
pub async fn a_later_page_says_start_again<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    for (name, is_sent) in [
        ("a", true),
        ("b", false),
        ("c", false),
        ("d", false),
        ("e", false),
    ] {
        plan.also("p", name, is_sent).await;
    }
    for name in ["y", "z"] {
        plan.also("p", name, true).await;
        let drop = json!({ "v": VERSION, "id": format!("drop {name}"), "do": "drop", "project": "p", "plan": name });
        assert_eq!(plan.world.core.ask(PAGE, "", drop).await["ok"], true);
    }
    let first = async |by: By, project, mut args: Value| {
        let got = plan.list(by, project, args.clone()).await;
        assert_eq!(got.get("start_again"), None, "{got}");
        args["page_token"] = got["next_page_token"].clone();
        (args, got)
    };
    let says = |page: &Value| {
        assert_eq!(page["ok"], true, "{page}");
        page["start_again"] == true
    };
    let size = json!({ "page_size": 3 });
    let mut lists = Vec::new();
    // All of them are in one project, so its list is the same.
    for project in [None, Some("p")] {
        let (second, one) = first(OWNER, project, size.clone()).await;
        assert_eq!(one["waiting"], 2);
        let (agents, _) = first(AGENT, project, size.clone()).await;
        let done = json!({ "done": true, "page_size": 1 });
        let (done, _) = first(OWNER, project, done).await;
        // What isn't on a page yet has no name in the token.
        let token = second["page_token"].as_str().unwrap().as_bytes();
        let token = token.chunks(2).map(|two| std::str::from_utf8(two).unwrap());
        let token = token.map(|x| u8::from_str_radix(x, 16).unwrap()).collect();
        let token = String::from_utf8(token).unwrap();
        let has = |name: &str| token.contains(&format!("\"{name}\""));
        assert!(has("b") && !has("a") && !has("x"), "{token}");
        lists.push((project, second, agents, done));
    }
    // Something that nobody waits for changes nothing here.
    plan.also("p", "new", false).await;
    for (project, second, ..) in &lists {
        assert!(!says(&plan.list(OWNER, *project, second.clone()).await));
    }

    // One waits no more and another one begins to. It is on none of the pages, and as many wait.
    plan.approve().await;
    plan.also("p", "0", true).await;
    for (project, mut later, agents, done) in lists {
        while !later["page_token"].is_null() {
            let page = plan.list(OWNER, project, later.clone()).await;
            assert!(says(&page), "{page}");
            assert_eq!(page["waiting"], 2);
            let lines = page["result"].as_array().unwrap();
            assert!(!lines.iter().any(|one| one["plan"] == "0"), "{page}");
            later["page_token"] = page["next_page_token"].clone();
        }
        // For the agent nothing waits here, and among the done ones neither.
        assert!(!says(&plan.list(AGENT, project, agents).await));
        assert!(!says(&plan.list(OWNER, project, done).await));
        let (_, again) = first(OWNER, project, size.clone()).await;
        let again = again["result"].as_array().unwrap().iter();
        let again: Vec<&Value> = again.map(|one| &one["plan"]).collect();
        assert_eq!(again, ["0", "a", "b"]);
    }

    // Other plans wait for them too when a right is taken or given between two pages.
    for (name, whom, waiting) in [("revoke", "from", 0), ("grant", "to", 2)] {
        let mut lists = Vec::new();
        for project in [None, Some("p")] {
            lists.push((project, first(OWNER, project, size.clone()).await.0));
        }
        let mut args = json!({ "can": ["approve"] });
        args[whom] = json!("page");
        plan.world.own(name, Some("p"), args).await;
        for (project, second) in lists {
            let page = plan.list(OWNER, project, second).await;
            assert!(says(&page), "{name}: {page}");
            assert_eq!(page["waiting"], waiting, "{name}: {page}");
        }
    }
}

/// Those that are dropped come in pages of their own, and a token only fits its ask.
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
        let got = plan.pages(OWNER, None, done.clone()).await;
        assert_eq!(got, ["p/a", "p/b", "p/c", "q/a", "q/b"], "{size} on a page");
        assert_eq!(plan.pages(OWNER, Some("q"), done).await, ["q/a", "q/b"]);
    }
    assert_eq!(plan.pages(OWNER, None, json!({})).await, ["p/x"]);
    let done = json!({ "done": true, "page_size": 1 });
    let page = plan.list(OWNER, None, done).await;
    assert_eq!(page["waiting"], 1, "also what isn't on it");
    let token = page["next_page_token"].as_str().unwrap();
    let half = &token[..token.len() - 2];
    for (project, args) in [
        (None, json!({ "page_token": token })),
        (Some("p"), json!({ "done": true, "page_token": token })),
        (None, json!({ "done": true, "page_token": half })),
        (None, json!({ "done": true, "page_token": "x" })),
        (None, json!({ "done": true, "page_token": "é5" })),
        (None, json!({ "done": true, "page_token": "{}" })),
    ] {
        let why = plan.list(OWNER, project, args.clone()).await["why"].clone();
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
        let got = plan.list(OWNER, None, args.clone()).await;
        assert_eq!(got["ok"], false, "{args}: {got}");
    }
}

/// Each saved line with what `read` and `todo` work out from the whole plan, for all plans of the project. It gives the
/// lines, or says which one is wrong.
async fn compared<S: Store>(
    store: &impl Store,
    plan: &Plan<S>,
) -> Result<BTreeMap<String, Line>, String> {
    let all = plan.ok(OWNER, "todo", json!({})).await;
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
    let plans = all["stages"].as_object().unwrap();
    let unreadable = all["unreadable"].as_array().into_iter().flatten();
    let unreadable: Vec<&str> = unreadable.map(|name| name.as_str().unwrap()).collect();
    let mut names: Vec<&str> = plans.keys().map(String::as_str).collect();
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
    for name in plans.keys() {
        let ask =
            json!({ "v": VERSION, "id": "whole", "do": "read", "project": "p", "plan": name });
        let one = plan.world.core.ask(PAGE, "", ask).await["result"].clone();
        let (line, stage) = (&lines[name], &one["stage"]);
        let of = |todo: &BTreeMap<String, Value>| -> Vec<Value> {
            let what = todo.get(name).and_then(Value::as_array);
            what.cloned().unwrap_or_default()
        };
        let asks = |items: &[Value]| -> Vec<Value> {
            let asks = items.iter().filter(|one| one.get("line").is_some());
            asks.cloned().collect()
        };
        let many = |of: &Value| json!(of.as_array().map_or(0, Vec::len));
        let mut should = BTreeMap::from([
            ("title", one["plan"]["title"].clone()),
            ("stage", stage.clone()),
            ("has", one["has"].clone()),
            ("steps", many(&one["plan"]["steps"])),
            // No agent can say so yet: that comes with `report`.
            ("accepted", json!(0)),
            ("bugs", many(&one["bugs"])),
        ]);
        let mut is_open = false;
        // Of a dropped one `todo` says nothing.
        if stage != "dropped" {
            let items = of(&owners);
            let waits = asks(&items);
            let words = waits
                .first()
                .map(|first| start(first["words"].as_str().unwrap()));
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
pub async fn a_line_says_what_read_and_todo_say<H: Harness>(h: &H) {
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
    type Store = Watched<S>;
    async fn open(&self) -> Result<Self::Store, String> {
        Ok(Watched(self.0.clone(), Arc::default()))
    }
    async fn spoil(&self, _: &Place) -> Result<(), String> {
        Err("it stays open".into())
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
    /// So many lines more of a start the store takes, when somebody says it. The save that goes past it is refused, all of it.
    /// At `SECOND` another Blueprint saves one of the plans first, and then it takes all.
    takes: Mutex<Option<usize>>,
}
const SECOND: usize = usize::MAX;
impl Watch {
    fn comes_second(&self) -> bool {
        let mut takes = self.takes.lock().unwrap();
        takes.take_if(|takes| *takes == SECOND).is_some()
    }
    fn takes(&self, many: usize) -> bool {
        let mut takes = self.takes.lock().unwrap();
        let left = takes.map(|most| most.checked_sub(many));
        *takes = left.unwrap_or_default().or(*takes);
        left != Some(None)
    }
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
    ) -> Result<Vec<(Place, Version)>, Refused> {
        self.0.unlined(made_by, after, most).await
    }
    async fn line(&self, lines: Vec<(Place, u64, Line)>) -> Result<(), Refused> {
        if self.1.comes_second() {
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
        match self.1.takes(lines.len()) {
            true => self.0.line(lines).await,
            false => Err(Refused::Busy("it is away".into())),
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
        for project in [None, Some("p")] {
            let got = plan.list(OWNER, project, args.clone()).await;
            assert_eq!(got["ok"], true, "{got}");
        }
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
    let (got, ()) = tokio::join!(plan.list(OWNER, None, json!({})), taken);
    assert_eq!(
        (got["ok"].as_bool(), &got["waiting"]),
        (Some(true), &json!(1)),
        "{got}"
    );
    assert!(
        !got.to_string().contains("secret") && got["projects"].get("q").is_none(),
        "{got}"
    );
    // And all of its rights in the one project that it asks for.
    watch.holds.store(1, Ordering::SeqCst);
    let taken = async {
        watch.begins.notified().await;
        plan.world
            .own("revoke", Some("p"), json!({ "from": "page" }))
            .await;
        watch.ends.notify_one();
    };
    let (got, ()) = tokio::join!(plan.list(OWNER, Some("p"), json!({})), taken);
    assert_eq!(got["why"]["code"], "project_unknown", "{got}");

    for project in [None, Some("p")] {
        watch.holds.store(1, Ordering::SeqCst);
        let began = Instant::now();
        let got = plan.list((CLI, "w1"), project, json!({})).await;
        let took = began.elapsed();
        assert_eq!(got["why"]["code"], "store_busy", "{got}");
        assert!(took <= Duration::from_secs(10), "{project:?}: {took:?}");
    }
    let next = plan.list((CLI, "w1"), None, json!({})).await;
    assert_eq!(next["ok"], true, "the next one isn't held up: {next}");
}

/// Two plans of one project can't be read, one that broke in the store and one with a field that nobody knows. What the other
/// project gets stays the same, to the word.
pub async fn a_broken_plan_touches_no_other_project<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    also_in(&plan.world, "q").await;
    for name in ["bad", "fine"] {
        plan.also("q", name, true).await;
    }
    let all = async |plan: &Plan<H::Store>| {
        let mut got = Vec::new();
        for name in ["list", "todo", "read"] {
            got.push(plan.ok(OWNER, name, json!({})).await);
        }
        let list = plan.list(OWNER, None, json!({})).await;
        assert_eq!(list["ok"], true, "{list}");
        let mine = |line: &&Value| line["project"] == "p";
        got.push(
            list["result"]
                .as_array()
                .unwrap()
                .iter()
                .filter(mine)
                .cloned()
                .collect(),
        );
        got.push(list["projects"]["p"].clone());
        for one in &mut got {
            one.as_object_mut().and_then(|one| one.remove("id"));
            // Nobody was heard since the start, and each start has its own time.
            for at in ["/agent", "/result/0/agent", "/0/agent"] {
                let agent = one.pointer_mut(at).and_then(Value::as_object_mut);
                agent.and_then(|agent| agent.remove("since"));
            }
        }
        got
    };
    // Compared after a start, because the other one is too.
    let plan = plan.again(h, async {}).await;
    let before = all(&plan).await;
    assert_eq!(before[3].as_array().map(Vec::len), Some(1), "{before:?}");

    let breaks = async {
        let place = |key: &str| Place {
            kind: "plan",
            project: "q".into(),
            key: key.into(),
        };
        let store = open(h).await;
        let fine = store.get(&place("fine"), None).await.unwrap().unwrap();
        let mut value = fine.value.unwrap();
        value["plan"]["id"] = json!("unknown");
        value["nobody knows it"] = json!(1);
        let done = Done {
            who: "another/".into(),
            id: "unknown".into(),
            mark: String::new(),
            answer: json!({}),
        };
        store
            .add(done, vec![(place("unknown"), 0, value).into()])
            .await
            .unwrap();
        drop(store);
        h.spoil(&place("bad")).await.expect("it is spoiled");
    };
    let plan = plan.again(h, breaks).await;
    let made = plan.world.core.make_lines(|_| ()).await;
    made.expect("a plan that can't be read has a line too");
    assert_eq!(all(&plan).await, before);

    let list = plan.list(OWNER, None, json!({})).await;
    let theirs = list["result"].as_array().unwrap().iter();
    let theirs: BTreeMap<&str, bool> = theirs
        .filter(|line| line["project"] == "q")
        .map(|line| (line["plan"].as_str().unwrap(), line["unreadable"] == true))
        .collect();
    assert!(theirs["unknown"], "{list}");
    assert!(!theirs["fine"], "{list}");
    let ask = json!({ "v": VERSION, "id": "q", "do": "todo", "project": "q" });
    let todo = plan.world.core.ask(OWNER.0, OWNER.1, ask).await;
    assert_eq!(todo["unreadable"], json!(["bad", "unknown"]), "{todo}");
    assert_eq!(todo["result"][0]["plan"], "fine", "{todo}");
}

/// Plans whose line is missing, or was made by other code, get theirs at a start, all or none. Then nothing is left to make,
/// until the code that makes them is another one.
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
    // It takes all but the last one. A start that saves them in parts has some of them in by then.
    *watch.takes.lock().unwrap() = Some(ALL - 1);
    let ends = opens().await.make_lines(|_| ()).await;
    assert!(ends.is_err(), "the store refused them");
    assert_eq!(
        lines(Which::Open).await,
        1,
        "only the one that was saved with its line"
    );

    // Another Blueprint is there and saves one of them, with its line. The start makes the others.
    *watch.takes.lock().unwrap() = Some(SECOND);
    let core = opens().await;
    let told = Mutex::new(Vec::new());
    let ends = core.make_lines(|many| told.lock().unwrap().push(many));
    ends.await.expect("the store takes them all");
    assert_eq!(*told.lock().unwrap(), [ALL, ALL - 1]);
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
    let names: Vec<&Value> = got["result"]
        .as_array()
        .unwrap()
        .iter()
        .map(|one| &one["plan"])
        .collect();
    assert_eq!(names, ["gone"]);
    let open = store.lines(&p, Which::Open).await.unwrap();
    let meanwhile = |one: &&Lined| one.line.short["title"] == "saved meanwhile";
    assert_eq!(open.iter().filter(meanwhile).count(), 1);
    let unknown = open.iter().find(|one| one.key == "unknown");
    assert!(
        unknown.is_some_and(|one| one.line.short.is_null()),
        "it can't be read"
    );
    let now = watch.whole.load(Ordering::SeqCst);
    assert_eq!(now, whole, "the list read a whole plan");
    drop(plan);
}
