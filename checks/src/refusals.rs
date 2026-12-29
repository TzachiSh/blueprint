//! A refusal says all that can be known at once, so that a repair takes one round.
//! It says what is wrong, and repeats nothing that somebody wrote.

use crate::{
    passes::Harness,
    planning::{AGENT, OWNER, Plan, decision, full, line, step},
    way_in::seal,
};
use blueprint_core::{VERSION, ports::Store};
use serde_json::{Value, json};
use std::time::{Duration, Instant};

/// The text of a refusal, which has these parts in it.
fn has(why: &Value, parts: &[&str]) {
    let says = why["says"].as_str().unwrap_or_default();
    for part in parts {
        assert!(says.contains(part), "{part:?} isn't in {why}");
    }
}

/// Of several faults each of these is one by itself, and not only a part of another one: `title:` is in `steps/s1/title:`.
pub(crate) fn has_each(why: &Value, begins: &[&str]) {
    let says = why["says"].as_str().unwrap_or_default();
    for begin in begins {
        let is_there = says.split("; ").any(|fault| fault.starts_with(begin));
        assert!(is_there, "no fault begins with {begin:?} in {why}");
    }
}

/// A plan of the owner's words and the agent's mistakes: the plan doesn't hang together, and a line is open.
async fn broken<S: Store>(plan: &Plan<S>) {
    let words = json!({ "on": "contract/new-one/p", "words": "hunter2" });
    plan.ok(OWNER, "say", words).await;
    let mut settles = decision(json!("a"), json!("b"));
    settles["settles"] = json!(["new-one/zz"]);
    let set = json!({ "decisions/d": settles, "contract/new-one/p": line("p", "s9") });
    let write = json!({ "rev": 1, "set": set, "remove": ["build"] });
    plan.ok(AGENT, "write", write).await;
}

pub async fn send_names_the_plan_and_the_lines_at_once<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    broken(&plan).await;
    let before = plan.see().await;
    let handled = json!([{ "n": 8, "did": "done", "how": "hunter2" }]);
    let send = json!({ "rev": 2, "handled": handled });
    let why = plan.no(AGENT, "send", send).await;
    let all = [
        "build is missing",
        "new-one/p is kept by s9, which isn't there",
        "decisions/d settles new-one/zz, which isn't in the contract",
        "line 8 isn't open",
        "not handled yet: 1",
    ];
    has(&why, &all);
    // Where nothing is missing, it doesn't say so.
    assert!(!why.to_string().contains("missing:"), "{why}");
    assert!(!why.to_string().contains("hunter2"), "{why}");
    assert_eq!(plan.see().await, before, "a refused ask changed something");
    // One fault alone is only itself.
    let handled = json!([{ "n": 1, "did": "not", "how": "x" }]);
    let set = json!({ "build": "b", "contract/new-one/p": line("p", "s2") });
    plan.ok(AGENT, "write", json!({ "rev": 2, "set": set }))
        .await;
    let send = json!({ "rev": 3, "handled": handled });
    let why = plan.no(AGENT, "send", send).await;
    let says = "decisions/d settles new-one/zz, which isn't in the contract";
    assert_eq!(
        (&why["field"], &why["says"]),
        (&json!("plan"), &json!(says))
    );
}

pub async fn every_wrong_place_of_the_shape_is_named<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let handled = json!([
        { "n": "hunter2", "did": "done", "how": "x" },
        { "n": 1, "did": "hunter2", "how": "x" },
        { "n": 1, "did": "done", "one": 1, "two": 2 },
    ]);
    let send = json!({ "rev": 1, "handled": handled });
    let why = plan.no(AGENT, "send", send).await;
    let all = ["0/n:", "1/did:", "2/how:", "2/one:", "2/two:"].map(|at| format!("handled/{at}"));
    has(&why, &all.each_ref().map(String::as_str));
    assert_eq!(why["field"], "args/handled/0/n", "{why}");
    assert!(!why.to_string().contains("hunter2"), "{why}");
    // A key that is written wrong isn't repeated, also not in the place of what is wrong under it.
    let found = json!({ "Hunter2 Secret": { "name": 1 }, "good": { "name": 1 } });
    let why = plan.no(AGENT, "report", json!({ "found": found })).await;
    has(&why, &["args/found:", "args/found/good/name:"]);
    let text = why.to_string().to_lowercase();
    assert!(!text.contains("hunter2"), "{why}");
}

