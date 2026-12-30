//! The stories of a build, step by step, as contract/trial/story.py tells them. They speak only by asks.
//! The end of a build, what was tried and noticed, comes with #10.

use crate::{
    answering::done,
    passes::Harness,
    planning::{AGENT, ANOTHER, OWNER, Plan, line, step},
    way_in::{Quiet, open},
};
use blueprint_core::{Core, Parts, ports::Store};
use serde_json::{Value, json};

const STUCK: &str = "line/1";

impl<S: Store> Plan<S> {
    /// A report on a step of the newest version, with more fields.
    async fn told(&self, step: &str, state: &str, more: Value) -> Value {
        let rev = self.see().await["rev"].clone();
        let mut args = json!({ "rev": rev, "step": step, "state": state, "text": "x" });
        args.as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        self.ask(AGENT, "report", args).await
    }

    async fn report(&self, step: &str, state: &str, more: Value) {
        let answer = self.told(step, state, more).await;
        assert_eq!(answer["ok"], true, "{step} {state}: {answer}");
    }

    async fn stands(&self, step: &str, state: &str) {
        self.report(step, state, json!({})).await;
    }

    async fn accept(&self, step: &str) {
        self.stands(step, "built").await;
        self.stands(step, "accepted").await;
    }

    async fn cant(&self, step: &str, state: &str, more: Value, code: &str) -> Value {
        let why = self.told(step, state, more).await["why"].clone();
        assert_eq!(why["code"], code, "{step} {state}: {why}");
        why
    }

    /// What the owner says there, and where the plan stands after it, as the answer tells and as `read` does.
    async fn answer(&self, on: &str, words: &str) -> Value {
        let say = json!({ "on": on, "words": words });
        let answer = self.ok(OWNER, "say", say).await;
        assert_eq!(answer["stage"], self.see().await["stage"], "{answer}");
        answer["stage"].clone()
    }

    async fn stop(&self) {
        let stop = json!({ "on": "plan", "stop": true });
        let answer = self.ok(OWNER, "say", stop).await;
        assert_eq!(answer["stage"], "with the owner", "{answer}");
    }

    /// The step stands like this in `todo`, and nothing else does.
    async fn waits(&self, what: Value) {
        let mut all = what;
        all["rev"] = self.see().await["rev"].clone();
        assert_eq!(self.todo(AGENT).await, json!([all]));
    }
}

/// Built, reviewed, accepted, and only then the next one. A plan with all steps accepted has nothing to do before #10.
pub async fn step_is_reviewed_before_the_next<H: Harness>(h: &H) {
    let plan = Plan::approved(h).await;
    plan.waits(json!({ "build": ["s1"] })).await;
    let why = plan.cant("s2", "built", json!({}), "steps_before").await;
    assert_eq!(why["details"], json!({ "steps": "s1" }));
    plan.cant("s1", "accepted", json!({}), "not_built").await;
    plan.cant("s1", "back", json!({}), "not_built").await;
    plan.cant("s3", "built", json!({}), "step_unknown").await;
    let change = json!({ "change": "https://example.com/1" });
    plan.report("s1", "built", change).await;
    plan.waits(json!({ "have another agent review": ["s1"] }))
        .await;
    let see = plan.see().await;
    assert_eq!(see["told"][0]["change"], "https://example.com/1");
    assert_eq!(see["told"][0]["by"], "cli/w1");
    assert_eq!(see["reports"], json!({ "steps/s1": "built" }));
    plan.cant("s2", "built", json!({}), "steps_before").await;
    plan.stands("s1", "back").await;
    plan.waits(json!({ "build": ["s1"] })).await;
    assert_eq!(plan.todo(OWNER).await, Value::Null);
    plan.report("s1", "built", json!({ "cause": "y" })).await;
    plan.stands("s1", "accepted").await;
    plan.waits(json!({ "build": ["s2"], "accepted": ["s1"] }))
        .await;
    // Only the window that has the plan.
    let report = json!({ "rev": 2, "step": "s2", "state": "built", "text": "x" });
    let why = plan.no(ANOTHER, "report", report).await;
    assert_eq!(why["code"], "other_window", "{why}");
    plan.accept("s2").await;
    assert_eq!(plan.todo(AGENT).await, Value::Null);
    let listed = plan.ok(OWNER, "list", json!({})).await["result"][0].clone();
    assert_eq!(
        (&listed["steps"], &listed["accepted"]),
        (&json!(2), &json!(2))
    );
    // One that was accepted and turns out wrong.
    plan.stands("s1", "back").await;
    plan.waits(json!({ "build": ["s1"], "accepted": ["s2"] }))
        .await;
    let why = plan
        .no(AGENT, "report", json!({ "rev": 2, "noticed": {} }))
        .await;
    assert_eq!(why["code"], "not_built_yet", "{why}");
}

