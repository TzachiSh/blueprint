//! One part of a plan by its place, as contract/trial/story.py tells it. It speaks only by asks.

use crate::{
    answering::done,
    passes::Harness,
    planning::{AGENT, OWNER, Plan, decision, line},
};
use blueprint_core::ports::Store;
use serde_json::{Value, json};

const D: &str = "decisions/d";
const P: &str = "contract/new-one/p";

impl<S: Store> Plan<S> {
    async fn part(&self, place: &str) -> Value {
        let answer = self.ok(AGENT, "read", json!({ "part": place })).await;
        assert!(answer["agent"].is_object(), "{answer}");
        assert_eq!(answer["result"]["part"], place, "{answer}");
        answer["result"].clone()
    }

    async fn no_part(&self, place: &str) -> Value {
        let answer = self.refused(AGENT, "read", json!({ "part": place })).await;
        assert_eq!(answer["why"]["field"], "args/part", "{answer}");
        answer["why"].clone()
    }

    async fn mark_of(&self, place: &str) -> Value {
        self.see().await["marks"][place].clone()
    }

    async fn approve_now(&self) {
        let saw = self.see().await["view"].clone();
        self.ok(OWNER, "approve", json!({ "saw": saw })).await;
    }

    async fn on_step(&self, step: &str, state: &str) {
        let rev = self.see().await["rev"].clone();
        let args = json!({ "rev": rev, "step": step, "state": state, "text": "x" });
        self.ok(AGENT, "report", args).await;
    }
}

/// The places around a part.
fn around(part: &Value) -> Vec<&str> {
    let mut all: Vec<&str> = part["around"]
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    all.sort_unstable();
    all
}

fn words(part: &Value) -> Vec<&str> {
    let lines = part["lines"].as_array().unwrap().iter();
    lines.map(|one| one["words"].as_str().unwrap()).collect()
}

/// Each kind of part, with what it needs to be understood, beside the whole plan.
pub async fn one_part_of_a_plan<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let see = plan.see().await;
    let of = |field: &str, key: &str| {
        let mut all = see["plan"][field].as_array().unwrap().iter();
        all.find(|one| one["key"] == key).unwrap().clone()
    };
    let part = plan.part(D).await;
    assert_eq!(part["is"], of("decisions", "d"));
    assert_eq!(part["around"], json!({ P: of("contract", "new-one/p") }));
    assert_eq!(part["saw"], see["marks"][D]);
    for (name, is) in [("project", json!("p")), ("plan", json!("x"))] {
        assert_eq!(part[name], is, "{part}");
    }
    for name in ["title", "why"] {
        assert_eq!(part[name], see["plan"][name], "{part}");
    }
    assert_eq!([&part["rev"], &part["stage"]], [&see["rev"], &see["stage"]]);
    assert!(part["gone"].is_null() && words(&part).is_empty(), "{part}");

    let part = plan.part(P).await;
    assert_eq!(around(&part), [D, "steps/s2", "things/new-one"]);
    assert!(part["was"].is_null(), "{part}");
    let part = plan.part("steps/s2").await;
    assert_eq!(around(&part), [P, "steps/s1"]);
    for name in ["saw", "reports", "told"] {
        assert!(part[name].is_null(), "{name}: {part}");
    }
    assert_eq!(plan.part("why").await["is"], see["plan"]["why"]);

    // The words on it that are open, and on a line all that was said there.
    for (on, what) in [(D, "why?"), ("line/1", "and how?")] {
        plan.ok(OWNER, "say", json!({ "on": on, "words": what }))
            .await;
    }
    assert_eq!(words(&plan.part(D).await), ["why?"]);
    let part = plan.part("line/1").await;
    assert_eq!(part["is"]["words"], "why?");
    assert_eq!((words(&part), around(&part)), (vec!["and how?"], vec![D]));
    let handled = json!([done(&json!(1), "so"), done(&json!(2), "so")]);
    plan.ok(AGENT, "send", json!({ "rev": 1, "handled": handled }))
        .await;
    assert!(words(&plan.part(D).await).is_empty());

    plan.approve_now().await;
    for (step, state) in [("s1", "built"), ("s1", "accepted"), ("s2", "started")] {
        plan.on_step(step, state).await;
    }
    let part = plan.part("steps/s2").await;
    assert_eq!(part["reports"], json!({ "steps/s1": "accepted" }));
    assert_eq!(part["told"].as_array().unwrap().len(), 1);
    assert_eq!(part["told"][0]["state"], "started");

    // Changed since the approval, and something to set up before and after the owner said that it is there.
    let rev = plan.see().await["rev"].clone();
    let set = json!({ P: line("other", "s2"), "setup/mail": { "what": "a" } });
    plan.ok(AGENT, "write", json!({ "rev": rev, "set": set }))
        .await;
    let part = plan.part(P).await;
    assert_eq!(part["is"]["says"], "other");
    assert_eq!(part["was"], of("contract", "new-one/p"));
    assert_eq!(plan.part("setup/mail").await["ready"], false);
    let saw = plan.mark_of("setup/mail").await;
    let ready = json!({ "on": "setup/mail", "ready": true, "saw": saw });
    plan.ok(OWNER, "say", ready).await;
    assert_eq!(plan.part("setup/mail").await["ready"], true);
}

/// It can be read until the next approval. One that never was is refused, and the refusal repeats nothing of it.
pub async fn a_part_that_was_taken_out<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    plan.approve_now().await;
    let e = json!({ "rev": plan.see().await["rev"], "set": { "decisions/e": decision(json!("a"), json!("b")) } });
    plan.ok(AGENT, "write", e).await;
    let step = plan.part("steps/s2").await["is"].clone();
    let out = json!({ "rev": plan.see().await["rev"], "set": { P: line("p", "s1") }, "remove": [D, "decisions/e", "steps/s2"] });
    plan.ok(AGENT, "write", out).await;
    for key in ["d", "e"] {
        let part = plan.part(&format!("decisions/{key}")).await;
        let was = json!({ "key": key, "decided": "a" });
        assert_eq!([&part["gone"], &part["is"]], [&json!(true), &was]);
        assert!(part["saw"].is_null() && around(&part).is_empty(), "{part}");
    }
    let part = plan.part("steps/s2").await;
    assert_eq!([&part["gone"], &part["is"]], [&json!(true), &step]);
    let rev = plan.see().await["rev"].clone();
    plan.ok(AGENT, "send", json!({ "rev": rev })).await;
    plan.approve_now().await;
    let never = [
        (D, "decisions"),
        ("steps/s2", "steps"),
        ("setup/hunter2", "setup"),
        ("line/999", "line"),
    ];
    for (place, kind) in never {
        let why = plan.no_part(place).await;
        assert_eq!(why["code"], "part_unknown", "{why}");
        assert_eq!(why["details"], json!({ "kind": kind }));
        assert!(!why.to_string().contains("hunter2"), "{why}");
    }
    for place in ["foo/bar", "plan", "line/0", "id", "decisions", "contract/x"] {
        let why = plan.no_part(place).await;
        assert_eq!(why["code"], "wrong_pattern", "{place}: {why}");
    }
}