/// The values stand in the schemas, so a new one is looked for here too.
pub async fn all_allowed_values_are_named<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let of = |schema: &str, at: &str| {
        let schema: Value = serde_json::from_str(schema).expect("a schema");
        let all = schema.pointer(at).and_then(Value::as_array);
        let all = all.unwrap_or_else(|| panic!("no values at {at}"));
        all.iter().map(Value::to_string).collect::<Vec<_>>()
    };
    let form = |at: &str| of(blueprint_contract::PLAN, &format!("/properties/{at}/enum"));
    let asks = |at: &str| of(blueprint_contract::ASKS, &format!("/$defs/{at}/enum"));
    let thing = json!({ "name": "n", "label": "x", "about": "a", "state": "x", "uses": [] });
    let mut weight = decision(json!("a"), json!("b"));
    weight["weight"] = json!("x");
    let set = json!({ "things/t": thing, "decisions/d": weight });
    let report = json!({ "rev": 1, "step": "s1", "state": "x", "text": "t" });
    let handled = json!({ "rev": 1, "handled": [{ "n": 1, "did": "x", "how": "x" }] });
    let write = json!({ "rev": 1, "set": set });
    for (name, args, values) in [
        ("write", &write, form("things/items/properties/state")),
        ("write", &write, form("things/items/properties/label")),
        ("write", &write, form("decisions/items/properties/weight")),
        (
            "send",
            &handled,
            asks("Send/properties/args/properties/handled/items/properties/did"),
        ),
        (
            "report",
            &report,
            asks("Report/properties/args/oneOf/0/properties/state"),
        ),
    ] {
        let why = plan.no(AGENT, name, args.clone()).await;
        let values: Vec<&str> = values.iter().map(String::as_str).collect();
        has(&why, &values);
    }
    let grant = json!({ "v": VERSION, "id": "g", "do": "grant", "project": "p", "args": { "to": "new", "can": ["x"] } });
    let world = &plan.world;
    let why = world.core.ask(&world.owner, "", grant).await["why"].clone();
    let values = asks("Capability");
    has(&why, &values.iter().map(String::as_str).collect::<Vec<_>>());
}

/// A place that can't be written or taken out, a secret and a circle stand beside what doesn't fit the form.
/// Of a secret only its place is named.
pub async fn write_names_all_its_faults_at_once<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let before = plan.see().await;
    let setting = |name: &str| {
        let mut line = line("p", "s1");
        line["setting"] = json!({ "name": name, "type": "a text", "default": "hunter2" });
        line
    };
    let mut secret = setting("KEY");
    secret["setting"]["secret"] = json!(true);
    let set = json!({
        "no/where": "hunter2",
        "steps/s1": step(&["s2"]),
        "steps/s3": { "words": "hunter2" },
        "title": ["hunter2"],
        "contract/new-one/a": setting("DB_PASSWORD"),
        "contract/new-one/b": secret,
    });
    let write = json!({ "rev": 1, "set": set, "remove": ["steps/s9"] });
    let why = plan.no(AGENT, "write", write).await;
    let all = [
        "no/where: not yours to set",
        "steps/s9: can't be removed",
        "steps/s3/title: it is missing",
        "title: ",
        "contract/new-one/a: it sounds like a password or a key",
        "contract/new-one/b: a secret has only its name and type",
        "steps: a circle: s1 > s2 > s1",
    ];
    has_each(&why, &all);
    assert!(!why.to_string().contains("hunter2"), "{why}");
    assert_eq!(plan.see().await, before, "a refused ask changed something");
}

/// An ask with thousands of faults gets a short answer, and hears how many more there are.
pub async fn thousands_of_faults_give_a_short_answer<H: Harness>(h: &H) {
    let short = |what: &str, why: &Value| {
        let long = why.to_string().len();
        assert!(long < 20_000, "{what}: {long} characters");
        has(why, &["and 1980 more"]);
    };
    let plan = Plan::new(h).await;
    let many = 2000;
    let steps = |one: Value| {
        let all = (0..many).map(|i| (format!("steps/m{i}"), one.clone()));
        let mut set = full();
        set.extend(all);
        set
    };
    let places = (0..many).map(|i| (format!("no/{i}"), json!(1)));
    let handled = |n: &dyn Fn(usize) -> Value| {
        let one = |i| json!({ "n": n(i), "did": "done", "how": "x" });
        json!({ "rev": 1, "handled": (0..many).map(one).collect::<Vec<_>>() })
    };
    let unknown = (0..many).map(|i| (format!("u{i}"), json!(1)));
    let mut unknown: Value = unknown.collect();
    unknown["rev"] = json!(1);
    let sound = json!({ "rev": 0, "set": full() });
    plan.ok(AGENT, "write", sound).await;
    for (what, name, args) in [
        (
            "form",
            "write",
            json!({ "rev": 1, "set": steps(json!({})) }),
        ),
        (
            "places",
            "write",
            json!({ "rev": 1, "set": places.collect::<Value>() }),
        ),
        ("fields", "send", unknown),
        ("shape", "send", handled(&|_| json!("x"))),
        ("lines", "send", handled(&|_| json!(9))),
        // Each one twice, so that two kinds of faults take turns.
        ("lines in turn", "send", handled(&|i| json!(9 + i / 2))),
    ] {
        short(what, &plan.no(AGENT, name, args).await);
    }
    // Each of these steps keeps no line of the contract.
    let loose = json!({ "rev": 1, "set": steps(step(&[])) });
    plan.ok(AGENT, "write", loose).await;
    let why = plan.no(AGENT, "send", json!({ "rev": 2 })).await;
    short("plan", &why);
}

