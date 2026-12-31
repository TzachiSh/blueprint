//! The stories of the owner's half, as contract/trial/story.py tells them: what they say reaches the agent and
//! comes back as a line of the contract, and one approval is for the whole.
//! Each one begins on a store with nothing in it, so each gets a harness of its own.

use crate::{
    passes::Harness,
    planning::{AGENT, OWNER, Plan, decision, full, line, step},
    way_in::{PAGE, Quiet, open},
};
use blueprint_core::{
    Core, Parts, VERSION,
    ports::{After, Done, Line, Lined, Place, Record, Refused, Store, Version, Which},
};
use serde_json::{Value, json};
use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::{SystemTime, UNIX_EPOCH},
};

pub(crate) const P: &str = "contract/new-one/p";
pub(crate) const M: &str = "contract/new-one/m";
pub(crate) const D: &str = "decisions/d";

pub(crate) fn done(n: &Value, how: &str) -> Value {
    json!({ "n": n, "did": "done", "how": how })
}

pub(crate) fn not(n: &Value, how: &str) -> Value {
    json!({ "n": n, "did": "not", "how": how })
}

/// What the agent decided for something else, with the other ways.
pub(crate) fn decided(what: &str, ways: &[&str]) -> Value {
    let mut decision = decision(json!(what), json!("b"));
    let ways = ways.iter().map(|w| json!({ "says": w, "means": "-" }));
    decision["instead"] = ways.collect();
    decision
}

pub(crate) fn settling(mut decision: Value, lines: &[&str]) -> Value {
    decision["settles"] = json!(lines);
    decision
}

impl<S: Store> Plan<S> {
    pub(crate) async fn todo(&self, by: (&'static str, &'static str)) -> Value {
        let answer = self.ok(by, "todo", json!({})).await;
        answer["result"][0]["what"].clone()
    }

    pub(crate) async fn write(&self, set: Value) -> Value {
        let rev = self.see().await["rev"].clone();
        let write = json!({ "rev": rev, "set": set });
        self.ok(AGENT, "write", write).await
    }

    pub(crate) async fn remove(&self, places: &[&str]) -> Value {
        let rev = self.see().await["rev"].clone();
        let write = json!({ "rev": rev, "remove": places });
        self.ok(AGENT, "write", write).await
    }

    pub(crate) async fn send(&self, handled: &[Value]) -> Value {
        let rev = self.see().await["rev"].clone();
        let send = json!({ "rev": rev, "handled": handled });
        self.ok(AGENT, "send", send).await
    }

    async fn cant_send(&self, handled: &[Value], says: &str) {
        let before = self.see().await;
        let send = json!({ "rev": before["rev"], "handled": handled });
        let why = self.no(AGENT, "send", send).await;
        let text = why["says"].as_str().unwrap();
        assert!(text.contains(says), "{why}");
        // It names the line, and repeats nothing of what either side wrote.
        assert!(!text.contains('"'), "{why}");
        assert_eq!(self.see().await, before, "a refused ask changed something");
    }

    /// What `saw` is for this place on the screen of now.
    async fn mark(&self, on: &str) -> Value {
        self.see().await["marks"][on].clone()
    }

    async fn look(&self) {
        let say = json!({ "on": D, "seen": true, "saw": self.mark(D).await });
        self.ok(OWNER, "say", say).await;
    }

    pub(crate) async fn choose(&self, way: &str) -> Value {
        let say = json!({ "on": D, "choose": way, "saw": self.mark(D).await });
        self.ok(OWNER, "say", say).await["n"].clone()
    }

    pub(crate) async fn words(&self, on: &str, words: &str) -> Value {
        let say = json!({ "on": on, "words": words });
        self.ok(OWNER, "say", say).await["n"].clone()
    }

    /// Their own sentence in place of the line `p`.
    pub(crate) async fn rewrite(&self, says: &str) -> Value {
        let say = json!({ "on": P, "says": says, "saw": self.mark(P).await });
        self.ok(OWNER, "say", say).await["n"].clone()
    }

    pub(crate) async fn take(&self, n: &Value) {
        let say = json!({ "on": format!("line/{n}"), "taken": true });
        self.ok(OWNER, "say", say).await;
    }

    pub(crate) async fn approve(&self) -> Value {
        let saw = self.see().await["view"].clone();
        self.ok(OWNER, "approve", json!({ "saw": saw })).await
    }

    pub(crate) async fn cant_approve(&self) {
        let saw = self.see().await["view"].clone();
        self.no(OWNER, "approve", json!({ "saw": saw })).await;
    }

    /// Sent, looked at and approved: `rev` is 2.
    pub(crate) async fn approved<H: Harness<Store = S>>(h: &H) -> Self {
        let plan = Self::sent(h).await;
        plan.look().await;
        plan.approve().await;
        plan
    }

    /// What this line of the contract says now.
    async fn now(&self, key: &str) -> Value {
        let plan = self.see().await["plan"].clone();
        let mut lines = plan["contract"].as_array().unwrap().iter();
        lines.find(|x| x["key"] == key).unwrap()["says"].clone()
    }
}

fn is_approve(todo: &Value) -> bool {
    todo.as_array().is_some_and(|all| all.len() == 1) && todo[0].get("approve").is_some()
}

pub async fn another_way_and_back<H: Harness>(on: impl Fn(&str) -> H) {
    // The last choice counts, and the way that the agent decided is one too.
    let plan = Plan::sent(&on("back")).await;
    plan.write(json!({ D: decided("a", &["b", "c"]) })).await;
    plan.send(&[]).await;
    plan.choose("b").await;
    let n = plan.choose("c").await;
    let todo = plan.todo(AGENT).await;
    let chosen = json!([{ "line": n, "on": D, "words": "c", "chosen": true }]);
    assert_eq!(todo, chosen);
    plan.cant_approve().await;
    plan.choose("a").await;
    assert_eq!(plan.todo(AGENT).await, Value::Null);
    plan.approve().await;

    let plan = Plan::sent(&on("not")).await;
    let say = json!({ "on": D, "choose": "z", "saw": plan.mark(D).await });
    assert_eq!(plan.no(OWNER, "say", say).await["field"], "choose");
    let n = plan.choose("b").await;
    plan.cant_send(&[], "not handled yet: 1").await;
    // Everything that is wrong, at once.
    let wrong = [done(&json!(8), "x"), done(&json!(9), "x")];
    let says = "line 8 isn't open. line 9 isn't open. not handled yet: 1";
    plan.cant_send(&wrong, says).await;
    plan.send(&[not(&n, "it breaks the orders")]).await;
    let todo = plan.todo(OWNER).await;
    let words = todo[0]["words"].as_str().unwrap();
    assert!(words.contains("Not done, your line 1: it breaks the orders"));
    let line = &plan.see().await["lines"][1];
    assert_eq!((&line["answers"], line.get("change")), (&n, None), "{line}");
    plan.cant_approve().await;
}

/// `done` is refused until a line that settles the decision says something else. The list alone, the decision
/// taken out, the example of a line or a line that settles nothing are no such change.
pub async fn done_only_when_the_contract_changed<H: Harness>(on: impl Fn(&str) -> H) {
    let plan = Plan::sent(&on("same")).await;
    let n = plan.choose("b").await;
    let same = "new-one/p says the same as before";
    let done = [done(&n, "for b")];
    plan.cant_send(&done, same).await;
    plan.write(json!({ D: decided("b", &["a"]) })).await;
    plan.cant_send(&done, same).await;
    let mut example = line("p", "s2");
    example["check"]["gives"] = json!("something else");
    plan.write(json!({ P: example, M: line("other", "s1") }))
        .await;
    plan.cant_send(&done, same).await;
    plan.write(json!({ P: line("for b", "s2") })).await;
    plan.send(&done).await;
    let see = plan.see().await;
    let said = &see["lines"][0];
    let handled = (&said["did"], &said["how"], &said["handled_rev"]);
    assert_eq!(handled, (&json!("done"), &json!("for b"), &see["rev"]));
    plan.approve().await;

    let plan = Plan::sent(&on("list")).await;
    let n = plan.choose("b").await;
    let done = [self::done(&n, "-")];
    let other = settling(decided("b", &["a"]), &["new-one/m"]);
    plan.write(json!({ D: other })).await;
    plan.cant_send(&done, "says the same as before").await;
    plan.remove(&[D]).await;
    plan.cant_send(&done, "says the same as before").await;
    // Saying why not always goes, and the owner hears it.
    plan.send(&[not(&n, "it can't be")]).await;
    assert_eq!(plan.todo(OWNER).await[0]["on"], D);

    // The decision is out, so nothing says that way any more, also when its line changed.
    let plan = Plan::sent(&on("out")).await;
    let n = plan.choose("b").await;
    plan.remove(&[D]).await;
    plan.write(json!({ P: line("for b", "s2") })).await;
    let isnt = "`decided` isn't the way that the owner took";
    plan.cant_send(&[self::done(&n, "the line says it")], isnt)
        .await;
    plan.send(&[not(&n, "there is nothing to decide any more")])
        .await;

    // What other code relies on, and a setting, are a part of the line.
    let setting = json!({ "name": "HOURS", "type": "a number", "default": "24" });
    for (field, value) in [
        ("detail", json!("DELETE /p gives 204")),
        ("setting", setting),
    ] {
        let plan = Plan::sent(&on(field)).await;
        let n = plan.choose("b").await;
        let mut changed = line("p", "s2");
        changed[field] = value;
        plan.write(json!({ P: changed })).await;
        plan.cant_send(&[self::done(&n, "-")], isnt).await;
        plan.write(json!({ D: decided("b", &["a"]) })).await;
        plan.send(&[self::done(&n, "-")]).await;
    }

    // A new line that settles it is a change.
    let plan = Plan::sent(&on("new")).await;
    let n = plan.choose("b").await;
    let new = settling(decided("b", &["a"]), &["new-one/q"]);
    plan.write(json!({ D: new, "contract/new-one/q": line("for b", "s2") }))
        .await;
    plan.send(&[self::done(&n, "a line of its own")]).await;
}

