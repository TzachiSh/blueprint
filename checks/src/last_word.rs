//! What the owner said last at a line of the contract, with an approval or a sentence of their own, never changes in
//! silence. The stories are the changes that once did, and the game goes through a line's whole life in random order.

use crate::{
    answering::{D, M, P, decided, done, not, settling},
    passes::Harness,
    planning::{AGENT, OWNER, Plan, line},
    ways::Dice,
};
use blueprint_core::ports::Store;
use serde_json::{Map, Value, json};
use std::collections::{BTreeMap, BTreeSet};

fn with(says: &str, more: Value) -> Value {
    let mut line = line(says, "s2");
    let all = line.as_object_mut().unwrap();
    all.extend(more.as_object().unwrap().clone());
    json!({ P: line })
}

fn because(why: &str) -> Value {
    json!({ "short": { "was": [{ "line": "new-one/p", "why": why }] } })
}

fn q_because(why: &str) -> Value {
    let mut set = with("q", json!({}));
    set["short"] = because(why)["short"].clone();
    set
}

const WANTED: &str = r#"You approved "p" and want it back, and now it says "q""#;

impl<S: Store> Plan<S> {
    /// They want back what stood there.
    async fn back(&self, on: &str) -> Value {
        let say = json!({ "on": on, "words": "Put it back", "back": true });
        self.ok(OWNER, "say", say).await["n"].clone()
    }

    /// The agent says that it did it, and then they hear exactly this.
    async fn done_and_told(&self, n: &Value, told: &[&str]) {
        self.send(&[done(n, "it is back")]).await;
        self.told(told).await;
    }

    async fn told(&self, told: &[&str]) {
        let asked = self.asked().await;
        let words: Vec<&str> = asked.iter().map(|(_, words)| words.as_str()).collect();
        assert_eq!(words, told);
        if !told.is_empty() {
            self.cant_approve().await;
        }
    }

    /// The agent says why not, and they get that and nothing else. Gives its line.
    async fn not_and_told(&self, n: &Value) -> String {
        self.send(&[not(n, "the law")]).await;
        let asked = self.asked().await;
        assert_eq!(asked.len(), 1, "{asked:?}");
        assert!(asked[0].1.starts_with("Not done"), "{asked:?}");
        format!("line/{}", self.todo(OWNER).await[0]["line"])
    }

    /// A line of the contract and a decision can go, and what is left hangs together.
    async fn that_can_lose<H: Harness<Store = S>>(h: &H) -> Self {
        let plan = Self::sent(h).await;
        let checked = |on: &[&str]| json!({ "title": "t", "depends_on": on, "checks": [{ "does": "d", "gives": "g" }] });
        plan.sends(json!({ "steps/s1": checked(&[]), "steps/s2": checked(&["s1"]), D: way("a") }))
            .await;
        plan
    }
}

fn way(what: &str) -> Value {
    let others: Vec<&str> = ["a", "b", "c"].into_iter().filter(|x| *x != what).collect();
    settling(decided(what, &others), &["new-one/m"])
}

/// An answer to an answer is about the same place, however many there are between.
pub async fn a_false_done_is_heard_on_any_line<H: Harness>(on: impl Fn(&str) -> H) {
    for name in ["without", "with"] {
        let plan = Plan::approved(&on(name)).await;
        plan.sends(with("q", json!({}))).await;
        let n = plan.back("line/1").await;
        if name == "with" {
            plan.write(because("shorter")).await;
        }
        let its = plan.not_and_told(&n).await;
        let n = plan.back(&its).await;
        assert_eq!(plan.todo(AGENT).await[0]["about"], P);
        plan.done_and_told(&n, &[WANTED]).await;
    }

    let plan = Plan::approved(&on("heard-once")).await;
    assert_eq!(plan.sends(q_because("shorter")).await, []);
    plan.done_and_told(&plan.back(P).await, &[WANTED]).await;
    let its = plan.not_and_told(&plan.back("line/2").await).await;
    plan.done_and_told(&plan.back(&its).await, &[WANTED]).await;

    // They ask about it and take the first line, and want it back at the answer.
    let plan = Plan::approved(&on("another-line")).await;
    plan.sends(with("q", json!({}))).await;
    let n = plan.words(P, "Why?").await;
    plan.send(&[not(&n, "the law")]).await;
    plan.take(&json!(1)).await;
    plan.done_and_told(&plan.back("line/3").await, &[WANTED])
        .await;

    // Other words are no such wish, and what they had heard still counts no more.
    let plan = Plan::approved(&on("words")).await;
    plan.sends(with("q", json!({}))).await;
    let n = plan.words("line/1", "Put it back").await;
    let its = plan.not_and_told(&n).await;
    let n = plan.words(&its, "Put it back").await;
    let told = r#"You approved "p", and now it says "q". The agent gave no reason"#;
    plan.done_and_told(&n, &[told]).await;
}