pub async fn a_step_that_came_back_says_why<H: Harness>(h: &H) {
    let plan = Plan::approved(h).await;
    let cause = json!({ "cause": "Two places say when a loan ends" });
    let none = || plan.cant("s2", "built", json!({}), "cause_missing");
    plan.stands("s1", "built").await;
    plan.stands("s1", "back").await;
    plan.cant("s1", "built", json!({}), "cause_missing").await;
    plan.cant("s1", "built", json!({ "cause": " " }), "empty")
        .await;
    plan.report("s1", "built", cause.clone()).await;
    let told = plan.see().await["told"][2].clone();
    assert_eq!(told["cause"], cause["cause"]);
    // Each time anew.
    plan.stands("s1", "back").await;
    plan.cant("s1", "built", json!({}), "cause_missing").await;
    plan.report("s1", "built", cause.clone()).await;
    plan.stands("s1", "accepted").await;
    plan.stands("s2", "built").await;
    plan.stands("s2", "back").await;
    // Neither a stop, nor another guess about the inside, nor an answer of the owner is a cause.
    plan.stop().await;
    plan.approve().await;
    none().await;
    let mut inside = step(&["s1"]);
    inside["inside"] = json!("otherwise");
    plan.write(json!({ "steps/s2": inside })).await;
    plan.send(&[]).await;
    plan.approve().await;
    none().await;
    plan.stands("s2", "stuck").await;
    plan.answer(STUCK, "go on").await;
    let why = plan
        .cant("s2", "built", json!({ "handled": [2] }), "cause_missing")
        .await;
    assert_eq!(why["field"], "cause");
    plan.stop().await;
    plan.send(&[done(&json!(2), "x")]).await;
    plan.approve().await;
    none().await;
    // With another line it is another step.
    plan.write(json!({ "contract/new-one/p": line("p, but otherwise", "s2") }))
        .await;
    plan.send(&[]).await;
    plan.approve().await;
    plan.stands("s2", "built").await;
}

/// It says that somebody works on it, and takes nothing away.
pub async fn a_step_that_was_started<H: Harness>(h: &H) {
    let plan = Plan::approved(h).await;
    let started = async || plan.see().await["started"].clone();
    plan.cant("s2", "started", json!({}), "steps_before").await;
    plan.stands("s1", "started").await;
    assert_eq!(started().await["s1"]["text"], "x");
    assert_eq!(plan.see().await["reports"], json!({}));
    plan.waits(json!({ "build": ["s1"] })).await;
    plan.stands("s1", "built").await;
    assert_eq!(started().await, json!({}));
    plan.stands("s1", "back").await;
    for _ in 0..2 {
        plan.stands("s1", "started").await;
        plan.waits(json!({ "build": ["s1"] })).await;
        plan.cant("s1", "built", json!({}), "cause_missing").await;
        assert_ne!(started().await, json!({}), "refused, so it still runs");
        plan.report("s1", "built", json!({ "cause": "y" })).await;
        plan.stands("s1", "back").await;
    }
    // Nobody works on it any more once the plan was opened, also not after the next approval.
    plan.stands("s1", "started").await;
    plan.stop().await;
    assert_eq!(started().await, json!({}));
    plan.approve().await;
    assert_eq!(started().await, json!({}));
    plan.cant("s1", "built", json!({}), "cause_missing").await;
}