/// Many keys that are written wrong take no longer than as many good ones. With the square of their number it was 14 s
/// for a whole ask of them.
pub async fn many_bad_keys_are_refused_at_once<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    for (field, of) in [("found", "B"), ("noticed", "B/")] {
        let keys = (0..60_000).map(|i| (format!("{of}{i}"), json!(1)));
        let mut args = json!({ field: keys.collect::<Value>() });
        if field == "noticed" {
            args["rev"] = json!(1);
        }
        let begin = Instant::now();
        let why = plan.no(AGENT, "report", args).await;
        let took = begin.elapsed();
        has(&why, &["and 59980 more"]);
        assert!(took < Duration::from_secs(30), "{field}: {took:?}");
        println!("{field}: {took:?}");
    }
}

/// What is open is named by its own words for the owner, and by its number for a program. The facts are the same.
pub async fn the_owner_reads_what_is_open_in_words<H: Harness>(h: &H) {
    let mut plan = Plan::sent(h).await;
    let owner = plan.world.owner.clone();
    plan.world.core.knows(OWNER.0, AGENT.0, &owner);
    let long = format!("Who sees it? {}", "x".repeat(300));
    for words in ["May a guest see it?", &long] {
        plan.ok(OWNER, "say", json!({ "on": "plan", "words": words }))
            .await;
    }
    const OTHER: (&str, &str) = ("the key of another program", "");
    let may = json!({ "to": "other", "can": ["read", "approve"], "key": seal(OTHER.0) });
    plan.world.own("grant", Some("p"), may).await;
    let saw = plan.see().await["view"].clone();
    let approve = json!({ "saw": saw });
    let page = plan.no(OWNER, "approve", approve.clone()).await;
    has(&page, &["\"May a guest see it?\" and \"Who sees it? xxx"]);
    assert!(page["says"].as_str().unwrap().len() < 200, "{page}");
    let other = plan.no(OTHER, "approve", approve).await;
    assert_eq!(other["says"], "still open: line 1, 2");
    for why in [&page, &other] {
        assert_eq!(why["code"], "still_open");
        let open = &why["details"]["open"];
        assert_eq!(
            open[0],
            json!({ "line": 1, "about": "May a guest see it?" })
        );
        assert_eq!(open[1]["line"], 2);
    }
    assert_ne!(page["instead"], other["instead"]);
}

/// The facts of an error never repeat what somebody wrote into the ask that is refused.
pub async fn the_facts_repeat_nothing_of_the_ask<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let ask = json!({ "v": "hunter2", "id": "f", "do": "list" });
    let mut all = vec![plan.world.core.ask(OWNER.0, "", ask).await["why"].clone()];
    let twice = json!([{ "n": 77, "did": "done", "how": "hunter2" }, { "n": 77, "did": "done", "how": "x" }]);
    let set = json!({ "title": 5, "hunter2/x": 1, "steps/hunter2": step(&["hunter2"]) });
    for (name, args) in [
        ("write", json!({ "rev": 1, "set": set })),
        ("write", json!({ "rev": 99, "set": { "title": "hunter2" } })),
        (
            "write",
            json!({ "rev": 1, "set": { "steps/hunter2": step(&["hunter2"]) } }),
        ),
        ("send", json!({ "rev": 1, "handled": twice })),
    ] {
        all.push(plan.no(AGENT, name, args).await);
    }
    assert_eq!(all[2]["details"], json!({ "newest": 1 }), "{all:?}");
    for why in all {
        let facts = why["details"].to_string();
        assert!(!facts.contains("hunter2") && !facts.contains("77"), "{why}");
    }
}