pub async fn a_decision_written_anew_wasnt_looked_at<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    plan.look().await;
    let approve = json!([{ "approve": 1, "handled": [] }]);
    assert_eq!(plan.todo(OWNER).await, approve);
    plan.write(json!({ D: decided("delete all", &["b"]) }))
        .await;
    plan.send(&[]).await;
    assert_eq!(plan.todo(OWNER).await[0]["not looked at"], json!(["d"]));
    plan.remove(&[D]).await;
    let gone = json!([{ "decision": "d", "was": "delete all" }]);
    assert_eq!(plan.see().await["gone"], gone);
    let mut huge = decided("a", &["b"]);
    huge["weight"] = json!("huge");
    for wrong in [settling(decided("a", &["b"]), &[]), huge] {
        let write = json!({ "rev": 3, "set": { D: wrong } });
        plan.no(AGENT, "write", write).await;
    }
}

pub async fn answer_of_the_agent_is_announced<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    plan.look().await;
    let n = plan.words("plan", "does it delete files?").await;
    // The same line twice in one round, also when it is written in another way.
    let twice = [done(&n, "yes"), done(&json!(1.0), "no")];
    plan.cant_send(&twice, "line 1 stands there twice").await;
    plan.send(&[done(&n, "yes, all")]).await;
    let approve = json!([{ "approve": 1, "handled": [1] }]);
    assert_eq!(plan.todo(OWNER).await, approve);
    plan.approve().await;
    let n = plan.words("plan", "ok").await;
    // A number written as 2.0 is the same line, and isn't dropped.
    assert_eq!(n, 2);
    plan.send(&[done(&json!(2.0), "-")]).await;
    let approve = json!([{ "approve": 2, "handled": [2] }]);
    assert_eq!(plan.todo(OWNER).await, approve);
    // What isn't open can't be handled, whichever way the number is written.
    for n in [json!(2), json!(9.0)] {
        plan.cant_send(&[done(&n, "-")], "isn't open").await;
    }
}

pub async fn answer_that_came_after_the_screen<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    plan.look().await;
    let n = plan.words("plan", "deletes files?").await;
    let old = plan.see().await["view"].clone();
    plan.send(&[done(&n, "yes, all")]).await;
    let why = plan.no(OWNER, "approve", json!({ "saw": old })).await;
    assert_eq!(why["field"], "saw", "{why}");
    plan.approve().await;
}

pub async fn extensions<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let old = plan.see().await["view"].clone();
    let own = json!({ "when_offline": "continue", "deep": { "n": [1] } });
    plan.write(json!({ "extensions/claude-plugin": own, "extensions/other": { "x": 1 } }))
        .await;
    plan.send(&[]).await;
    let see = plan.see().await;
    assert_eq!(see["plan"]["extensions"]["claude-plugin"], own);
    plan.look().await;
    plan.write(json!({ "extensions/other": { "x": 1, "y": 0 } }))
        .await;
    plan.send(&[]).await;
    let approve = json!([{ "approve": 3, "handled": [] }]);
    assert_eq!(plan.todo(OWNER).await, approve);
    plan.write(json!({ "extensions/other": { "x": 1 } })).await;
    plan.send(&[]).await;
    plan.no(OWNER, "approve", json!({ "saw": old })).await;
    plan.approve().await;
    let kept = |see: &Value| see["approved"]["plan"]["extensions"]["other"].clone();
    assert_eq!(kept(&plan.see().await), json!({ "x": 1 }));

    plan.write(json!({ "extensions/other": { "x": 2 } })).await;
    let see = plan.see().await;
    assert_eq!(see["stage"], "writing");
    assert_eq!(see["changed"], json!(["extensions/other"]));
    assert_eq!(kept(&see), json!({ "x": 1 }));
    plan.remove(&["extensions/other"]).await;
    let left = plan.see().await["plan"]["extensions"].clone();
    assert_eq!(left.as_object().unwrap().len(), 1, "{left}");
    plan.remove(&["extensions/claude-plugin"]).await;
    let see = plan.see().await;
    assert!(see["plan"].get("extensions").is_none(), "{see}");
    for (place, value) in [
        ("extensions", json!({ "a": { "x": 1 } })),
        ("extensions/Not OK", json!({ "x": 1 })),
        ("extensions/a", json!({})),
        ("extensions/a", json!(3)),
        ("extensions/a", json!({ "x": "y".repeat(5000) })),
        ("extensions/a/b", json!({ "x": 1 })),
    ] {
        let write = json!({ "rev": see["rev"], "set": { place: value } });
        plan.no(AGENT, "write", write).await;
    }
    let write = json!({ "rev": see["rev"], "set": { "extensions/page": { "x": 1 } } });
    plan.no(OWNER, "write", write).await;
    // Blueprint never acts on them.
    plan.write(json!({ "extensions/a": { "approve": true, "place": "approved" } }))
        .await;
    assert_eq!(plan.see().await["stage"], "writing");
}

pub async fn looking_doesnt_open_it_again<H: Harness>(h: &H) {
    let plan = Plan::approved(h).await;
    plan.look().await;
    assert_eq!(plan.see().await["stage"], "approved");
}

pub async fn misclick<H: Harness>(h: &H) {
    let plan = Plan::approved(h).await;
    plan.choose("b").await;
    assert_eq!(plan.see().await["stage"], "with the owner");
    plan.choose("a").await;
    assert_eq!(plan.todo(AGENT).await, Value::Null);
    assert!(is_approve(&plan.todo(OWNER).await));
    plan.approve().await;
}

/// Looking says nothing about a choice, whichever of the two arrives first.
pub async fn looking_leaves_the_choice<H: Harness>(on: impl Fn(&str) -> H) {
    for first in ["choose", "seen"] {
        let plan = Plan::sent(&on(first)).await;
        let saw = plan.mark(D).await;
        let look = json!({ "on": D, "seen": true, "saw": saw });
        let choose = json!({ "on": D, "choose": "b", "saw": saw });
        let presses = match first {
            "choose" => [choose, look],
            _ => [look, choose],
        };
        for press in presses {
            plan.ok(OWNER, "say", press).await;
        }
        let chosen = json!([{ "line": 1, "on": D, "words": "b", "chosen": true }]);
        assert_eq!(plan.todo(AGENT).await, chosen);
        plan.cant_approve().await;
    }
}

/// The way that the agent decided is a choice too. It takes back what they chose before, and there is nothing to do for
/// it: no line, no number, and an approved plan stays approved.
pub async fn the_agents_own_way<H: Harness>(on: impl Fn(&str) -> H) {
    let choose = async |plan: &Plan<H::Store>| {
        let say = json!({ "on": D, "choose": "a", "saw": plan.mark(D).await });
        let answer = plan.ok(OWNER, "say", say).await;
        assert!(answer.get("n").is_none(), "{answer}");
    };
    let plan = Plan::sent(&on("sent")).await;
    choose(&plan).await;
    let see = plan.see().await;
    assert_eq!(see["lines"], json!([]));
    // They looked at it.
    assert_eq!(see["seen"]["d"]["saw"], see["marks"][D]);
    let words = plan.words(D, "why not both?").await;
    plan.choose("b").await;
    choose(&plan).await;
    let lines = plan.see().await["lines"].clone();
    assert_eq!(lines.as_array().unwrap().len(), 2, "{lines}");
    assert_eq!(lines[1]["did"], "taken back");
    // Their words are no choice.
    assert_eq!(plan.todo(AGENT).await[0]["line"], words);

    let plan = Plan::approved(&on("approved")).await;
    choose(&plan).await;
    let see = plan.see().await;
    assert_eq!(
        (&see["stage"], &see["lines"]),
        (&json!("approved"), &json!([]))
    );

    // It stands among the other ways as well: it is still the agent's own.
    let plan = Plan::sent(&on("twice")).await;
    plan.write(json!({ D: decided("a", &["a", "b"]) })).await;
    plan.send(&[]).await;
    plan.choose("b").await;
    choose(&plan).await;
    assert_eq!(plan.todo(AGENT).await, Value::Null);
}