/// The last thing that they said is what they want.
pub async fn back_takes_the_place_of_their_sentence<H: Harness>(on: impl Fn(&str) -> H) {
    let theirs = async |name: &str| {
        let plan = Plan::approved(&on(name)).await;
        let n = plan.rewrite("mine").await;
        plan.send(&[done(&n, "it fits")]).await;
        plan
    };
    let p = || with("p", json!({}));
    let plan = theirs("false").await;
    let n = plan.back(P).await;
    plan.done_and_told(&n, &[&WANTED.replace("\"q\"", "\"mine\"")])
        .await;

    let plan = theirs("true").await;
    let n = plan.back(P).await;
    plan.write(p()).await;
    plan.done_and_told(&n, &[]).await;
    // And a sentence after it takes its place.
    let n = plan.rewrite("ours").await;
    plan.done_and_told(&n, &[]).await;
    plan.write(p()).await;
    plan.send(&[]).await;
    plan.told(&[r#"You wrote "ours", and now it says "p""#])
        .await;

    // A line that is still open was about their sentence.
    let plan = Plan::that_can_lose(&on("open")).await;
    plan.approve().await;
    let n = plan.rewrite("mine").await;
    plan.done_and_told(&n, &[]).await;
    plan.remove(&[P]).await;
    plan.send(&[]).await;
    plan.told(&[r#"You wrote "mine", and now it is taken out"#])
        .await;
    let n = plan.back(P).await;
    let told = r#"You approved "p" and want it back, and now it is taken out"#;
    plan.done_and_told(&n, &[told]).await;

    // With `not` their sentence counts as before.
    let plan = theirs("not").await;
    plan.not_and_told(&plan.back(P).await).await;
    plan.take(&plan.todo(OWNER).await[0]["line"]).await;
    plan.sends(with("q", json!({}))).await;
    plan.told(&[r#"You wrote "mine", and now it says "q""#])
        .await;

    // The agent didn't handle the sentence yet, and has only the wish to do.
    let plan = Plan::approved(&on("at-once")).await;
    plan.rewrite("mine").await;
    let n = plan.back(P).await;
    let item = json!([{ "line": n, "on": P, "words": "Put it back", "back": true }]);
    assert_eq!(plan.todo(AGENT).await, item);
    assert_eq!(plan.see().await["lines"][0]["did"], "taken back");
    plan.write(p()).await;
    plan.done_and_told(&n, &[]).await;
    plan.approve().await;
}

/// It counts by what was decided. Another reason or a shorter text changes nothing.
pub async fn a_decision_that_they_want_back<H: Harness>(on: impl Fn(&str) -> H) {
    let approved = async |name: &str| {
        let plan = Plan::that_can_lose(&on(name)).await;
        plan.approve().await;
        plan
    };
    let gone = r#"You approved "a" and want it back, and now it is taken out"#;
    let is_b = r#"You approved "a" and want it back, and now it says "b""#;
    let plan = approved("another").await;
    assert_eq!(plan.sends(json!({ D: way("b") })).await, []);
    plan.done_and_told(&plan.back(D).await, &[is_b]).await;
    let mut a = way("a");
    a["why"] = json!("another reason");
    assert_eq!(plan.sends(json!({ D: a })).await, []);
    plan.approve().await;
    assert_eq!(plan.sends(json!({ D: way("b") })).await, []);

    let plan = approved("gone").await;
    plan.remove(&[D]).await;
    plan.send(&[]).await;
    plan.done_and_told(&plan.back(D).await, &[gone]).await;
    plan.done_and_told(&plan.back("line/2").await, &[gone])
        .await;

    // They took another way after it.
    let plan = approved("another-way").await;
    plan.sends(json!({ D: way("b") })).await;
    let n = plan.back(D).await;
    let way_n = plan.choose("c").await;
    let mut set = json!({ D: way("c"), M: line("other", "s1") });
    set["short"] = json!({ "was": [{ "line": "new-one/m", "why": "for c" }] });
    plan.write(set).await;
    plan.send(&[done(&n, "-"), done(&way_n, "-")]).await;
    plan.told(&[]).await;

    // And before it: the agent has only the wish to do.
    let plan = approved("a-way-before").await;
    plan.choose("b").await;
    let n = plan.back(D).await;
    let todo = plan.todo(AGENT).await;
    assert_eq!((todo.as_array().unwrap().len(), &todo[0]["line"]), (1, &n));
    plan.done_and_told(&n, &[]).await;
}

/// They took a way, and then the agent turns to another one.
pub async fn a_way_that_they_took_and_the_agent_turns_back<H: Harness>(on: impl Fn(&str) -> H) {
    for own in [false, true] {
        let took = async |name: &str, approve: bool| {
            let plan = Plan::that_can_lose(&on(&format!("{name}-{own}"))).await;
            plan.takes(own, "b", "for b").await;
            if approve {
                plan.approve().await;
            }
            plan
        };
        let was = |of: &str, key: &str| json!({ "was": [{ of: key, "why": "r" }] });
        let is_a = r#"You took "b", and now it says "a". The agent gave no reason"#;
        let gone = r#"You took "b", and now it is taken out. The agent gave no reason"#;
        for approve in [true, false] {
            let plan = took(&format!("turned-{approve}"), approve).await;
            plan.sends(json!({ D: way("a") })).await;
            plan.told(&[is_a]).await;
            plan.cant_approve().await;
            let mut b = way("b");
            b["why"] = json!("another reason");
            assert_eq!(plan.sends(json!({ D: b })).await, []);
            plan.approve().await;
        }

        // Each has a reason of its own, and one for a line of the contract isn't one for the decision.
        let plan = took("reasons", true).await;
        plan.write(json!({ D: way("a"), "short": was("line", "d") }))
            .await;
        plan.send(&[]).await;
        plan.told(&[is_a]).await;
        assert_eq!(
            plan.sends(json!({ "short": was("decision", "d") })).await,
            []
        );
        plan.approve().await;

        let plan = took("gone", true).await;
        plan.remove(&[D]).await;
        plan.send(&[]).await;
        plan.told(&[gone]).await;

        // They approved another way over it.
        let plan = took("over", true).await;
        plan.sends(json!({ D: way("a") })).await;
        let told = plan.see().await["lines"].as_array().unwrap().len();
        plan.ok(
            OWNER,
            "say",
            json!({ "on": format!("line/{told}"), "taken": true }),
        )
        .await;
        plan.approve().await;
        assert_eq!(plan.sends(json!({ D: way("c") })).await, []);

        // They ask for it again before they heard that the agent turned.
        let plan = took("again", true).await;
        plan.write(json!({ D: way("a") })).await;
        let n = plan.choose("b").await;
        let not = json!({ "n": n, "did": "not", "how": "h" });
        plan.send(&[not]).await;
        let why = format!("Not done, your line {n}: h");
        plan.told(&[&why, is_a]).await;

        // With both of them in one entry, or none, nobody knows what the reason is for.
        let plan = took("form", true).await;
        for entry in [
            json!({ "why": "x" }),
            json!({ "why": "x", "line": "p", "decision": "d" }),
            json!({ "why": "x", "line": "p", "step": "s1" }),
        ] {
            let set =
                json!({ "rev": plan.see().await["rev"], "set": { "short": { "was": [entry] } } });
            plan.no(AGENT, "write", set).await;
        }
    }
}

/// A reason for the decision, beside the one for its requirement.
fn turned(whys: &[&str]) -> Value {
    let line = json!({ "line": "new-one/m", "why": "it goes with d" });
    let whys = whys.iter();
    let whys = whys.map(|why| json!({ "decision": "d", "why": why }));
    let all: Vec<Value> = [line].into_iter().chain(whys).collect();
    json!({ "was": all })
}

impl<S: Store> Plan<S> {
    /// They take a way. The agent does it, or the plan says so already and there is nothing to do.
    async fn takes(&self, is_own: bool, what: &str, says: &str) {
        let set = json!({ D: way(what), M: line(says, "s1") });
        if is_own {
            assert_eq!(self.sends(set).await, []);
            assert!(self.choose(what).await.is_null());
        } else {
            let n = self.choose(what).await;
            self.write(set).await;
            self.done_and_told(&n, &[]).await;
        }
    }

    async fn turns_to(&self, what: &str, told: &[&str]) {
        self.sends(json!({ D: way(what) })).await;
        self.told(told).await;
    }

    /// They answer the open line about the decision.
    async fn that_back(&self) -> Value {
        let line = self.todo(OWNER).await[0]["line"].clone();
        self.back(&format!("line/{line}")).await
    }
}

const TURNED: &str = r#"You took "b", and now it says "a". The agent gave no reason"#;

/// The plan ends a line that they never approved here. They hear it, or there is a reason. And `back` lets it stay.
pub async fn what_holds_doesnt_end_without_a_word<H: Harness>(on: impl Fn(&str) -> H) {
    let ends = |says: &str| with(says, json!({ "ends": true }));
    let first = async |name: &str, set: Value| {
        let plan = Plan::that_can_lose(&on(name)).await;
        plan.sends(set).await;
        plan
    };
    let told = r#"The plan ends "p". The agent gave no reason"#;
    let still = r#"You wanted "p" to stay, and now it ends"#;
    let reason = json!({ "short": because("nobody needs it")["short"] });
    let mut with_reason = ends("p");
    with_reason["short"] = reason["short"].clone();

    let plan = first("reason", ends("p")).await;
    plan.told(&[told]).await;
    assert_eq!(plan.asked().await[0].0, P);
    assert_eq!(plan.sends(reason.clone()).await, []);
    plan.approve().await;
    let plan = first("reason-at-once", with_reason.clone()).await;
    plan.told(&[]).await;

    // Another text that ends is another change. Once they approved it, it isn't asked again, also after a stop.
    let plan = first("once", ends("p")).await;
    plan.take(&plan.todo(OWNER).await[0]["line"]).await;
    plan.sends(ends("p")).await;
    plan.told(&[]).await;
    plan.sends(ends("q")).await;
    plan.told(&[r#"The plan ends "q". The agent gave no reason"#])
        .await;
    plan.take(&plan.todo(OWNER).await[0]["line"]).await;
    plan.approve().await;
    let stop = json!({ "on": "plan", "stop": true });
    plan.ok(OWNER, "say", stop).await;
    assert_eq!(plan.sends(json!({ "title": "another" })).await, []);

    for place in [P, "line/1"] {
        let plan = first(&format!("left-out-{}", place.len()), ends("p")).await;
        plan.done_and_told(&plan.back(place).await, &[still]).await;
        plan.sends(reason.clone()).await;
        plan.told(&[still]).await;
        plan.remove(&[P]).await;
        plan.send(&[]).await;
        plan.told(&[]).await;
        plan.approve().await;

        let plan = first(&format!("stays-{}", place.len()), ends("p")).await;
        let n = plan.back(place).await;
        plan.write(with("q", json!({}))).await;
        let is_q = r#"You wanted "p" to stay, and now it says "q""#;
        plan.done_and_told(&n, &[is_q]).await;
        assert_eq!(plan.sends(with("p", json!({}))).await, []);
        plan.approve().await;
    }

    let plan = first("reason-and-back", with_reason).await;
    plan.done_and_told(&plan.back(P).await, &[still]).await;
    let plan = first("not", ends("p")).await;
    plan.not_and_told(&plan.back("line/1").await).await;

    // Their own sentence, before any approval. No reason is enough there.
    let plan = first("theirs", with("p", json!({}))).await;
    let n = plan.rewrite("mine").await;
    plan.send(&[done(&n, "it fits")]).await;
    for set in [ends("mine"), reason] {
        plan.sends(set).await;
        plan.told(&[r#"You wrote "mine", and now it ends"#]).await;
    }

    // They heard it and approved the plan without that line. When it ends again later, they hear it again.
    let plan = first("heard-before", ends("p")).await;
    plan.take(&plan.todo(OWNER).await[0]["line"]).await;
    plan.remove(&[P]).await;
    plan.send(&[]).await;
    plan.approve().await;
    plan.sends(ends("p")).await;
    plan.told(&[told]).await;

    // Approved without its end first, it is the line that they approved.
    let plan = first("approved", with("p", json!({}))).await;
    plan.approve().await;
    plan.sends(ends("p")).await;
    plan.told(&[r#"You approved "p", and now it ends. The agent gave no reason"#])
        .await;
}

/// Of all that they took, the last one that was done counts, at each decision by itself. A later wish counts before it.
pub async fn the_way_that_counts_is_their_last<H: Harness>(on: impl Fn(&str) -> H) {
    for own in [false, true] {
        const E: &str = "decisions/e";
        let took = async |name: &str| {
            let plan = Plan::that_can_lose(&on(&format!("{name}-{own}"))).await;
            plan.takes(own, "b", "for b").await;
            plan
        };
        let hears = async |plan: &Plan<H::Store>| {
            plan.turns_to("a", &[TURNED]).await;
            plan.take(&plan.todo(OWNER).await[0]["line"]).await;
        };
        let press = async |plan: &Plan<H::Store>, on: &str, way: &str| {
            let say = json!({ "on": on, "choose": way, "saw": plan.see().await["marks"][on] });
            plan.ok(OWNER, "say", say).await.get("n").cloned()
        };

        let plan = took("the-agents-own").await;
        hears(&plan).await;
        assert_eq!(press(&plan, D, "a").await, None);
        let is_c = r#"You took "a", and now it says "c". The agent gave no reason"#;
        plan.turns_to("c", &[is_c]).await;

        // They go back at once, and press it again and again. The agent has nothing to do, and the plan stays with them.
        let plan = took("at-once").await;
        plan.choose("c").await;
        for _ in 0..3 {
            assert_eq!(press(&plan, D, "b").await, None);
            assert_eq!(plan.see().await["stage"], "with the owner");
        }
        plan.turns_to("a", &[TURNED]).await;

        // They approved that it is gone, so nothing there is theirs any more.
        let plan = took("gone").await;
        plan.remove(&[D]).await;
        plan.send(&[]).await;
        plan.take(&plan.todo(OWNER).await[0]["line"]).await;
        plan.approve().await;
        plan.turns_to("a", &[]).await;

        let plan = took("not-done").await;
        plan.not_and_told(&plan.choose("c").await).await;
        plan.take(&plan.todo(OWNER).await[0]["line"]).await;
        plan.turns_to("a", &[TURNED]).await;

        let plan = took("two").await;
        let for_c = json!({ "was": [{ "decision": "d", "why": "c is theirs" }] });
        plan.write(json!({ "short": for_c })).await;
        plan.takes(own, "c", "for c").await;
        let is_a = r#"You took "c", and now it says "a". The agent gave no reason"#;
        plan.turns_to("a", &[is_a]).await;

        // What they heard before the approval was for another change.
        let plan = took("approved-since").await;
        hears(&plan).await;
        plan.turns_to("b", &[]).await;
        plan.approve().await;
        plan.turns_to("a", &[TURNED]).await;

        // The agent's own way at one decision ends nothing at another one.
        let plan = took("two-decisions").await;
        plan.sends(json!({ E: way("a") })).await;
        let n = press(&plan, E, "b").await.unwrap();
        plan.write(json!({ E: way("b"), M: line("for both", "s1") }))
            .await;
        plan.done_and_told(&n, &[]).await;
        plan.sends(json!({ E: way("a") })).await;
        plan.take(&plan.todo(OWNER).await[0]["line"]).await;
        assert_eq!(press(&plan, E, "a").await, None);
        plan.turns_to("a", &[TURNED]).await;
        assert_eq!(plan.asked().await[0].0, D);

        // No reason is enough for a wish.
        let plan = took("wish").await;
        let n = plan.back(D).await;
        let because = json!({ "was": [{ "decision": "d", "why": "r" }] });
        plan.write(json!({ D: way("a"), "short": because })).await;
        let is_a = r#"You took "b" and want it back, and now it says "a""#;
        plan.done_and_told(&n, &[is_a]).await;
    }
}

/// They say what has to stand there, by a way, a sentence or `back`. That answers what the agent said of it and is open.
pub async fn what_they_want_there_answers_the_open_line<H: Harness>(on: impl Fn(&str) -> H) {
    for own in [false, true] {
        let turned = async |name: &str| {
            let plan = Plan::that_can_lose(&on(&format!("{name}-{own}"))).await;
            plan.takes(own, "b", "for b").await;
            plan.turns_to("a", &[TURNED]).await;
            plan
        };
        let agrees = async |plan: &Plan<H::Store>| {
            assert!(plan.choose("a").await.is_null());
            plan.told(&[]).await;
            plan.approve().await;
        };

        agrees(&turned("agrees").await).await;
        let plan = turned("taken-first").await;
        plan.take(&plan.todo(OWNER).await[0]["line"]).await;
        agrees(&plan).await;

        // Two at once, and one press answers both.
        let plan = turned("two").await;
        let n = plan.choose("c").await;
        plan.told(&[]).await;
        plan.send(&[not(&n, "h")]).await;
        let why = format!("Not done, your line {n}: h");
        plan.told(&[&why, TURNED]).await;
        agrees(&plan).await;

        // They said something else there, and why not is still to be read.
        let plan = turned("other-words").await;
        let n = plan.words(D, "shorter").await;
        plan.send(&[not(&n, "h")]).await;
        assert!(plan.choose("a").await.is_null());
        plan.told(&[&format!("Not done, your line {n}: h")]).await;

        // The line that they had said "b". Since then they took "a".
        let gone = |way: &str| {
            format!(r#"You took "{way}", and now it is taken out. The agent gave no reason"#)
        };
        let plan = turned("gone").await;
        plan.take(&plan.todo(OWNER).await[0]["line"]).await;
        plan.remove(&[D]).await;
        plan.send(&[]).await;
        plan.told(&[&gone("b")]).await;
        plan.write(json!({ D: way("a") })).await;
        assert!(plan.choose("a").await.is_null());
        plan.remove(&[D]).await;
        plan.send(&[]).await;
        plan.told(&[&gone("a")]).await;
    }

    // Their own sentence, with a change that is open, and with why the agent didn't put it back.
    for name in ["change", "not"] {
        let plan = Plan::approved(&on(name)).await;
        plan.hears(with("q", json!({}))).await;
        if name == "not" {
            plan.not_and_told(&plan.back("line/1").await).await;
        }
        let n = plan.rewrite("mine").await;
        plan.told(&[]).await;
        plan.done_and_told(&n, &[]).await;
        plan.approve().await;
    }
}

/// What they want back at a decision is the way that they took, as the line says it.
pub async fn back_to_the_way_that_they_took<H: Harness>(on: impl Fn(&str) -> H) {
    for own in [false, true] {
        for approve in [true, false] {
            let took = async |name: &str| {
                let plan = Plan::that_can_lose(&on(&format!("{name}-{approve}-{own}"))).await;
                if approve {
                    plan.approve().await;
                }
                plan.write(json!({ "short": turned(&[]) })).await;
                plan.takes(own, "b", "for b").await;
                plan
            };
            let is_a = r#"You took "b" and want it back, and now it says "a""#;
            let gone = r#"You took "b" and want it back, and now it is taken out"#;

            let plan = took("nothing-done").await;
            plan.turns_to("a", &[TURNED]).await;
            plan.done_and_told(&plan.that_back().await, &[is_a]).await;
            plan.turns_to("b", &[]).await;
            plan.approve().await;

            let plan = took("done").await;
            let is_c = r#"You took "b", and now it says "c". The agent gave no reason"#;
            plan.turns_to("c", &[is_c]).await;
            let n = plan.that_back().await;
            plan.write(json!({ D: way("b") })).await;
            plan.done_and_told(&n, &[]).await;

            let plan = took("gone").await;
            plan.turns_to("a", &[TURNED]).await;
            plan.take(&plan.todo(OWNER).await[0]["line"]).await;
            plan.remove(&[D]).await;
            plan.send(&[]).await;
            plan.done_and_told(&plan.back(D).await, &[gone]).await;
        }

        // They approved another one over it, so they want that one.
        let plan = Plan::that_can_lose(&on(&format!("over-{own}"))).await;
        plan.takes(own, "b", "for b").await;
        plan.turns_to("a", &[TURNED]).await;
        plan.take(&plan.todo(OWNER).await[0]["line"]).await;
        plan.approve().await;
        plan.turns_to("c", &[]).await;
        let is_c = r#"You approved "a" and want it back, and now it says "c""#;
        plan.done_and_told(&plan.back(D).await, &[is_c]).await;
    }
}

/// They took the way after that reason, so it is none for turning away from it.
pub async fn a_reason_from_before_the_way<H: Harness>(on: impl Fn(&str) -> H) {
    for own in [false, true] {
        let short = |whys: &[&str]| json!({ "short": turned(whys) });
        let because = |whys: &[&str]| json!({ D: way("a"), "short": turned(whys) });

        let plan = Plan::that_can_lose(&on(&format!("again-{own}"))).await;
        plan.takes(own, "b", "for b").await;
        assert_eq!(plan.sends(because(&["r"])).await, []);
        plan.takes(own, "b", "for b again").await;
        plan.turns_to("a", &[TURNED]).await;
        plan.sends(short(&[" r "])).await;
        plan.told(&[TURNED]).await;
        assert_eq!(plan.sends(short(&["r", "another one"])).await, []);

        // They approved "r" together with "b", so it is no reason against it.
        let plan = Plan::that_can_lose(&on(&format!("approved-{own}"))).await;
        plan.takes(own, "b", "for b").await;
        assert_eq!(plan.sends(short(&["r"])).await, []);
        plan.approve().await;
        plan.turns_to("a", &[TURNED]).await;
        assert_eq!(plan.sends(short(&["another one"])).await, []);

        let plan = Plan::that_can_lose(&on(&format!("with-it-{own}"))).await;
        plan.write(short(&["you took b"])).await;
        plan.takes(own, "b", "for b").await;
        plan.turns_to("a", &[TURNED]).await;

        // The agent went back by itself, so it has nothing to do when they take it again.
        let plan = Plan::that_can_lose(&on(&format!("nothing-to-do-{own}"))).await;
        plan.takes(own, "b", "for b").await;
        assert_eq!(plan.sends(because(&["r"])).await, []);
        plan.turns_to("b", &[]).await;
        let say = json!({ "on": D, "choose": "b", "saw": plan.see().await["marks"][D] });
        assert!(plan.ok(OWNER, "say", say).await.get("n").is_none());
        plan.turns_to("a", &[TURNED]).await;

        // The same for what they had heard. Once for each time that they take it, and no more.
        for _ in 0..2 {
            plan.take(&plan.todo(OWNER).await[0]["line"]).await;
            plan.turns_to("b", &[]).await;
            plan.turns_to("a", &[]).await;
            plan.turns_to("b", &[]).await;
            let say = json!({ "on": D, "choose": "b", "saw": plan.see().await["marks"][D] });
            plan.ok(OWNER, "say", say).await;
            plan.turns_to("a", &[TURNED]).await;
        }
    }
}

/// What was agreed on is the contract. So a step can go, and the reason is there when the agent gave one.
pub async fn a_step_goes_without_a_reason<H: Harness>(on: impl Fn(&str) -> H) {
    let because = json!([{ "step": "s3", "why": "s1 does it too" }]);
    for (name, was) in [("silent", json!([])), ("reason", because)] {
        let plan = Plan::that_can_lose(&on(name)).await;
        plan.write(json!({ "steps/s3": { "title": "t", "depends_on": ["s1"], "checks": [{ "does": "d", "gives": "g" }] } })).await;
        plan.send(&[]).await;
        plan.approve().await;
        let was = json!({ "was": was });
        plan.write(json!({ "short": was })).await;
        plan.remove(&["steps/s3"]).await;
        plan.send(&[]).await;
        plan.told(&[]).await;
        let changed = plan.see().await["changed"].clone();
        assert!(
            changed.as_array().unwrap().contains(&json!("steps/s3")),
            "{changed}"
        );
        plan.approve().await;
        assert_eq!(plan.see().await["plan"]["short"], was);
        let back = json!({ "on": "steps/s3", "words": "w", "back": true });
        let why = plan.no(OWNER, "say", back).await;
        assert_eq!(why["code"], "nothing_to_want_back");
    }
}

/// Nobody approved it yet. It counts by its words, as they were when the owner asked for them.
pub async fn taken_out_before_an_approval_and_wanted_back<H: Harness>(on: impl Fn(&str) -> H) {
    let out = async |name: &str, place: &str| {
        let plan = Plan::that_can_lose(&on(name)).await;
        plan.remove(&[place]).await;
        plan.send(&[]).await;
        plan
    };
    let text = |says: &str| with(says, json!({}));
    let p_is_q = r#"You wanted "p" back, and now it says "q""#;
    let p_is_out = r#"You wanted "p" back, and now it is taken out"#;

    let plan = out("decision", D).await;
    let told = r#"You wanted "a" back, and now it is taken out"#;
    plan.done_and_told(&plan.back(D).await, &[told]).await;
    plan.sends(json!({ D: way("b") })).await;
    plan.told(&[r#"You wanted "a" back, and now it says "b""#])
        .await;
    assert_eq!(plan.sends(json!({ D: way("a") })).await, []);

    // Another text comes in its place, goes, and comes again. They wanted the first one.
    let plan = out("chain", P).await;
    plan.done_and_told(&plan.back(P).await, &[p_is_out]).await;
    plan.sends(text("q")).await;
    plan.told(&[p_is_q]).await;
    plan.remove(&[P]).await;
    plan.send(&[]).await;
    plan.told(&[p_is_out]).await;
    plan.sends(text("q")).await;
    plan.told(&[p_is_q]).await;
    // A later wish is for what was taken out last by then.
    plan.done_and_told(&plan.back(P).await, &[]).await;
    plan.sends(text("p")).await;
    plan.told(&[r#"You wanted "q" back, and now it says "p""#])
        .await;

    // They approve another text meanwhile, and that one counts.
    let plan = out("approved", P).await;
    let n = plan.back(P).await;
    plan.write(text("q")).await;
    plan.done_and_told(&n, &[p_is_q]).await;
    plan.take(&plan.todo(OWNER).await[0]["line"]).await;
    plan.approve().await;
    let told = r#"You approved "q", and now it says "r". The agent gave no reason"#;
    assert_eq!(plan.hears(text("r")).await, told);
    let told = r#"You approved "q" and want it back, and now it says "r""#;
    plan.done_and_told(&plan.back(P).await, &[told]).await;
}

/// A wish is for its own place, and `not` is an answer to it.
pub async fn a_wish_is_for_one_place<H: Harness>(on: impl Fn(&str) -> H) {
    let plan = Plan::approved(&on("not")).await;
    plan.sends(q_because("shorter")).await;
    plan.not_and_told(&plan.back(P).await).await;
    plan.take(&plan.todo(OWNER).await[0]["line"]).await;
    plan.approve().await;

    let plan = Plan::approved(&on("at-once")).await;
    let n = plan.back(P).await;
    plan.write(q_because("shorter")).await;
    plan.done_and_told(&n, &[WANTED]).await;

    // The change of the other line has its reason.
    let plan = Plan::approved(&on("other-line")).await;
    let why = |line: &str| json!({ "line": line, "why": "shorter" });
    let mut set = with("q", json!({}));
    set[M] = line("mm", "s1");
    set["short"] = json!({ "was": [why("new-one/p"), why("new-one/m")] });
    assert_eq!(plan.sends(set).await, []);
    let n = plan.back(P).await;
    plan.write(with("p", json!({}))).await;
    plan.done_and_told(&n, &[]).await;

    let plan = Plan::approved(&on("line-of-the-other")).await;
    let mut set = q_because("shorter");
    set[M] = line("mm", "s1");
    assert_eq!(plan.sends(set).await.len(), 1);
    let n = plan.back("line/1").await;
    plan.write(json!({ M: line("m", "s1") })).await;
    plan.done_and_told(&n, &[]).await;

    // The line about a change of their sentence says no why, so it takes nothing back while it is open.
    let plan = Plan::approved(&on("their-sentence")).await;
    let n = plan.rewrite("mine").await;
    plan.write(with("q", json!({}))).await;
    let its = plan.not_and_told(&n).await;
    let told = [r#"You wrote "mine", and now it says "q""#];
    let n = plan.words(&its, "Put it back").await;
    plan.done_and_told(&n, &told).await;
    plan.send(&[]).await;
    plan.told(&told).await;
}

/// A `not` from before the approval, a sentence of theirs and words on another place say nothing about this change.
pub async fn what_was_said_before_counts_only_for_that<H: Harness>(on: impl Fn(&str) -> H) {
    let approved = async |name: &str| {
        let plan = Plan::that_can_lose(&on(name)).await;
        plan.approve().await;
        plan
    };
    let open = async |plan: &Plan<H::Store>| plan.todo(OWNER).await[0]["line"].clone();

    let plan = approved("not").await;
    let n = plan.rewrite("mine").await;
    plan.write(with("q", json!({}))).await;
    plan.not_and_told(&n).await;
    plan.take(&open(&plan).await).await;
    assert_eq!(plan.sends(with("mine", json!({}))).await, []);
    plan.approve().await;
    plan.sends(with("q", json!({}))).await;
    plan.told(&[r#"You wrote "mine", and now it says "q""#])
        .await;

    let plan = approved("sentence").await;
    plan.sends(with("p", json!({ "detail": "d" }))).await;
    plan.take(&open(&plan).await).await;
    let n = plan.rewrite("mine").await;
    plan.done_and_told(&n, &[]).await;

    let plan = approved("elsewhere").await;
    plan.sends(with("q", json!({}))).await;
    plan.take(&open(&plan).await).await;
    let n = plan.words("steps/s1", "smaller").await;
    plan.done_and_told(&n, &[]).await;

    // The same text in place of another one is another change.
    let plan = approved("marks").await;
    let mut marks = BTreeSet::new();
    for says in ["q", "r", "q"] {
        plan.sends(with(says, json!({}))).await;
        let n = open(&plan).await;
        let lines = plan.see().await["lines"].clone();
        let told = &lines[n.as_u64().unwrap() as usize - 1];
        marks.insert(told["change"].as_str().unwrap().to_string());
        plan.take(&n).await;
        plan.approve().await;
    }
    assert_eq!(marks.len(), 3);
}

/// Something was taken out, but not there.
pub async fn another_place_was_taken_out<H: Harness>(h: &H) {
    let plan = Plan::that_can_lose(h).await;
    let refused = async |on: &str| {
        let say = json!({ "on": on, "words": "w", "back": true });
        let why = plan.no(OWNER, "say", say).await;
        assert_eq!(why["code"], "nothing_to_want_back", "{on}: {why}");
    };
    plan.remove(&[P]).await;
    plan.send(&[]).await;
    for on in [
        D,
        M,
        "decisions/new-one/p",
        "decisions/p",
        "steps/new-one/p",
    ] {
        refused(on).await;
    }
    plan.write(with("p", json!({}))).await;
    plan.remove(&[D]).await;
    plan.send(&[]).await;
    refused("contract/d").await;
}

/// Where nothing was approved or taken out, only `back` is refused, and the words can go without it.
pub async fn nothing_to_want_back<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let n = plan.words("steps/s1", "smaller").await;
    plan.not_and_told(&n).await;
    let nowhere = "contract/new-one/zz";
    for on in ["plan", "steps/s1", nowhere, P, D, "line/99", "line/2"] {
        let before = plan.see().await;
        let say = json!({ "on": on, "words": "our words", "back": true });
        let why = plan.no(OWNER, "say", say).await;
        assert_eq!(why["field"], "back", "{on}: {why}");
        assert_eq!(why["code"], "nothing_to_want_back", "{on}: {why}");
        assert!(!why.to_string().contains("our words"), "{why}");
        assert_eq!(plan.see().await, before, "a refused ask changed something");
    }
    plan.words(nowhere, "our words").await;
}

/// They took "q" in place of their own "mine", and approved it.
async fn q_approved<H: Harness>(h: &H, more: Value) -> Plan<H::Store> {
    let plan = Plan::approved(h).await;
    let n = plan.rewrite("mine").await;
    plan.write(with("q", more)).await;
    plan.send(&[not(&n, "the law wants a password")]).await;
    let asked = plan.asked().await;
    assert_eq!(asked.len(), 1, "{asked:?}");
    assert!(asked[0].1.contains("Not done"), "{asked:?}");
    plan.take(&plan.todo(OWNER).await[0]["line"]).await;
    plan.approve().await;
    plan
}

/// "Put it back" isn't done until it is back. A reason is not enough then, and other words on that place are no such wish.
pub async fn wanted_back_and_it_isnt<H: Harness>(on: impl Fn(&str) -> H) {
    let with_reason = |says: &str, why: &str| {
        let mut set = with(says, json!({}));
        set["short"] = because(why)["short"].clone();
        set
    };
    let line = |words: &str| vec![(P.to_string(), words.to_string())];
    let told = line("You approved \"p\" and want it back, and now it says \"q\"");
    for (name, back) in [("other-words", false), ("back", true)] {
        let plan = Plan::approved(&on(name)).await;
        assert_eq!(plan.sends(with_reason("q", "shorter")).await, []);
        let mut say = json!({ "on": P, "words": "Put it back" });
        if back {
            say["back"] = json!(true);
        }
        let n = plan.ok(OWNER, "say", say).await["n"].clone();
        plan.send(&[done(&n, "it is back")]).await;
        if !back {
            assert_eq!(plan.asked().await, []);
            plan.approve().await;
            continue;
        }
        assert_eq!(plan.asked().await, told);
        plan.cant_approve().await;
        // Another reason doesn't close it. The old text does.
        assert_eq!(plan.sends(with_reason("q", "really")).await, told);
        assert_eq!(plan.sends(with("p", json!({}))).await, []);
        plan.approve().await;
        // That wish is over with the approval.
        assert_eq!(plan.sends(with_reason("r", "anew")).await, []);
    }

    // On a line that they took already. The reason came with the `done`.
    let plan = Plan::approved(&on("on-a-line")).await;
    plan.hears(with("q", json!({}))).await;
    let say = json!({ "on": "line/1", "words": "Put it back", "back": true });
    let n = plan.ok(OWNER, "say", say).await["n"].clone();
    plan.write(with_reason("q", "shorter")).await;
    plan.send(&[done(&n, "it is back")]).await;
    assert_eq!(plan.asked().await, told);
    // With `not` they hear why, and nothing else.
    let say = json!({ "on": "line/3", "words": "Put it back", "back": true });
    let n = plan.ok(OWNER, "say", say).await["n"].clone();
    plan.send(&[not(&n, "the law")]).await;
    let asked = plan.asked().await;
    assert_eq!(asked.len(), 1, "{asked:?}");
    assert!(asked[0].1.contains("Not done"), "{asked:?}");
}

/// Once they approved another text there, that one is what they said last, and not their old sentence.
pub async fn an_approved_text_takes_the_place_of_their_sentence<H: Harness>(
    on: impl Fn(&str) -> H,
) {
    let none = || json!({});
    let plan = q_approved(&on("their-old-one"), none()).await;
    let words = plan.hears(with("mine", none())).await;
    assert!(
        words.contains("You approved \"q\", and now it says \"mine\""),
        "{words}"
    );
    // They approve that, so now it is their sentence again, and a reason isn't enough to change it.
    plan.approve().await;
    let mut set = with("r", none());
    set["short"] = because("it is shorter")["short"].clone();
    let words = plan.hears(set).await;
    assert!(
        words.contains("You wrote \"mine\", and now it says \"r\""),
        "{words}"
    );

    let plan = q_approved(&on("another"), none()).await;
    let words = plan.hears(with("r", none())).await;
    assert!(
        words.contains("You approved \"q\", and now it says \"r\""),
        "{words}"
    );
    // Back to what they approved: there is nothing to hear.
    assert_eq!(plan.sends(with("q", none())).await, []);
    // With a reason it is a change like any other.
    let mut set = with("s", none());
    set["short"] = because("it is shorter")["short"].clone();
    assert_eq!(plan.sends(set).await, []);
    plan.approve().await;

    let plan = q_approved(&on("ends"), json!({ "ends": true })).await;
    let words = plan.hears(with("q", none())).await;
    assert!(
        words.contains("You approved that \"q\" ends, and now it stays"),
        "{words}"
    );
}

/// A stop ends the building and takes nothing back. What they approved before it still counts.
pub async fn an_approval_that_they_stopped_still_counts<H: Harness>(on: impl Fn(&str) -> H) {
    let stop = json!({ "on": "plan", "stop": true });
    // What they heard and the reason that they had are from before the approval.
    let plan = Plan::approved(&on("stopped")).await;
    plan.hears(with("q", json!({}))).await;
    let mut set = with("p", json!({}));
    set["short"] = because("it was better")["short"].clone();
    assert_eq!(plan.sends(set).await, []);
    plan.approve().await;
    plan.ok(OWNER, "say", stop.clone()).await;
    let words = plan.hears(with("q", json!({}))).await;
    assert!(
        words.contains("You approved \"p\", and now it says \"q\""),
        "{words}"
    );

    // Nor does their old sentence count again, which they approved another text for.
    let plan = q_approved(&on("stopped-their-old-one"), json!({})).await;
    plan.ok(OWNER, "say", stop).await;
    let words = plan.hears(with("mine", json!({}))).await;
    assert!(
        words.contains("You approved \"q\", and now it says \"mine\""),
        "{words}"
    );
}

/// Their sentence stands anew each time that they write it. What they heard before was about the one before.
pub async fn the_same_sentence_again_is_a_new_one<H: Harness>(h: &H) {
    let plan = Plan::approved(h).await;
    let none = || json!({});
    for _ in 0..2 {
        let n = plan.rewrite("mine").await;
        plan.send(&[done(&n, "it fits")]).await;
        assert_eq!(plan.asked().await, []);
        let words = plan.hears(with("q", none())).await;
        assert!(words.contains("You wrote \"mine\""), "{words}");
    }
    // The agent says that it put their sentence back, and didn't.
    let n = plan.words(P, "Put it back").await;
    plan.send(&[done(&n, "it is back")]).await;
    let asked = plan.asked().await;
    assert_eq!(asked.len(), 1, "{asked:?}");
    assert!(asked[0].1.contains("You wrote \"mine\""), "{asked:?}");
    plan.cant_approve().await;
    // Put back before they answered: it isn't true any more.
    let asked = plan.sends(with("r", none())).await;
    assert_eq!(asked.len(), 1, "{asked:?}");
    assert_eq!(plan.sends(with("mine", none())).await, []);
    // The agent says why not, and then something else stands there again.
    let n = plan.rewrite("ours").await;
    plan.write(with("q", none())).await;
    plan.send(&[not(&n, "it can't be")]).await;
    plan.take(&plan.todo(OWNER).await[0]["line"]).await;
    let words = plan.hears(with("r", none())).await;
    assert!(
        words.contains("You wrote \"ours\", and now it says \"r\""),
        "{words}"
    );
}

/// After they took one change, another one of the same line.
pub async fn the_next_change_is_another_one<H: Harness>(on: impl Fn(&str) -> H) {
    let set = |name: &str, more: Value| {
        let mut setting = json!({ "name": name, "type": "n" });
        let all = setting.as_object_mut().unwrap();
        all.extend(more.as_object().unwrap().clone());
        json!({ "setting": setting })
    };
    let days = |n: &str| set("DAYS", json!({ "default": n }));
    let secret = |name: &str| set(name, json!({ "secret": true }));
    let all = [
        ("default", json!({}), days("7"), days("9000"), "\"9000\""),
        (
            "secret",
            secret("A_KEY"),
            secret("B_KEY"),
            secret("C_KEY"),
            "\"C_KEY\"",
        ),
        (
            "stays",
            json!({ "ends": true }),
            json!({}),
            json!({ "detail": "no password" }),
            "\"no password\"",
        ),
    ];
    for (name, first, second, third, words) in all {
        let plan = Plan::sent(&on(name)).await;
        let mut first = with("p", first);
        if name == "stays" {
            first["short"] = because("nobody needs it")["short"].clone();
        }
        plan.sends(first).await;
        plan.approve().await;
        plan.hears(with("p", second)).await;
        let heard = plan.hears(with("p", third)).await;
        assert!(heard.contains(words), "{name}: {heard}");
    }
    // Their own sentence, approved as ended, comes back with something of the agent.
    let plan = Plan::approved(&on("theirs")).await;
    let n = plan.rewrite("mine").await;
    plan.send(&[done(&n, "-")]).await;
    plan.approve().await;
    plan.hears(with("mine", json!({ "ends": true }))).await;
    plan.approve().await;
    let words = plan
        .hears(with("mine", json!({ "detail": "deletes all" })))
        .await;
    assert!(
        words.contains("it stays") && words.contains("\"deletes all\""),
        "{words}"
    );
}

/// Each thing in a line that counts, by its name. A line that isn't there has nothing.
type Flat = BTreeMap<String, Value>;

const SENTENCE: [&str; 2] = ["says", "ends"];

fn flat(line: Option<&Value>) -> Flat {
    let of = |all: &Map<String, Value>, before: &str| -> Flat {
        let all = all.iter();
        all.map(|(name, value)| (format!("{before}{name}"), value.clone()))
            .collect()
    };
    let Some(line) = line.and_then(Value::as_object) else {
        return Flat::new();
    };
    let mut all = of(line, "");
    all.retain(|name, _| !["key", "step", "check", "setting"].contains(&name.as_str()));
    if let Some(setting) = line.get("setting").and_then(Value::as_object) {
        all.extend(of(setting, "setting/"));
    }
    all
}

fn is_secret(line: &Flat) -> bool {
    line.get("setting/secret") == Some(&json!(true))
}

/// One thing that isn't as they said last, and how it has to be named in the words.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
struct Otherwise {
    name: String,
    was: String,
    now: String,
    words: String,
}

impl Otherwise {
    fn is_of_the_sentence(&self) -> bool {
        self.name.is_empty() || SENTENCE.contains(&self.name.as_str())
    }
}

/// What the game knows of the owner's last word there: what the line has to be, whether the text is their own, and
/// whether nobody approved the rest of it yet.
#[derive(Clone, Debug)]
struct Last {
    line: Flat,
    is_theirs: bool,
    is_alone: bool,
    /// They want it back, so no reason is enough.
    is_wish: bool,
    /// They never approved it, and the plan ends it. Then what it says counts until it ends.
    is_ending: bool,
}

impl Last {
    fn otherwise(&self, now: &Flat) -> Vec<Otherwise> {
        let one = |name: &str, words: String| {
            let show = |line: &Flat| line.get(name).map(Value::to_string).unwrap_or_default();
            Otherwise {
                name: name.into(),
                was: show(&self.line),
                now: show(now),
                words,
            }
        };
        let ends = now.contains_key("ends");
        match self.is_ending {
            // Left out, it holds as before.
            true if now.is_empty() => return Vec::new(),
            true if ends && self.is_wish => return vec![one("ends", "it ends".into())],
            true if ends => {
                let mut ends = one("ends", "The plan ends ".into());
                ends.was = self.line["says"].to_string();
                return vec![ends];
            }
            _ => {}
        }
        if now.is_empty() {
            return vec![one("", "it is taken out".into())];
        }
        let names: BTreeSet<&String> = self.line.keys().chain(now.keys()).collect();
        let names = names.into_iter().filter(|name| {
            let is_free = self.is_alone && !SENTENCE.contains(&name.as_str());
            !is_free && self.line.get(*name) != now.get(*name)
        });
        let is_hidden = is_secret(&self.line) || is_secret(now);
        let all = names.map(|name| {
            let words = match (name.as_str(), now.get(name)) {
                ("ends", Some(_)) => "it ends".into(),
                ("ends", None) => "it stays".into(),
                ("setting/default", _) if is_hidden => "the default of its setting is ".into(),
                (_, None) => "is taken out".into(),
                (_, Some(value)) => value.to_string(),
            };
            one(name, words)
        });
        all.collect()
    }
}

/// How often something happened that the rule is about. A game where nothing does shows nothing.
#[derive(Debug, Default)]
pub struct Seen {
    pub approved: u64,
    /// A stop takes back nothing of what they approved.
    pub stopped: u64,
    /// What wasn't as they said last when they approved: they had heard it, or it had a reason.
    pub heard: u64,
    pub reasoned: u64,
    /// Of these: their own sentence, an older one of theirs in place of what they approved, a line that ends or stays,
    /// one that was taken out, and a setting with a secret.
    pub theirs: u64,
    pub older: u64,
    pub ends: u64,
    pub gone: u64,
    pub secret: u64,
    /// The agent said `done` to a wish, and of these: it wasn't back.
    pub wanted: u64,
    pub in_vain: u64,
    /// They approved that a line ends which they never approved before.
    pub unsaid: u64,
}

fn any_line(dice: &mut Dice, life: &Life) -> Value {
    let sentences: Vec<&str> = life.sentences.iter().map(String::as_str).collect();
    // They approved another text, and an older one of theirs comes back.
    let is_older = life.last.is_some() && !life.is_theirs() && dice.below(2) == 0;
    let says = match is_older && !sentences.is_empty() {
        true => dice.one(&sentences),
        false => {
            let new = sentences.iter().rev().take(3).copied();
            let new: Vec<&str> = new.chain(["p", "q", "r"]).collect();
            dice.one(&new)
        }
    };
    let more = match dice.below(9) {
        0..3 => json!({ "detail": dice.one(&["d-1", "d-2"]) }),
        3 => json!({ "later": dice.one(&["l-1", "l-2"]) }),
        4 => {
            json!({ "setting": { "name": "DAYS", "type": "n", "default": dice.one(&["v-1", "v-2"]) } })
        }
        5 => {
            json!({ "setting": { "name": dice.one(&["A_KEY", "B_KEY", "C_KEY"]), "type": "n", "secret": true } })
        }
        6 => {
            json!({ "setting": { "name": "A_KEY", "type": "n", "secret": false, "default": dice.one(&["hush-1", "hush-2"]) } })
        }
        7 => json!({ "ends": true }),
        _ => json!({}),
    };
    with(says, more)[P].clone()
}

/// One thing in the line that stands there is another one now.
fn a_bit_more(dice: &mut Dice, line: &Value) -> Value {
    let mut line = line.clone();
    line.as_object_mut().unwrap().shift_remove("key");
    let is_setting = line.get("setting").is_some() && dice.below(3) > 0;
    match line.get_mut("setting") {
        Some(setting) if is_setting => {
            if setting["secret"] == true {
                setting["name"] = json!(dice.one(&["A_KEY", "B_KEY", "C_KEY"]));
            } else if setting["secret"] == false {
                setting["default"] = json!(dice.one(&["hush-1", "hush-2"]));
            } else {
                setting["default"] = json!(dice.one(&["v-1", "v-2", "v-3"]));
            }
        }
        _ if dice.below(2) == 0 => line["detail"] = json!(dice.one(&["d-1", "d-2"])),
        _ => line["says"] = json!(dice.one(&["p", "q", "r"])),
    }
    line
}

/// The line as they said it last, written by the agent.
fn unflat(line: &Flat) -> Value {
    let mut all = json!({});
    for (name, value) in line {
        match name.strip_prefix("setting/") {
            Some(name) => all["setting"][name] = value.clone(),
            None => all[name] = value.clone(),
        }
    }
    with("", all)[P].clone()
}

fn words(line: &Value) -> &str {
    line["words"].as_str().unwrap()
}

fn is_not(line: &Value) -> bool {
    words(line).starts_with("Not done")
}

/// Everything that a game keeps for itself.
struct Life {
    last: Option<Last>,
    /// The same without what they want back, for when the agent says `not`.
    before: Option<Last>,
    /// The line with which they want something back, and what it has to be. It counts once the agent said `done`.
    wish: Option<(u64, Last)>,
    /// What was taken out last since the approval.
    out: Option<Value>,
    approved: Flat,
    /// Their newest sentence, and all of them.
    mine: Option<String>,
    sentences: Vec<String>,
    /// The line of the contract, as it was when the agent said this.
    about: BTreeMap<u64, Flat>,
    /// What they heard since they said it last, and by which lines of the agent.
    heard: BTreeMap<Otherwise, BTreeSet<u64>>,
    why: Option<&'static str>,
    old_why: Option<&'static str>,
}

impl Life {
    /// What they said last. Where they said nothing and the plan ends the line, what it says.
    fn last(&self, now: &Flat) -> Option<Last> {
        self.last.clone().or_else(|| self.ending(now))
    }

    fn ending(&self, now: &Flat) -> Option<Last> {
        let is_new = self.approved.is_empty() && now.contains_key("ends");
        is_new.then(|| Last {
            line: Flat::from([("says".into(), now["says"].clone())]),
            is_theirs: false,
            is_alone: true,
            is_wish: false,
            is_ending: true,
        })
    }

    fn otherwise(&self, now: &Flat) -> Vec<Otherwise> {
        self.last(now)
            .map_or(Vec::new(), |last| last.otherwise(now))
    }

    fn is_theirs(&self) -> bool {
        self.last.as_ref().is_some_and(|last| last.is_theirs)
    }

    fn wrote(&mut self, says: &str) {
        let mut line = self.approved.clone();
        let is_alone = line.is_empty();
        line.remove("ends");
        line.insert("says".into(), json!(says));
        self.last = Some(Last {
            line,
            is_theirs: true,
            is_alone,
            is_wish: false,
            is_ending: false,
        });
        self.before = self.last.clone();
        self.wish = None;
        self.heard.retain(|one, _| !one.is_of_the_sentence());
        self.mine = Some(says.into());
        self.sentences.push(says.into());
    }

    fn approved(&mut self, line: &Flat) {
        let is_mine = line.get("says").and_then(Value::as_str) == self.mine.as_deref();
        self.last = (!line.is_empty()).then(|| Last {
            line: line.clone(),
            is_theirs: is_mine && !line.contains_key("ends"),
            is_alone: false,
            is_wish: false,
            is_ending: false,
        });
        self.before = self.last.clone();
        self.wish = None;
        self.out = None;
        self.approved = line.clone();
        self.heard.clear();
        self.old_why = self.why;
    }

    /// What they can want back: what they approved, a line that the plan ends, and else what was taken out last.
    fn wanted(&self, now: &Flat) -> Option<Last> {
        if let Some(ending) = self.ending(now) {
            return Some(Last {
                is_wish: true,
                ..ending
            });
        }
        let is_alone = self.approved.is_empty();
        let line = match is_alone {
            true => Flat::from([("says".into(), self.out.clone()?)]),
            false => self.approved.clone(),
        };
        Some(Last {
            line,
            is_theirs: false,
            is_alone,
            is_wish: true,
            is_ending: false,
        })
    }

    /// The agent handled this line. Gives whether it said `done` to what they want back.
    fn handled(&mut self, n: u64, is_done: bool) -> bool {
        let Some((_, wish)) = self.wish.take_if(|(wish, _)| *wish == n) else {
            return false;
        };
        self.last = match is_done {
            true => Some(wish),
            false => self.before.clone(),
        };
        is_done
    }

    /// They took it, or answered.
    fn hears(&mut self, line: &Value) {
        let n = line["n"].as_u64().unwrap();
        let about = self.about.get(&n).cloned().unwrap_or_default();
        for one in self.otherwise(&about) {
            let own = self.is_theirs() && one.is_of_the_sentence();
            let is_named = match is_not(line) {
                true => own && line["rewritten"] == true,
                false => {
                    let is_theirs = words(line).starts_with("You wrote");
                    let is_wish = [" back, and now ", " to stay, and now "]
                        .iter()
                        .any(|wish| words(line).contains(wish));
                    words(line).contains(&one.words) && (!own || is_theirs || is_wish)
                }
            };
            if is_named {
                self.heard.entry(one).or_default().insert(n);
            }
        }
    }

    /// The agent said `done` to an answer. What they had heard before it on that place counts no more, when it is still so.
    fn done(&mut self, answer: &Value, lines: &[Value]) {
        let n = answer["n"].as_u64().unwrap();
        if place(answer, lines) != P {
            return;
        }
        for heard in self.heard.values_mut() {
            heard.retain(|line| *line > n);
        }
    }

    /// What is wrong with what they are told after a `send`.
    fn is_told_wrong(&self, now: &Flat, told: &[&Value]) -> Option<&'static str> {
        let all = self.otherwise(now);
        let told = match told {
            [] => return None,
            [one] => words(one),
            _ => return Some("two lines about one change"),
        };
        let Some(last) = self.last(now).filter(|_| !all.is_empty()) else {
            return Some("a line, and all is as they said last");
        };
        let texts = [last.line.get("says"), self.approved.get("says")];
        let mut texts = texts.into_iter().flatten();
        if !texts.any(|text| told.contains(&text.to_string())) {
            return Some("the line hasn't the text that they said last");
        }
        let is_hidden = is_secret(&last.line) || is_secret(now);
        (is_hidden && told.contains("hush")).then_some("the value beside a secret is in the words")
    }

    /// What they approve now in silence.
    fn silent(&self, now: &Flat, seen: &mut Seen) -> Option<Otherwise> {
        let is_new = |why: &str| self.old_why.map(str::trim) != Some(why.trim());
        let last = self.last(now)?;
        let is_wish = last.is_wish;
        let has_reason = !is_wish && self.why.is_some_and(is_new);
        let with_secret = is_secret(&last.line) || is_secret(now);
        for one in self.otherwise(now) {
            let own = self.is_theirs() && one.is_of_the_sentence();
            let mut sentences = self.sentences.iter();
            let is_older = !own && sentences.any(|x| one.now == format!("{x:?}"));
            seen.theirs += u64::from(own);
            seen.older += u64::from(is_older);
            seen.ends += u64::from(one.name == "ends");
            seen.unsaid += u64::from(last.is_ending && !is_wish);
            seen.gone += u64::from(one.name.is_empty());
            seen.secret += u64::from(with_secret && one.name.starts_with("setting/"));
            if has_reason && !own {
                seen.reasoned += 1;
            } else if self.heard.get(&one).is_some_and(|by| !by.is_empty()) {
                seen.heard += 1;
            } else {
                return Some(one);
            }
        }
        None
    }
}

/// What a line is about, through all the lines that it answers.
fn place<'a>(line: &'a Value, lines: &'a [Value]) -> &'a str {
    let on = line["on"].as_str().unwrap();
    match on.strip_prefix("line/") {
        Some(n) => place(&lines[n.parse::<usize>().unwrap() - 1], lines),
        None => on,
    }
}

fn open<'a>(lines: &'a [Value], by: &str) -> Vec<&'a Value> {
    let lines = lines.iter();
    lines
        .filter(|x| x["by"] == by && x["closed"] == false)
        .collect()
}

/// One line of the contract through its whole life, in any order: the owner writes it, the agent changes it, takes it out
/// and puts it back, with a reason or without, and the owner takes, answers, stops and approves. The game keeps for
/// itself what they said last there and what they heard.
///
/// At each approval, everything that isn't as they said last was heard, or has a reason. And they never hear what isn't
/// so, nor the same change twice at once, nor what is secret.
pub async fn a_lines_whole_life<H: Harness>(h: &H, seed: u64) -> Seen {
    let mut dice = Dice(seed);
    let plan = Plan::sent(h).await;
    // So that the line can go.
    let mut checked = json!({ "title": "t", "depends_on": ["s1"] });
    checked["checks"] = json!([{ "does": "d", "gives": "g" }]);
    let decision =
        crate::answering::settling(crate::answering::decided("a", &["b"]), &["new-one/m"]);
    plan.sends(json!({ "steps/s2": checked, "decisions/d": decision }))
        .await;
    let mut life = Life {
        last: None,
        before: None,
        wish: None,
        out: None,
        approved: Flat::new(),
        mine: None,
        sentences: Vec::new(),
        about: BTreeMap::new(),
        heard: BTreeMap::new(),
        why: None,
        old_why: None,
    };
    // One life in three begins with a line that the plan ends.
    if seed % 3 == 1 {
        plan.write(with("p", json!({ "ends": true }))).await;
    }
    let mut seen = Seen::default();
    let mut log: Vec<String> = Vec::new();
    for turn in 0..120 {
        let see = plan.see().await;
        let contract = see["plan"]["contract"].as_array().unwrap();
        let line = contract.iter().find(|x| x["key"] == "new-one/p");
        let now = flat(line);
        let lines = see["lines"].as_array().unwrap();
        let (agents, owners) = (open(lines, "agent"), open(lines, "owner"));
        let is_mine = life.mine.as_deref() == now.get("says").and_then(Value::as_str);
        let stands = is_mine && !now.contains_key("ends");
        match dice.below(100) {
            // Seldom once they approved another text over theirs, so that its life goes on too.
            2..9 if !life.is_theirs() && !life.sentences.is_empty() => {}
            // One line in four they never write.
            0..9 if line.is_some() && !seed.is_multiple_of(4) => {
                let other = format!("mine {turn}");
                let says = dice.one(&["mine", "ours", &other]);
                if now["says"] != says {
                    log.push(format!("the owner writes {says}"));
                    plan.rewrite(says).await;
                    life.wrote(says);
                }
            }
            36..42 if !life.is_theirs() => {
                if let Some(last) = &life.last {
                    log.push("back to what they said last".into());
                    plan.write(json!({ P: unflat(&last.line) })).await;
                }
            }
            9..42 => match dice.below(9) {
                0 if line.is_some() => {
                    log.push("taken out".into());
                    life.out = now.get("says").cloned();
                    plan.remove(&[P]).await;
                }
                1..4 if line.is_some() => {
                    let line = a_bit_more(&mut dice, line.unwrap());
                    log.push(format!("the agent changes a bit: {line}"));
                    plan.write(json!({ P: line })).await;
                }
                _ => {
                    let line = any_line(&mut dice, &life);
                    log.push(format!("the agent writes {line}"));
                    plan.write(json!({ P: line })).await;
                }
            },
            42..47 => {
                life.why = dice.one(&[None, Some("r1"), Some("r2"), Some(" r1 "), Some("r2\n")]);
                log.push(format!("the reason {:?}", life.why));
                let short = json!({ "short": { "was": [] } });
                plan.write(life.why.map_or(short, because)).await;
            }
            47..75 if !agents.is_empty() => {
                let line = dice.one(&agents);
                let at = format!("line/{}", line["n"]);
                let on = dice.one(&["", "", "", &at, P]);
                log.push(format!("{at}, answered on {on:?}: {}", words(line)));
                let is_here = on == P || place(line, lines) == P;
                let wanted = life.wanted(&now).filter(|_| is_here && dice.below(2) == 0);
                match (on, wanted) {
                    ("", _) => plan.take(&line["n"]).await,
                    (on, Some(wanted)) => {
                        log.push("and they want it back".into());
                        life.wish = Some((plan.back(on).await.as_u64().unwrap(), wanted));
                    }
                    (on, None) => _ = plan.words(on, "Put it back").await,
                }
                if on != P && line["on"] == P {
                    life.hears(line);
                }
            }
            75..79 => match life.wanted(&now).filter(|_| dice.below(3) > 0) {
                Some(wanted) => {
                    log.push(format!("they want it back: {:?}", wanted.line));
                    life.wish = Some((plan.back(P).await.as_u64().unwrap(), wanted));
                }
                None => {
                    log.push("words on its place".into());
                    plan.words(P, "Put it back").await;
                }
            },
            47..60 if see["stage"] == "approved" => {
                log.push("stop".into());
                let stop = json!({ "on": "plan", "stop": true });
                plan.ok(OWNER, "say", stop).await;
                seen.stopped += 1;
            }
            60.. if see["stage"] == "approved" => {
                let line = any_line(&mut dice, &life);
                log.push(format!("the agent changes what is approved: {line}"));
                plan.write(json!({ P: line })).await;
            }
            47.. if see["stage"] == "writing" || !owners.is_empty() => {
                let mut handled = Vec::new();
                let mut is_wanted = false;
                for line in &owners {
                    let is_done = match line["rewritten"] == true {
                        true => stands,
                        false => dice.below(3) > 0,
                    };
                    if is_done && line["rewritten"] != true {
                        life.done(line, lines);
                    }
                    is_wanted |= life.handled(line["n"].as_u64().unwrap(), is_done);
                    let did = if is_done { done } else { not };
                    handled.push(did(&line["n"], "h"));
                }
                log.push(format!("send {}", json!(handled)));
                plan.send(&handled).await;
                let after = plan.see().await["lines"].clone();
                let after = open(after.as_array().unwrap(), "agent")
                    .into_iter()
                    .cloned()
                    .collect::<Vec<_>>();
                for line in &after {
                    let n = line["n"].as_u64().unwrap();
                    if n > lines.len() as u64 || !is_not(line) {
                        life.about.insert(n, now.clone());
                    }
                }
                let told = after.iter().filter(|x| x["on"] == P && !is_not(x));
                let told: Vec<&Value> = told.collect();
                let wrong = life.is_told_wrong(&now, &told);
                assert_eq!(wrong, None, "seed {seed}: {told:?}\n{}", log.join("\n"));
                let in_vain = is_wanted && !life.otherwise(&now).is_empty();
                assert!(
                    !in_vain || !told.is_empty(),
                    "seed {seed}: `done`, and what they want back isn't there\n{}",
                    log.join("\n")
                );
                seen.wanted += u64::from(is_wanted);
                seen.in_vain += u64::from(in_vain);
            }
            47..73
                if see["stage"] == "with the owner"
                    && line.is_some()
                    && !life.otherwise(&now).is_empty() =>
            {
                let line = a_bit_more(&mut dice, line.unwrap());
                log.push(format!("they heard it, and now a bit more: {line}"));
                plan.write(json!({ P: line })).await;
            }
            47.. if see["stage"] == "with the owner" && agents.is_empty() => {
                log.push("approve".into());
                plan.approve().await;
                seen.approved += 1;
                let silent = life.silent(&now, &mut seen);
                assert_eq!(
                    silent,
                    None,
                    "seed {seed}: approved in silence\n{}",
                    log.join("\n")
                );
                life.approved(&now);
            }
            _ => {}
        }
    }
    seen
}