/// The plan stays approved, and the agent goes on with what the owner said.
pub async fn stuck_and_an_answer<H: Harness>(h: &H) {
    let plan = Plan::approved(h).await;
    let cant = |state: &'static str, handled: Value, code: &'static str| {
        plan.cant("s1", state, json!({ "handled": handled }), code)
    };
    plan.stands("s1", "stuck").await;
    assert_eq!(plan.todo(OWNER).await[0]["words"], "stuck: x");
    plan.waits(json!({ "waits for the owner": ["s1"] })).await;
    for state in ["started", "built"] {
        plan.cant("s1", state, json!({}), "not_answered").await;
    }
    assert_eq!(plan.answer(STUCK, "the old one").await, "approved");
    let answer = |n: u64, words: &str| json!({ "line": n, "on": STUCK, "about": "steps/s1", "words": words });
    let build = json!({ "rev": 2, "build": ["s1"] });
    let todo = plan.todo(AGENT).await;
    assert_eq!(todo, json!([answer(2, "the old one"), build]));
    assert_eq!(plan.todo(OWNER).await, Value::Null);
    // A second sentence goes to the agent too, also once it began.
    plan.stands("s1", "started").await;
    let stage = plan.answer(STUCK, "and not the new one").await;
    assert_eq!(stage, "approved");
    plan.cant("s1", "built", json!({}), "answer_open").await;
    let why = cant("built", json!([2]), "answer_open").await;
    assert_eq!(why["details"], json!({ "lines": [3] }));
    cant("built", json!([2, 2]), "line_twice").await;
    cant("built", json!([1]), "line_not_open").await;
    cant("built", json!([2, 3, 4]), "line_not_open").await;
    cant("started", json!([2]), "started_handles_nothing").await;
    let both = json!({ "handled": [2, 3] });
    plan.report("s1", "built", both).await;
    plan.waits(json!({ "have another agent review": ["s1"] }))
        .await;
    let see = plan.see().await;
    for n in [1, 2] {
        let line = &see["lines"][n];
        let is = (&line["closed"], &line["did"], &line["how"]);
        assert_eq!(is, (&json!(true), &json!("done"), &json!("x")), "{line}");
    }
    let told = see["told"].as_array().unwrap().last().unwrap();
    assert_eq!(told["handled"], json!([2, 3]));
    // It is built. So these words came too late to be an answer, and `say` tells that they opened the plan.
    let stage = plan.answer(STUCK, "wait, another key").await;
    assert_eq!(stage, "with the owner");
    plan.send(&[done(&json!(4), "x")]).await;
    plan.approve().await;
    plan.waits(json!({ "have another agent review": ["s1"] }))
        .await;
}

/// It has to be approved, and nothing is built until then.
pub async fn an_answer_that_changes_the_plan<H: Harness>(h: &H) {
    let plan = Plan::approved(h).await;
    plan.stands("s1", "stuck").await;
    assert_eq!(plan.answer(STUCK, "delete them all").await, "approved");
    // It asks again before it handled the first answer.
    plan.stands("s1", "stuck").await;
    let first = json!({ "handled": [2] });
    plan.cant("s1", "built", first.clone(), "not_answered")
        .await;
    plan.take(&json!(3)).await;
    plan.write(json!({ "contract/new-one/m": line("all are deleted", "s1") }))
        .await;
    assert_eq!(plan.see().await["stage"], "writing");
    let why = plan.cant("s1", "built", first, "not_approved_now").await;
    assert_eq!(why["details"], json!({ "stage": "writing" }));
    let why = plan.no(AGENT, "send", json!({ "rev": 3 })).await;
    assert_eq!(why["code"], "not_handled", "{why}");
    plan.send(&[done(&json!(2), "x")]).await;
    plan.approve().await;
    plan.stands("s1", "built").await;
}

/// Anywhere else, of an approval before, or with the part turned off, words open the plan as they always did.
pub async fn only_an_answer_to_a_stuck_step_leaves_it_approved<H: Harness>(on: impl Fn(&str) -> H) {
    let plan = Plan::approved(&on("elsewhere")).await;
    plan.stands("s1", "stuck").await;
    assert_eq!(plan.answer("steps/s1", "hm").await, "with the owner");
    assert_eq!(plan.answer(STUCK, "the old one").await, "with the owner");
    let both = [2, 3].map(|n| done(&json!(n), "x"));
    plan.send(&both).await;
    plan.approve().await;
    let stage = plan.answer(STUCK, "that was before").await;
    assert_eq!(stage, "with the owner");

    let h = on("off");
    let mut plan = Plan::approved(&h).await;
    plan.stands("s1", "stuck").await;
    let mut parts = Parts::default();
    parts.on.stuck = false;
    let core = Core::open(open(&h).await, Quiet, parts).await;
    plan.world.core = core.expect("it starts").0;
    assert_eq!(plan.answer(STUCK, "the old one").await, "with the owner");
    plan.cant("s1", "built", json!({}), "not_approved_now")
        .await;
    plan.send(&[done(&json!(2), "x")]).await;
    plan.approve().await;
    plan.stands("s1", "built").await;
}