pub async fn old_screen_choice<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let old = plan.mark(D).await;
    plan.write(json!({ D: decided("other", &["b"]) })).await;
    for press in [
        json!({ "on": D, "choose": "b", "saw": old }),
        json!({ "on": D, "seen": true, "saw": old }),
    ] {
        let why = plan.no(OWNER, "say", press).await;
        assert_eq!(why["field"], "saw", "{why}");
    }
}

pub async fn one_plan_that_cant_be_read<H: Harness>(h: &H) {
    let Plan { world, name, n } = Plan::sent(h).await;
    let ask = |name: &str, id: &str| json!({ "v": VERSION, "id": id, "do": name, "project": "p", "plan": "bad" });
    let mut write = ask("write", "b1");
    write["args"] = json!({ "rev": 0, "set": { "title": "t" } });
    let answer = world.core.ask(AGENT.0, AGENT.1, write).await;
    assert_eq!(answer["ok"], true, "{answer}");
    let spoil = async {
        let place = Place {
            kind: "plan",
            project: "p".into(),
            key: "bad".into(),
        };
        h.spoil(&place).await.expect("it is spoiled");
    };
    let world = world.again(h, spoil).await;
    let plan = Plan { world, name, n };
    let list = plan.ok(OWNER, "list", json!({})).await;
    // Its line was saved before it broke, so only what reads it whole finds it. And it hides no other.
    assert_eq!(list["result"][0]["plan"], "x");
    assert_eq!(list["result"][1]["plan"], "bad");
    let todo = plan.ok(OWNER, "todo", json!({})).await;
    assert_eq!(todo["unreadable"], json!(["bad"]));
    assert!(is_approve(&plan.todo(OWNER).await));
    let core = &plan.world.core;
    let answer = core.ask(PAGE, "", ask("read", "b2")).await;
    assert_eq!(answer["why"]["code"], "plan_unreadable");
    assert_eq!(
        answer["why"]["says"],
        "This plan is here, but can't be read"
    );
    // Nobody writes over it, or drops it.
    let answer = core.ask(PAGE, "", ask("drop", "b3")).await;
    assert_eq!(answer["why"]["code"], "plan_unreadable");
    assert_eq!(
        answer["why"]["says"],
        "This plan is here, but can't be read"
    );
}

pub async fn one_press_approves_the_whole<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let rev = plan.approve().await["rev"].clone();
    let see = plan.see().await;
    assert_eq!(see["approved"]["not_looked_at"], json!(["d"]));
    assert_eq!((&see["approved"]["rev"], &see["rev"]), (&rev, &rev));
    assert_eq!(see["approved"]["plan"], see["plan"]);
    let build = json!([{ "rev": rev, "build": ["s1"] }]);
    assert_eq!(plan.todo(AGENT).await, build);
    plan.cant_send(&[], "it is approved").await;
    plan.cant_approve().await;
}

pub async fn order_of_fields_doesnt_matter<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    plan.look().await;
    let marks = plan.see().await["marks"].clone();
    let turned = |value: Value| -> Value {
        let all = value.as_object().unwrap().iter().rev();
        all.map(|(k, v)| (k.clone(), v.clone()))
            .collect::<serde_json::Map<_, _>>()
            .into()
    };
    let same = decision(json!("a"), json!("b"));
    plan.write(json!({ D: turned(same), M: turned(line("m", "s1")) }))
        .await;
    assert_eq!(plan.see().await["marks"], marks);
    plan.send(&[]).await;
    let approve = json!([{ "approve": 2, "handled": [] }]);
    assert_eq!(plan.todo(OWNER).await, approve);
}

/// Saves, and then breaks, once.
struct Breaks<S>(S, AtomicBool);
impl<S: Store> Store for Breaks<S> {
    async fn add(&self, done: Done, records: Vec<Record>) -> Result<(), Refused> {
        self.0.add(done, records).await?;
        match self.1.swap(false, Ordering::SeqCst) {
            true => Err(Refused::Unknown("the line was cut".into())),
            false => Ok(()),
        }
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
        self.0.line(lines).await
    }
    async fn find(&self, who: &str, id: &str) -> Result<Option<Done>, Refused> {
        self.0.find(who, id).await
    }
}

/// Whatever the owner presses: it may have been saved, the same ask with the same id tells, and it counts once.
pub async fn saved_and_then_it_broke<H: Harness>(on: impl Fn(&str) -> H) {
    for name in ["words", "choose", "says", "approve", "drop"] {
        let h = on(name);
        let plan = Plan::sent(&h).await;
        let see = plan.see().await;
        drop(plan);
        let saw = |on: &str| see["marks"][on].clone();
        let (what, args) = match name {
            "words" => ("say", json!({ "on": "plan", "words": "hi" })),
            "choose" => ("say", json!({ "on": D, "choose": "b", "saw": saw(D) })),
            "says" => ("say", json!({ "on": P, "says": "mine", "saw": saw(P) })),
            "approve" => (name, json!({ "saw": see["view"] })),
            _ => (name, json!({})),
        };
        let store = Breaks(open(&h).await, AtomicBool::new(true));
        let core = Core::open(store, Quiet, Parts::default()).await;
        let (core, _) = core.expect("it starts");
        let ask = json!({ "v": VERSION, "id": "once", "do": what, "project": "p", "plan": "x", "args": args });
        let answer = core.ask(PAGE, "", ask.clone()).await;
        let instead = answer["why"]["instead"].as_str().unwrap_or_default();
        assert!(instead.contains("same id"), "{name}: {answer}");
        let first = core.ask(PAGE, "", ask.clone()).await;
        assert_eq!(first["ok"], true, "{name}: {first}");
        // Also after another start.
        drop(core);
        let core = Core::open(open(&h).await, Quiet, Parts::default()).await;
        let (core, _) = core.expect("it starts");
        assert_eq!(core.ask(PAGE, "", ask).await, first, "{name}");
        let read = json!({ "v": VERSION, "id": "r", "do": "read", "project": "p", "plan": "x" });
        let see = core.ask(PAGE, "", read).await["result"].clone();
        let lines = see["lines"].as_array().unwrap();
        match name {
            "approve" => assert_eq!(
                (&see["stage"], &see["rev"]),
                (&json!("approved"), &json!(2))
            ),
            "drop" => assert_eq!(see["stage"], "dropped"),
            _ => assert_eq!((lines.len(), &lines[0]["n"]), (1, &first["n"]), "{name}"),
        }
    }
}

pub async fn settings<H: Harness>(h: &H) {
    let with = |setting: Value| {
        let mut line = line("How long somebody stays signed in", "s2");
        line["setting"] = setting;
        line
    };
    let hours = "contract/new-one/hours";
    let plan = Plan::sent(h).await;
    plan.look().await;
    let setting = json!({ "name": "SESSION_HOURS", "type": "a number of hours", "default": "24" });
    plan.write(json!({ hours: with(setting) })).await;
    plan.send(&[]).await;
    plan.approve().await;
    let approved = plan.see().await["approved"]["plan"]["contract"].clone();
    assert_eq!(approved[2]["setting"]["default"], "24");
    plan.remove(&[hours]).await;
    let gone = json!([{ "line": "new-one/hours", "was": "How long somebody stays signed in" }]);
    assert_eq!(plan.see().await["gone"], gone);
    let secret = json!({ "name": "DB_PASSWORD", "type": "text", "secret": true });
    plan.write(json!({ "contract/new-one/db": with(secret) }))
        .await;
    let rev = plan.see().await["rev"].clone();
    for more in [
        json!({ "name": "DB_PASSWORD", "default": "hunter2" }),
        json!({ "name": "PAY", "secret": true, "default": "hunter2" }),
        json!({ "name": "stripe_api_key", "default": "hunter2" }),
        json!({ "name": "STRIPE_KEY", "value": "hunter2" }),
        json!({ "name": "SMTP_PASS", "default": "hunter2" }),
        json!({ "name": "X", "secret": true, "value": "hunter2" }),
        json!({ "name": "DB_PASSWORD", "default": "1234" }),
        json!({ "name": "STORE", "default": "mysql://root:hunter2@host/db" }),
        json!({ "name": "MAILBOX", "password": "hunter2" }),
        json!({ "name": "STORE", "value": "mysql://root:hunter2@h/db" }),
        json!({ "name": "SMTP_PW", "default": "hunter2" }),
        json!({ "name": "DOOR_PIN", "default": "1234" }),
        json!({ "name": "AI", "default": "sk-proj-hunter2" }),
        json!({ "name": "X", "default": ["hunter2"] }),
        json!({ "name": "X", "type": ["hunter2"] }),
    ] {
        let mut setting = json!({ "type": "text" });
        let more = more.as_object().unwrap().clone();
        setting.as_object_mut().unwrap().extend(more);
        let write = json!({ "rev": rev, "set": { "contract/new-one/x": with(setting) } });
        let why = plan.no(AGENT, "write", write).await;
        assert!(!why.to_string().contains("hunter2"), "{why}");
        let field = why["field"].as_str().unwrap();
        assert!(field.starts_with("contract/new-one/x"), "{why}");
    }
    let tokens = json!({ "name": "MAX_TOKENS", "type": "a number", "default": "unlimited", "secret": false });
    let show =
        json!({ "name": "SHOW_PASSWORD", "type": "yes or no", "default": "no", "secret": false });
    plan.write(
        json!({ "contract/new-one/limit": with(tokens), "contract/new-one/show": with(show) }),
    )
    .await;
}

pub async fn taken_out_line_shows<H: Harness>(h: &H) {
    let plan = Plan::approved(h).await;
    let write = json!({ "rev": 2, "remove": [P], "set": {
        "short": because("new-one/p", "easy says it"),
        "contract/new-one/q": line("easy", "s2"),
        "steps/s2": { "title": "delete all", "depends_on": [] },
        D: settling(decided("a", &["b"]), &["new-one/q"]),
    } });
    plan.ok(AGENT, "write", write).await;
    plan.send(&[]).await;
    let see = plan.see().await;
    assert_eq!(see["gone"], json!([{ "line": "new-one/p", "was": "p" }]));
    let changed = json!([P, "contract/new-one/q", D, "short", "steps/s2"]);
    assert_eq!(see["changed"], changed);
    plan.approve().await;
    let see = plan.see().await;
    assert_eq!((&see["gone"], &see["changed"]), (&json!([]), &json!([])));
}

/// The short text with the reason for one line that isn't as it was approved.
fn because(line: &str, why: &str) -> Value {
    json!({ "was": [{ "line": line, "name": "n", "why": why }] })
}

impl<S: Store> Plan<S> {
    /// What the agent says to the owner and is open: where, and the words.
    pub(crate) async fn asked(&self) -> Vec<(String, String)> {
        let lines = self.see().await["lines"].clone();
        let open = lines.as_array().unwrap().iter();
        let open = open.filter(|line| line["by"] == "agent" && line["closed"] == false);
        let text = |value: &Value| value.as_str().unwrap().to_string();
        open.map(|line| (text(&line["on"]), text(&line["words"])))
            .collect()
    }

    /// Writes and sends it. Gives what is open for the owner then.
    pub(crate) async fn sends(&self, set: Value) -> Vec<(String, String)> {
        self.write(set).await;
        self.send(&[]).await;
        self.asked().await
    }
}

fn no_reason(on: &str, words: &str) -> Vec<(String, String)> {
    vec![(on.into(), format!("{words}. The agent gave no reason"))]
}

/// Nothing that the owner approved changes without a word. `send` goes through all the same, and they can't approve
/// before they took it, answered, or the agent gave the reason.
pub async fn what_was_approved_doesnt_go_without_a_reason<H: Harness>(on: impl Fn(&str) -> H) {
    // They approved nothing yet, so nothing needs a reason.
    let plan = Plan::sent(&on("reason")).await;
    let free = plan.sends(json!({ P: line("early", "s2") })).await;
    assert_eq!(free, []);
    plan.sends(json!({ P: line("p", "s2") })).await;
    plan.approve().await;

    let says = |new: &str| no_reason(P, &format!("You approved \"p\", and now it says \"{new}\""));
    let other = json!({ P: line("q", "s2") });
    assert_eq!(plan.sends(other).await, says("q"));
    plan.cant_approve().await;
    // Once, however often it is sent.
    plan.send(&[]).await;
    assert_eq!(plan.asked().await, says("q"));
    // The reason comes after all, and goes again.
    let short = json!({ "short": because("new-one/p", "nobody used it") });
    assert_eq!(plan.sends(short).await, []);
    assert_eq!(plan.see().await["lines"][0]["did"], "taken back");
    let nothing = json!({ "short": { "gets": "a" } });
    assert_eq!(plan.sends(nothing).await, says("q"));
    // They took it. Another text is another matter.
    plan.take(&json!(2)).await;
    plan.send(&[]).await;
    assert_eq!(plan.asked().await, []);
    assert_eq!(plan.sends(json!({ P: line("r", "s2") })).await, says("r"));
    // `done` to their answer, and it is still so.
    let n = plan.words("line/3", "put it back").await;
    plan.send(&[done(&n, "it is back")]).await;
    assert_eq!(plan.asked().await, says("r"));
    let n = plan.words("line/5", "put it back!").await;
    plan.send(&[not(&n, "it can't be")]).await;
    let asked = plan.asked().await;
    assert_eq!(asked.len(), 1, "{asked:?}");
    assert!(asked[0].1.contains("Not done, your line 6"), "{asked:?}");
    plan.take(&json!(7)).await;
    // Now it is as it was, and the reason that was approved with it doesn't count for the next change.
    let back = json!({ P: line("p", "s2"), "short": because("new-one/p", "old") });
    assert_eq!(plan.sends(back).await, []);
    plan.approve().await;
    let again = json!({ P: line("s", "s2") });
    assert_eq!(plan.sends(again).await, says("s"));
    let new = json!({ "short": because("new-one/p", "new") });
    assert_eq!(plan.sends(new).await, []);
    plan.approve().await;
    assert_eq!(plan.see().await["stage"], "approved");
}

/// What other code relies on, a setting and that a line ends are a part of it. Its example and its step aren't.
pub async fn each_part_of_a_line_needs_a_reason<H: Harness>(on: impl Fn(&str) -> H) {
    let with = |detail: Option<&str>, setting: Option<Value>| {
        let mut line = line("m", "s1");
        if let Some(detail) = detail {
            line["detail"] = json!(detail);
        }
        if let Some(setting) = setting {
            line["setting"] = setting;
        }
        line
    };
    let days = |days: &str| Some(json!({ "name": "DAYS", "type": "n", "default": days }));
    let secret = Some(json!({ "name": "DAYS", "type": "n", "secret": true }));
    let mut ends = with(Some("204"), days("7"));
    ends["ends"] = json!(true);
    let mut example = with(Some("204"), days("7"));
    example["check"]["gives"] = json!("other");
    example["step"] = json!("s2");
    let plan = Plan::sent(&on("parts")).await;
    let mut checked = step(&[]);
    checked["checks"] = json!([{ "does": "d", "gives": "g" }]);
    plan.sends(json!({ M: with(Some("204"), days("7")), "steps/s1": checked }))
        .await;
    plan.approve().await;
    for (now, what) in [
        (example, None),
        (
            with(Some("404"), days("7")),
            Some("its detail is \"404\" and was \"204\""),
        ),
        (
            with(None, days("7")),
            Some("its detail \"204\" is taken out"),
        ),
        (
            with(Some("204"), days("9")),
            Some("the default of its setting is \"9\" and was \"7\""),
        ),
        // Nothing of it is repeated, once it is a secret.
        (
            with(Some("204"), secret),
            Some(
                "the default of its setting is taken out, and the secret of its setting is true, which wasn't there",
            ),
        ),
        (
            with(Some("204"), None),
            Some(
                "the default of its setting \"7\" is taken out, and the name of its setting \"DAYS\" is taken out, \
                 and the type of its setting \"n\" is taken out",
            ),
        ),
        (ends, Some("it ends")),
    ] {
        let want = what.map(|what| no_reason(M, &format!("You approved \"m\", and now {what}")));
        assert_eq!(
            plan.sends(json!({ M: now })).await,
            want.unwrap_or_default()
        );
    }
    plan.remove(&[M]).await;
    plan.send(&[]).await;
    let out = no_reason(M, "You approved \"m\", and now it is taken out");
    assert_eq!(plan.asked().await, out);

    // The sentence that they wrote is theirs. What the agent writes around it needs a reason.
    let plan = Plan::approved(&on("theirs")).await;
    let n = plan.rewrite("mine").await;
    plan.send(&[done(&n, "it fits")]).await;
    assert_eq!(plan.asked().await, []);
    let mut around = line("mine", "s2");
    around["detail"] = json!("x");
    let words = "You approved \"p\", and now its detail is \"x\", which wasn't there";
    let asked = plan.sends(json!({ P: around })).await;
    assert_eq!(asked, no_reason(P, words));
}