/// The owner answers in the moment in which the agent reports. Whichever comes first, no words get lost: they are
/// named by the report, or they are open.
pub async fn an_answer_while_the_step_is_reported<H: Harness>(on: impl Fn(&str) -> H) {
    for round in 0..8 {
        let plan = Plan::approved(&on(&round.to_string())).await;
        plan.stands("s1", "stuck").await;
        plan.answer(STUCK, "the old one").await;
        let say = json!({ "on": STUCK, "words": "no, the new one" });
        let args = json!({ "rev": 2, "step": "s1", "state": "built", "text": "x", "handled": [2] });
        let (said, built) =
            tokio::join!(plan.ok(OWNER, "say", say), plan.ask(AGENT, "report", args));
        let see = plan.see().await;
        assert_eq!(see["lines"][2]["closed"], false, "{see}");
        assert_eq!(said["stage"], see["stage"], "{said}");
        match built["ok"] == true {
            true => assert_eq!(see["stage"], "with the owner"),
            false => {
                assert_eq!(built["why"]["code"], "answer_open", "{built}");
                assert_eq!(see["stage"], "approved");
            }
        }
        let todo = plan.todo(AGENT).await;
        let mut open = todo.as_array().unwrap().iter();
        assert!(
            open.any(|item| item["words"] == "no, the new one"),
            "{todo}"
        );
    }
}

pub async fn late_report_is_refused<H: Harness>(h: &H) {
    let plan = Plan::approved(h).await;
    plan.answer("plan", "new key").await;
    let late = json!({ "rev": 2, "step": "s1", "state": "built", "text": "old key" });
    let why = plan.no(AGENT, "report", late.clone()).await;
    assert_eq!(why["code"], "not_approved_now", "{why}");
    plan.send(&[done(&json!(1), "x")]).await;
    plan.approve().await;
    plan.no(AGENT, "report", late).await;
    let see = plan.see().await;
    assert_eq!((&see["reports"], &see["told"]), (&json!({}), &json!([])));
    plan.stop().await;
    plan.cant("s1", "built", json!({}), "owner_stopped").await;
}

pub async fn the_build_waits_for_the_setup<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let what = |what: &str| json!({ "setup/mail": { "what": what } });
    let ready = async || {
        let saw = plan.mark("setup/mail").await;
        let say = json!({ "on": "setup/mail", "ready": true, "saw": saw });
        assert_eq!(plan.ok(OWNER, "say", say).await["stage"], "approved");
    };
    plan.write(what("An account at the mail service")).await;
    plan.send(&[]).await;
    plan.approve().await;
    plan.waits(json!({ "waits for the setup": ["mail"] })).await;
    for state in ["started", "built"] {
        let why = plan.cant("s1", state, json!({}), "not_set_up").await;
        assert_eq!(why["details"], json!({ "setup": "mail" }));
    }
    ready().await;
    plan.accept("s1").await;
    // What they said was of another text, and what is accepted stays.
    plan.write(what("An account that may send to everybody"))
        .await;
    plan.send(&[]).await;
    plan.approve().await;
    plan.waits(json!({ "waits for the setup": ["mail"], "accepted": ["s1"] }))
        .await;
    ready().await;
    plan.accept("s2").await;
}

/// Approved again, a step stays as it was while nothing of it changed. One that the owner wrote on is reviewed again.
pub async fn a_new_approval_keeps_what_is_accepted<H: Harness>(h: &H) {
    let plan = Plan::approved(h).await;
    plan.accept("s1").await;
    plan.answer("steps/s1", "wrong, look again").await;
    plan.send(&[done(&json!(1), "x")]).await;
    plan.approve().await;
    plan.waits(json!({ "have another agent review": ["s1"] }))
        .await;
    plan.stands("s1", "accepted").await;
    plan.write(json!({ "why": "z" })).await;
    plan.send(&[]).await;
    plan.approve().await;
    plan.waits(json!({ "build": ["s2"], "accepted": ["s1"] }))
        .await;
    plan.write(json!({ "contract/new-one/m": line("another", "s1") }))
        .await;
    plan.send(&[]).await;
    plan.approve().await;
    plan.waits(json!({ "build": ["s1"] })).await;
}