impl<S: Store> Plan<S> {
    /// Sends it, and the owner takes the one line that they get about it. Until then they can't approve.
    pub(crate) async fn hears(&self, set: Value) -> String {
        let asked = self.sends(set.clone()).await;
        assert_eq!(asked.len(), 1, "{set}: {asked:?}");
        self.cant_approve().await;
        let n = self.todo(OWNER).await[0]["line"].clone();
        let line = self.see().await["lines"][n.as_u64().unwrap() as usize - 1].clone();
        assert!(
            line["change"].is_string() && line.get("answers").is_none(),
            "{line}"
        );
        self.take(&n).await;
        self.send(&[]).await;
        assert_eq!(self.asked().await, [], "once");
        asked[0].1.clone()
    }
}

/// The fields of a line of the contract in the schema, each with its form. Those of a setting are `setting/<field>`.
fn fields() -> Vec<(String, Value)> {
    let schema: Value = serde_json::from_str(blueprint_contract::PLAN).unwrap();
    let line = &schema["properties"]["contract"]["items"]["properties"];
    let of = |all: &Value, before: &str| -> Vec<(String, Value)> {
        let all = all.as_object().unwrap().iter();
        all.map(|(name, form)| (format!("{before}{name}"), form.clone()))
            .collect()
    };
    let mut all = of(line, "");
    all.retain(|(name, _)| name != "setting");
    all.extend(of(&line["setting"]["properties"], "setting/"));
    all
}

/// What the owner heard goes by all that changed, and not by the words about it. So a second change of the same line is
/// told too, after they took the first.
pub async fn a_second_change_is_heard_too<H: Harness>(on: impl Fn(&str) -> H) {
    // Every field that the schema has, or gets one day, but these: they aren't what was approved.
    let free = ["key", "step", "check", "no_check", "already"];
    let all = fields();
    assert!(all.len() > free.len() + 6, "{all:?}");
    for (field, form) in all {
        if free.contains(&field.as_str()) {
            continue;
        }
        let plan = Plan::sent(&on(&field.replace('/', "-"))).await;
        let mut base = line("m", "s1");
        if field.starts_with("setting/") {
            base["setting"] = json!({ "name": "DAYS", "type": "n" });
        }
        plan.sends(json!({ M: base })).await;
        plan.approve().await;
        let at = format!("/{field}");
        let with = |value: Value| {
            let (parent, name) = at.rsplit_once('/').unwrap();
            let mut line = base.clone();
            line.pointer_mut(parent).unwrap()[name] = value;
            line
        };
        let (first, second) = match form["type"].as_str() {
            Some("string") => (with(json!("one")), with(json!("two"))),
            // It has only one other value, so something else changes beside it.
            Some("boolean") => {
                let mut second = with(json!(true));
                second["detail"] = json!("two");
                (with(json!(true)), second)
            }
            other => panic!("{field}: say here how a field of the type {other:?} changes twice"),
        };
        let heard = plan.hears(json!({ M: first })).await;
        let again = plan.hears(json!({ M: second })).await;
        assert!(again.contains("\"two\""), "{field}: {again}");
        if form["type"] == "string" {
            assert!(heard.contains("\"one\""), "{field}: {heard}");
        }
    }

    // One that nobody knows yet is no other matter. Nor is a setting that is new.
    let with = |field: &str, value: Value| {
        let mut line = line("m", "s1");
        line[field] = value;
        json!({ M: line })
    };
    let plan = Plan::approved(&on("unknown")).await;
    assert!(
        plan.hears(with("later", json!("one")))
            .await
            .contains("\"one\"")
    );
    assert!(
        plan.hears(with("later", json!("two")))
            .await
            .contains("\"two\"")
    );
    let days = |days: &str| json!({ "name": "DAYS", "type": "n", "default": days });
    let new = plan.hears(with("setting", days("7"))).await;
    assert!(new.contains("\"DAYS\"") && new.contains("\"7\""), "{new}");
    let other = plan.hears(with("setting", days("9000"))).await;
    assert!(other.contains("\"9000\""), "{other}");

    // The value beside a secret is in no line, and yet each change of it is told.
    let plan = Plan::approved(&on("secret")).await;
    let secret = json!({ "name": "A_KEY", "type": "n", "secret": true });
    let short = json!({ "was": [{ "line": "new-one/m", "why": "it is one" }] });
    let mut set = with("setting", secret);
    set["short"] = short;
    assert_eq!(plan.sends(set).await, []);
    plan.approve().await;
    let open =
        |value: &str| json!({ "name": "A_KEY", "type": "n", "secret": false, "default": value });
    for value in ["hush", "hush2"] {
        let words = plan.hears(with("setting", open(value))).await;
        let what = "the default of its setting is there, which wasn't";
        assert!(words.contains(what) && !words.contains("hush"), "{words}");
    }

    // It was to end and stays, and the rest changed with it.
    for theirs in [false, true] {
        let plan = Plan::approved(&on(&format!("stays-{theirs}"))).await;
        let says = if theirs { "mine" } else { "p" };
        if theirs {
            let n = plan.rewrite(says).await;
            plan.send(&[done(&n, "it fits")]).await;
            plan.approve().await;
        }
        let mut ends = line(says, "s2");
        ends["ends"] = json!(true);
        plan.hears(json!({ P: ends })).await;
        plan.approve().await;
        let words = plan.hears(json!({ P: line(says, "s2") })).await;
        let stays = format!("You approved that \"{says}\" ends, and now it stays");
        assert!(words.contains(&stays), "{words}");
        let mut more = line(says, "s2");
        more["detail"] = json!("deletes all");
        let words = plan.hears(json!({ P: more })).await;
        assert!(
            words.contains(&stays) && words.contains("\"deletes all\""),
            "{words}"
        );
    }
    // They wrote it anew themselves, so that it stays is what they want.
    let plan = Plan::sent(&on("anew")).await;
    let mut ends = line("p", "s2");
    ends["ends"] = json!(true);
    let short = because("new-one/p", "nobody needs it");
    plan.sends(json!({ P: ends, "short": short })).await;
    plan.approve().await;
    let n = plan.rewrite("mine").await;
    plan.send(&[done(&n, "it fits")]).await;
    assert_eq!(plan.asked().await, []);
}

/// What they heard counts until the next approval, and not when the agent says `done` and it is still so.
pub async fn what_was_heard_doesnt_count_for_ever<H: Harness>(on: impl Fn(&str) -> H) {
    let says = |new: &str| no_reason(P, &format!("You approved \"p\", and now it says \"{new}\""));
    let (as_it_was, other) = (json!({ P: line("p", "s2") }), json!({ P: line("q", "s2") }));
    let because = |why: &str| json!({ "short": because("new-one/p", why) });

    // The same change again, after they approved both that one and the way back.
    let plan = Plan::approved(&on("approved")).await;
    plan.hears(other.clone()).await;
    plan.approve().await;
    plan.write(because("back")).await;
    assert_eq!(plan.sends(as_it_was).await, []);
    plan.approve().await;
    assert_eq!(plan.sends(other.clone()).await, says("q"));
    // The reason that they approved is the same one with another space.
    for old in [" back ", "back\n"] {
        assert_eq!(plan.sends(because(old)).await, says("q"));
    }
    assert_eq!(plan.sends(because("back again")).await, []);

    // They took it first, and then want it back: with words on the line, or on its place.
    for place in ["line/1", P] {
        let plan = Plan::approved(&on(&place.replace('/', "-"))).await;
        plan.hears(other.clone()).await;
        let n = plan.words(place, "Put it back").await;
        plan.send(&[done(&n, "it is back")]).await;
        assert_eq!(plan.asked().await, says("q"), "{place}");
        plan.cant_approve().await;
    }
}

pub async fn what_was_taken_out_shows_until_the_approval<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let mut checked = step(&[]);
    checked["checks"] = json!([{ "does": "d", "gives": "g" }]);
    let write = json!({ "rev": 1, "remove": [D, M], "set": { "steps/s1": checked } });
    plan.ok(AGENT, "write", write).await;
    plan.send(&[]).await;
    let gone = json!([{ "decision": "d", "was": "a" }, { "line": "new-one/m", "was": "m" }]);
    assert_eq!(plan.see().await["gone"], gone);
    plan.approve().await;
    assert_eq!(plan.see().await["gone"], json!([]));
}

/// It is in the plan, so nobody took it out. When it is taken out once more, it stands there once, with its newest text.
pub async fn what_was_put_back_isnt_taken_out<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let write = async |rev: u64, args: Value| {
        let mut args = args;
        args["rev"] = json!(rev);
        plan.ok(AGENT, "write", args).await;
    };
    // Never approved, and with words of the owner on it.
    plan.words(M, "keep that").await;
    write(1, json!({ "remove": [D, M] })).await;
    let gone = json!([{ "decision": "d", "was": "a" }, { "line": "new-one/m", "was": "m" }]);
    assert_eq!(plan.see().await["gone"], gone);
    write(2, json!({ "set": { M: line("m again", "s1") } })).await;
    let see = plan.see().await;
    assert_eq!(see["gone"], json!([{ "decision": "d", "was": "a" }]));
    assert_eq!(see["lines"][0]["words"], "keep that");
    write(3, json!({ "remove": [M] })).await;
    let gone = json!([{ "decision": "d", "was": "a" }, { "line": "new-one/m", "was": "m again" }]);
    assert_eq!(plan.see().await["gone"], gone);
    // All is back, as it was.
    let back = json!({ D: settling(decided("a", &["b"]), &["new-one/p"]), M: line("m", "s1") });
    write(4, json!({ "set": back })).await;
    assert_eq!(plan.see().await["gone"], json!([]));
}

pub async fn words_on_what_was_taken_out<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let write = json!({ "rev": 1, "remove": ["steps/s2"], "set": { P: line("p", "s1") } });
    plan.ok(AGENT, "write", write).await;
    plan.words("steps/s2", "never delete the log").await;
    assert_eq!(plan.todo(AGENT).await[0]["words"], "never delete the log");
}

pub async fn the_owner_rewrites_a_line<H: Harness>(on: impl Fn(&str) -> H) {
    let plan = Plan::sent(&on("stands")).await;
    let old = plan.mark(P).await;
    for (place, says) in [(P, "p"), (P, " "), ("contract/new-one/none", "x")] {
        let say = json!({ "on": place, "says": says, "saw": old });
        plan.no(OWNER, "say", say).await;
    }
    let say = json!({ "on": P, "says": "z", "saw": old });
    plan.no(AGENT, "say", say.clone()).await;
    // It stands at once, and nobody writes over it.
    let mine = json!({ "on": P, "says": "Kept for ever", "saw": old });
    let answer = plan.ok(OWNER, "say", mine).await;
    let n = answer["n"].clone();
    assert_eq!(answer["rev"], 2);
    assert_eq!(plan.now("new-one/p").await, "Kept for ever");
    let todo = json!([{ "line": n, "on": P, "words": "Kept for ever", "rewritten": true }]);
    assert_eq!(plan.todo(AGENT).await, todo);
    plan.cant_approve().await;
    plan.no(OWNER, "say", say).await;
    let write = json!({ "rev": 1, "set": { "why": "z" } });
    plan.no(AGENT, "write", write).await;

    plan.cant_send(&[], "not handled yet").await;
    let mut fits = line("Kept for ever", "s2");
    fits["check"] = json!({ "does": "wait", "gives": "it is there" });
    plan.write(json!({ P: fits, M: line("m fits", "s1") }))
        .await;
    plan.send(&[done(&n, "m says the same now")]).await;
    plan.approve().await;
    assert_eq!(plan.now("new-one/p").await, "Kept for ever");
    assert!(plan.todo(AGENT).await[0].get("build").is_some());

    // Changed later in this plan: the owner hears it, once, and approves only after they took it.
    plan.write(json!({ P: line("Kept for a year", "s2") }))
        .await;
    plan.send(&[]).await;
    let todo = plan.todo(OWNER).await;
    let words = todo[0]["words"].as_str().unwrap();
    assert!(words.contains("You wrote \"Kept for ever\"") && words.contains("Kept for a year"));
    assert_eq!(todo[0]["on"], P);
    plan.cant_approve().await;
    plan.take(&todo[0]["line"]).await;
    plan.send(&[]).await;
    assert!(is_approve(&plan.todo(OWNER).await));
    plan.approve().await;

    // Taken out: `done` isn't true, and `not` tells the owner.
    let n = plan.rewrite("Kept for two years").await;
    let see = plan.see().await;
    assert_eq!(see["stage"], "with the owner");
    let write = json!({ "rev": see["rev"], "remove": [P], "set": {
        D: settling(decided("a", &["b"]), &["new-one/m"]),
        "contract/new-one/q": line("q", "s2"),
    } });
    plan.ok(AGENT, "write", write).await;
    plan.cant_send(&[done(&n, "x")], "taken out").await;
    plan.send(&[not(&n, "x")]).await;
    let todo = plan.todo(OWNER).await;
    assert_eq!(todo.as_array().unwrap().len(), 1, "{todo}");
    assert!(todo[0]["words"].as_str().unwrap().contains("Not done"));
    plan.cant_approve().await;

    // The last sentence counts, and it answers the agent.
    let plan = Plan::sent(&on("last")).await;
    plan.rewrite("one").await;
    let n = plan.rewrite("two").await;
    let todo = plan.todo(AGENT).await;
    assert_eq!((todo.as_array().unwrap().len(), &todo[0]["line"]), (1, &n));
    let otherwise = [not(&n, "m says otherwise")];
    plan.cant_send(&otherwise, "still stands").await;
    plan.write(json!({ P: line("one or two", "s2") })).await;
    plan.send(&otherwise).await;
    assert_eq!(plan.todo(OWNER).await.as_array().unwrap().len(), 1);
    plan.rewrite("three").await;
    assert_eq!(plan.todo(OWNER).await, Value::Null);
    assert_eq!(plan.todo(AGENT).await[0]["words"], "three");

    // Put back, and changed once more.
    let plan = Plan::sent(&on("again")).await;
    let n = plan.rewrite("X").await;
    plan.write(json!({ P: line("Y", "s2") })).await;
    plan.send(&[not(&n, "-")]).await;
    let agents = plan.todo(OWNER).await[0]["line"].clone();
    let n = plan.words(&format!("line/{agents}"), "No, X").await;
    let todo = plan.todo(AGENT).await;
    assert_eq!(todo[0]["about"], P, "{todo}");
    plan.write(json!({ P: line("X", "s2") })).await;
    plan.send(&[done(&n, "X again")]).await;
    assert!(is_approve(&plan.todo(OWNER).await));
    plan.write(json!({ P: line("Z", "s2") })).await;
    plan.send(&[]).await;
    let todo = plan.todo(OWNER).await;
    assert!(todo[0]["words"].as_str().unwrap().contains("says \"Z\""));
    plan.cant_approve().await;
    let mut already = line("X", "s2");
    already["already"] = json!(true);
    plan.write(json!({ P: already })).await;
    plan.cant_send(&[], "already").await;

    // What the agent said of something else isn't closed with it.
    let plan = Plan::sent(&on("else")).await;
    let n = plan.words(P, "longer").await;
    plan.send(&[not(&n, "too dear")]).await;
    plan.rewrite("X").await;
    let lines = plan.see().await["lines"].clone();
    let mut lines = lines.as_array().unwrap().iter();
    let open = |x: &&Value| x["closed"] == false && x["words"].to_string().contains("too dear");
    assert!(lines.any(|x| open(&x)));

    // Another way, and a sentence of their own on the line that settles it.
    for first in ["choose", "says"] {
        let plan = Plan::sent(&on(first)).await;
        let n = match first {
            "choose" => [plan.choose("b").await, plan.rewrite("for b").await],
            _ => [plan.rewrite("for b").await, plan.choose("b").await],
        };
        let handled = n.map(|n| done(&n, "-"));
        plan.cant_send(&handled, "the decision says the same").await;
        plan.write(json!({ D: decided("b", &["a"]) })).await;
        plan.send(&handled).await;
        assert_eq!(plan.now("new-one/p").await, "for b");
        plan.approve().await;
    }
}

/// `read` gives what Blueprint knows, so that no client works it out again: what wasn't looked at, what isn't set up,
/// what can be built now, which line is a choice, and whether a sentence of the owner still stands as they left it.
pub async fn read_gives_what_it_knows<H: Harness>(on: impl Fn(&str) -> H) {
    let h = on("lists");
    let plan = Plan::sent(&h).await;
    let lists = async || {
        let see = plan.see().await;
        json!([see["not_looked_at"], see["not_ready"], see["next"]])
    };
    plan.write(json!({ "setup/mail": { "what": "an account" } }))
        .await;
    plan.send(&[]).await;
    assert_eq!(lists().await, json!([["d"], ["mail"], []]));
    plan.look().await;
    assert_eq!(lists().await, json!([[], ["mail"], []]));
    plan.approve().await;
    assert_eq!(lists().await, json!([[], ["mail"], []]));
    // Where that part is off, nothing waits for it.
    let mut parts = Parts::default();
    parts.on.setup = false;
    let core = Core::open(open(&h).await, Quiet, parts).await;
    let (core, _) = core.expect("it starts");
    let read = json!({ "v": VERSION, "id": "r", "do": "read", "project": "p", "plan": "x" });
    let see = core.ask(PAGE, "", read).await["result"].clone();
    let off = (&see["not_ready"], &see["next"]);
    assert_eq!(off, (&json!([]), &json!(["s1"])));
    let saw = plan.mark("setup/mail").await;
    let ready = json!({ "on": "setup/mail", "ready": true, "saw": saw });
    plan.ok(OWNER, "say", ready).await;
    assert_eq!(lists().await, json!([[], [], ["s1"]]));
    assert_eq!(plan.todo(AGENT).await[0]["build"], json!(["s1"]));
    // Nobody builds while something is open.
    plan.words("plan", "wait").await;
    assert_eq!(lists().await, json!([[], [], []]));
    // Another text wasn't looked at, and isn't set up.
    plan.write(json!({ D: decided("z", &["b"]), "setup/mail": { "what": "two accounts" } }))
        .await;
    assert_eq!(lists().await, json!([["d"], ["mail"], []]));

    // Words that say the same as another way are no choice.
    let plan = Plan::sent(&on("chosen")).await;
    plan.words(D, "b").await;
    plan.choose("b").await;
    let lines = plan.see().await["lines"].clone();
    assert!(lines[0].get("chosen").is_none(), "{lines}");
    assert_eq!(lines[1]["chosen"], true);
    plan.choose("a").await;
    assert_eq!(plan.see().await["lines"][1]["chosen"], true);

    // The mark in `wrote` is the one in `marks` until somebody changes the line.
    let plan = Plan::sent(&on("mark")).await;
    let already = json!({ "says": "p", "step": "s2", "check": { "does": "d", "gives": "g" }, "already": true });
    plan.write(json!({ P: already })).await;
    let n = plan.rewrite("Kept for ever").await;
    let stands = async || {
        let see = plan.see().await;
        assert!(see["wrote"]["new-one/p"]["mark"].is_string(), "{see}");
        see["wrote"]["new-one/p"]["mark"] == see["marks"][P]
    };
    assert!(stands().await);
    plan.write(json!({ M: line("other", "s1") })).await;
    assert!(stands().await);
    let mut example = line("Kept for ever", "s2");
    example["check"]["gives"] = json!("something else");
    plan.write(json!({ P: example })).await;
    assert!(!stands().await);
    plan.send(&[done(&n, "its example fits")]).await;
    assert!(!stands().await);
}

/// The two forms of `say` that no story of the trial for this part tells: `ready` and `stop`. And `drop`.
pub async fn ready_stop_and_drop<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let setup = |what: &str| json!({ "setup/mail": { "what": what } });
    let ready = async |ready: bool| {
        let saw = plan.mark("setup/mail").await;
        let say = json!({ "on": "setup/mail", "ready": ready, "saw": saw });
        plan.ok(OWNER, "say", say).await;
    };
    plan.no(OWNER, "say", json!({ "on": "plan", "stop": true }))
        .await;
    plan.write(setup("an account")).await;
    plan.send(&[]).await;
    plan.look().await;
    plan.approve().await;
    let waits = json!([{ "rev": 3, "waits for the setup": ["mail"] }]);
    assert_eq!(plan.todo(AGENT).await, waits);
    assert_eq!(plan.todo(OWNER).await, json!([{ "set up": ["mail"] }]));
    // It opens nothing, and can be taken back.
    let build = json!([{ "rev": 3, "build": ["s1"] }]);
    for there in [true, false, true] {
        ready(there).await;
        let todo = plan.todo(AGENT).await;
        assert_eq!(&todo, if there { &build } else { &waits });
    }
    assert_eq!(plan.see().await["ready"]["mail"]["by"], "page");

    // Stopped without a word. One approval lets it go on.
    plan.ok(OWNER, "say", json!({ "on": "plan", "stop": true }))
        .await;
    let see = plan.see().await;
    assert_eq!(
        (&see["stage"], &see["stopped"]["by"]),
        (&json!("with the owner"), &json!("page"))
    );
    assert_eq!(plan.todo(AGENT).await, Value::Null);
    plan.approve().await;
    assert_eq!(plan.see().await["stopped"], Value::Null);
    // Or the agent sends it again.
    plan.ok(OWNER, "say", json!({ "on": "plan", "stop": true }))
        .await;
    plan.send(&[]).await;
    let see = plan.see().await;
    assert_eq!(
        (&see["stage"], &see["stopped"]),
        (&json!("with the owner"), &Value::Null)
    );
    plan.approve().await;
    // It counts for the text that they saw.
    plan.write(setup("two accounts")).await;
    plan.send(&[]).await;
    plan.approve().await;
    assert_eq!(plan.todo(OWNER).await, json!([{ "set up": ["mail"] }]));

    // Dropping is final, for either side.
    plan.no(AGENT, "drop", json!({})).await;
    let see = plan.see().await;
    plan.ok(OWNER, "drop", json!({})).await;
    let rev = &see["rev"];
    for (by, name, args) in [
        (AGENT, "write", json!({ "rev": rev, "set": full() })),
        (AGENT, "send", json!({ "rev": rev })),
        (AGENT, "take", json!({})),
        (OWNER, "say", json!({ "on": "plan", "words": "after all" })),
        (OWNER, "approve", json!({ "saw": see["view"] })),
        (OWNER, "drop", json!({})),
    ] {
        plan.says(by, name, args, "the owner dropped it").await;
    }
    assert_eq!(plan.see().await["dropped"]["by"], "page");
    assert_eq!(
        (plan.todo(AGENT).await, plan.todo(OWNER).await),
        (Value::Null, Value::Null)
    );
}

/// The time of each line, in the order of their numbers.
fn times(seen: &Value) -> Vec<u64> {
    let lines = seen["lines"].as_array().unwrap().iter();
    lines.map(|line| line["at"].as_u64().unwrap()).collect()
}

/// Behind Blueprint's back: the newest plan `x`, or the table of connections, is saved once more with this change.
pub(crate) async fn behind<H: Harness>(h: &H, kind: &'static str, change: impl FnOnce(&mut Value)) {
    let (project, key) = match kind {
        "plan" => ("p", "x"),
        _ => ("", ""),
    };
    let place = Place {
        kind,
        project: project.into(),
        key: key.into(),
    };
    let store = open(h).await;
    let kept = store.get(&place, None).await.unwrap().unwrap();
    let mut record = kept.value.unwrap();
    change(&mut record);
    let done = Done {
        who: "nobody".into(),
        id: kind.into(),
        mark: String::new(),
        answer: json!({}),
    };
    store
        .add(done, vec![(place, kept.n, record).into()])
        .await
        .unwrap();
}

/// Records from before they said when they were last changed: they open, and everything goes on.
pub async fn records_without_their_time<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    plan.words(P, "before").await;
    let before = plan.see().await;
    let without = |record: &mut Value| {
        let at = record.as_object_mut().unwrap().remove("at");
        assert!(at.is_some(), "it says no time: {record}");
    };
    let old = async {
        behind(h, "plan", without).await;
        behind(h, "access", without).await;
    };
    let plan = plan.again(h, old).await;
    assert_eq!(plan.see().await, before);
    plan.words(P, "after").await;
    let plan = plan.again(h, async {}).await;
    let all = times(&plan.see().await);
    assert_eq!(all.len(), 2);
    assert!(all[0] < all[1], "{all:?}");
}

/// The record of a plan that uses nothing new has only fields that the version before knows. With one more in it, an
/// older Blueprint can't open that plan.
pub async fn an_older_blueprint_opens_what_it_knows<H: Harness>(h: &H) {
    let looks = async || {
        let place = Place {
            kind: "plan",
            project: "p".into(),
            key: "x".into(),
        };
        let kept = open(h).await.get(&place, None).await.unwrap().unwrap();
        let record = &kept.value.unwrap();
        let only = |one: &Value, known: &str| {
            let known: Vec<&str> = known.split(' ').collect();
            let fields = one.as_object().unwrap().keys();
            let new: Vec<_> = fields.filter(|x| !known.contains(&x.as_str())).collect();
            assert_eq!(new, [""; 0], "an older Blueprint can't open it");
        };
        let top = "plan rev at state has gone lines seen ready wrote stopped dropped approved";
        only(record, top);
        for line in record["lines"].as_array().unwrap() {
            only(line, "said chose");
            let said =
                "n by name at on closed words id chosen rev did how handled_rev rewritten offers";
            only(&line["said"], said);
            if line["chose"].is_object() {
                only(&line["chose"], "was settles contract");
            }
        }
        for wrote in record["wrote"].as_object().unwrap().values() {
            only(wrote, "sentence told");
            only(&wrote["sentence"], "says by at mark");
        }
    };
    let plan = Plan::sent(h).await;
    let words = plan.words("plan", "shorter").await;
    let way = plan.choose("b").await;
    let sentence = plan.rewrite("Kept for ever").await;
    let plan = plan.again(h, looks()).await;
    let set = json!({ D: decided("b", &["a"]), M: line("for b", "s1") });
    plan.write(set).await;
    let all = [
        done(&words, "-"),
        done(&way, "-"),
        done(&sentence, "it fits"),
    ];
    plan.send(&all).await;
    plan.approve().await;
    let plan = plan.again(h, looks()).await;
    let stop = json!({ "on": "plan", "stop": true });
    plan.ok(OWNER, "say", stop).await;
    let plan = plan.again(h, looks()).await;
    plan.approve().await;
    plan.again(h, looks()).await;
}

/// A plan from before a sentence of the owner kept its mark: it opens, and the mark comes with their next sentence.
pub async fn a_sentence_without_its_mark<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    plan.rewrite("Kept for ever").await;
    let mut before = plan.see().await;
    let wrote = before["wrote"]["new-one/p"].as_object_mut().unwrap();
    assert!(wrote.remove("mark").is_some());
    let old = behind(h, "plan", |record| {
        let sentence = record["wrote"]["new-one/p"]["sentence"].as_object_mut();
        assert!(sentence.unwrap().remove("mark").is_some());
    });
    let plan = plan.again(h, old).await;
    assert_eq!(plan.see().await, before);
    plan.rewrite("Kept for a year").await;
    let see = plan.see().await;
    assert_eq!(see["wrote"]["new-one/p"]["mark"], see["marks"][P]);
}

/// The clock was a day ahead, and was set right. From then on every start has to go on from what is in the store.
pub async fn times_go_on_after_a_restart<H: Harness>(h: &H) {
    const DAY: u64 = 24 * 60 * 60 * 1000;
    let plan = Plan::sent(h).await;
    let clock = SystemTime::now().duration_since(UNIX_EPOCH).unwrap();
    let ahead = clock.as_millis() as u64 + DAY;
    let set_ahead = behind(h, "plan", |record| record["at"] = json!(ahead));
    let plan = plan.again(h, set_ahead).await;

    // After each of these the plan is changed no more before the next start.
    plan.approve().await;
    let approved = plan.see().await["approved"]["at"].clone();
    assert!(
        approved.as_u64() > Some(ahead),
        "{approved} isn't after {ahead}"
    );
    let plan = plan.later_than(h, &approved).await;

    // The time of a stop goes away when the agent sends again.
    let how = plan.see().await["lines"][0]["n"].clone();
    plan.send(&[done(&how, "so")]).await;
    plan.approve().await;
    plan.ok(OWNER, "say", json!({ "on": "plan", "stop": true }))
        .await;
    let stopped = plan.see().await["stopped"]["at"].clone();
    plan.send(&[]).await;
    assert_eq!(plan.see().await["stopped"], Value::Null);
    let plan = plan.later_than(h, &stopped).await;

    // And so does the time of a setup that is taken back.
    let key = json!({ "setup/key": { "what": "a key", "why": "w", "how": "h" } });
    plan.write(key).await;
    let say = |ready: bool, saw: Value| json!({ "on": "setup/key", "ready": ready, "saw": saw });
    let saw = plan.mark("setup/key").await;
    plan.ok(OWNER, "say", say(true, saw.clone())).await;
    let ready = plan.see().await["ready"]["key"]["at"].clone();
    plan.ok(OWNER, "say", say(false, saw)).await;
    assert_eq!(plan.see().await["ready"], json!({}));
    let plan = plan.later_than(h, &ready).await;

    // Nobody has anything in the project any more, and gets it back after the start.
    for name in ["page", "cli"] {
        let from = json!({ "from": name });
        plan.world.own("revoke", Some("p"), from).await;
    }
    let plan = plan.again(h, async {}).await;
    for (name, can) in [
        ("page", json!(["read", "answer"])),
        ("cli", json!(["read", "write"])),
    ] {
        let args = json!({ "to": name, "can": can });
        plan.world.own("grant", Some("p"), args).await;
    }
    plan.words(P, "here again").await;
    let all = times(&plan.see().await);
    assert_eq!(all.len(), 4);
    assert!(all.is_sorted_by(|a, b| a < b), "{all:?}");
}

impl<S: Store> Plan<S> {
    /// Another start on the same data, after something was done to it.
    pub(crate) async fn again<H: Harness<Store = S>>(
        self,
        h: &H,
        between: impl Future<Output = ()>,
    ) -> Self {
        let Self { world, name, n } = self;
        let world = world.again(h, between).await;
        Self { world, name, n }
    }

    /// After another start the owner's next line is later than this.
    async fn later_than<H: Harness<Store = S>>(self, h: &H, before: &Value) -> Self {
        let plan = self.again(h, async {}).await;
        plan.words(P, "after a start").await;
        let last = times(&plan.see().await).pop();
        assert!(before.is_u64(), "{before}");
        assert!(last > before.as_u64(), "{last:?} isn't after {before}");
        plan
    }
}

/// One `send` that answers several lines writes several. Each has a time of its own, and what comes after is later,
/// also after another start with a clock that is behind.
pub async fn each_line_of_one_send_has_its_time<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let ahead = SystemTime::now().duration_since(UNIX_EPOCH).unwrap();
    let ahead = ahead.as_millis() as u64 + 60 * 60 * 1000;
    let set_ahead = behind(h, "plan", |record| record["at"] = json!(ahead));
    let plan = plan.again(h, set_ahead).await;
    for words in ["one", "two", "three"] {
        plan.words(P, words).await;
    }
    let all = [1, 2, 3].map(|n| not(&json!(n), "it can't be so"));
    plan.send(&all).await;
    let plan = plan.again(h, async {}).await;
    plan.words(P, "after").await;
    let times = times(&plan.see().await);
    assert_eq!(times.len(), 7);
    assert!(times.is_sorted_by(|a, b| a < b), "{times:?}");
}

/// Of asks at the same moment, on a runtime of several threads, a later line has a later time.
pub async fn times_go_up_at_once<H: Harness>(h: &H) {
    let plan = Arc::new(Plan::sent(h).await);
    let all: Vec<_> = (0..24)
        .map(|i| {
            let plan = plan.clone();
            tokio::spawn(async move { plan.words(P, &format!("words {i}")).await })
        })
        .collect();
    for words in all {
        words.await.expect("an ask ends");
    }
    let times = times(&plan.see().await);
    assert_eq!(times.len(), 24);
    assert!(times.is_sorted_by(|a, b| a < b), "{times:?}");
}

/// The page keeps what the owner said until the plan has it, and knows it by this id.
pub async fn each_line_of_the_owner_has_the_id_of_its_ask<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let asks = [
        (
            "chosen",
            json!({ "on": D, "choose": "b", "saw": plan.mark(D).await }),
        ),
        ("said", json!({ "on": P, "words": "how long?" })),
        (
            "written",
            json!({ "on": P, "says": "Kept for ever", "saw": plan.mark(P).await }),
        ),
    ];
    let asks = asks.map(|(id, args)| json!({ "v": VERSION, "id": id, "do": "say", "project": "p", "plan": "x", "args": args }));
    let ids = |see: &Value| -> Vec<Value> {
        let lines = see["lines"].as_array().unwrap().iter();
        lines.map(|line| line["id"].clone()).collect()
    };
    let mut first = Vec::new();
    for (i, ask) in asks.iter().enumerate() {
        let answer = plan.world.core.ask(PAGE, "", ask.clone()).await;
        assert_eq!(answer["n"], i + 1, "{answer}");
        first.push(answer);
    }
    let before = plan.see().await;
    assert_eq!(ids(&before), ["chosen", "said", "written"]);

    // It is there after a restart, and the same ask gives no second line.
    let plan = plan.again(h, async {}).await;
    for (ask, first) in asks.iter().zip(&first) {
        assert_eq!(plan.world.core.ask(PAGE, "", ask.clone()).await, *first);
    }
    assert_eq!(plan.see().await, before);

    // A line of the agent came with no ask of the owner.
    let handled = [
        not(&json!(1), "it breaks the orders"),
        done(&json!(2), "a year"),
        done(&json!(3), "it fits"),
    ];
    plan.send(&handled).await;
    let see = plan.see().await;
    assert_eq!(see["lines"][3]["by"], "agent");
    assert!(see["lines"][3].get("id").is_none(), "{see}");

    // A line that was saved before there was an `id` is read as it is.
    let old = behind(h, "plan", |record| {
        let said = record["lines"][1]["said"].as_object_mut();
        assert!(said.unwrap().remove("id").is_some());
    });
    let plan = plan.again(h, old).await;
    let mut without = see;
    without["lines"][1].as_object_mut().unwrap().remove("id");
    let now = plan.see().await;
    assert_eq!(now["lines"], without["lines"]);
    plan.words(P, "after").await;
    assert!(plan.see().await["lines"][4]["id"].is_string());
}
