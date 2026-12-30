//! The way that the owner chose last is what they approve. Each story is an order of what both sides do.
//!
//! In these plans the contract tells for which way the agent wrote it: "for b", or "for b, 3" in other words. Blueprint
//! doesn't know that. So the checks can look at the result, and not at how the core decides.

use crate::{
    answering::{D, M, P, behind, decided, done, not, settling},
    passes::Harness,
    planning::{AGENT, OWNER, Plan, line},
};
use serde_json::{Value, json};

/// The ways that stand in each decision, beside what is decided there.
const OFFERED: [&str; 3] = ["a", "b", "c"];
/// A second decision, with a line of its own.
const E: &str = "decisions/e";

fn text(way: &str) -> Value {
    line(&format!("for {way}"), "s2")
}

/// `a`, and `a, 3` in other words, are one way.
fn way(says: &str) -> &str {
    let says = says.strip_prefix("for ").unwrap_or(says);
    says.split(',').next().unwrap_or_default()
}

fn decision(says: &str) -> Value {
    let others = OFFERED.into_iter().filter(|x| *x != way(says));
    decided(says, &others.collect::<Vec<_>>())
}

/// `e:b` is the way b of the second decision, and `b` the one of the first.
fn on(of: &str) -> (&'static str, &'static str, &str) {
    match of.strip_prefix("e:") {
        Some(of) => (E, M, of),
        None => (D, P, of),
    }
}

/// What became of a press.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Is {
    /// The agent got a line for it.
    Line,
    /// It got none, and there is none open on that decision.
    None,
    /// That way was open already, and nothing changed.
    Same,
}

struct Now {
    see: Value,
    decided: String,
    contract: String,
}

impl Now {
    fn lines(&self) -> &Vec<Value> {
        self.see["lines"].as_array().unwrap()
    }

    /// The way that is open on the first decision, with its line.
    fn open(&self) -> Option<&Value> {
        let mut lines = self.lines().iter();
        lines.find(|x| x["on"] == D && x["chosen"] == true && x["closed"] == false)
    }

    /// Whether what the contract says is the owner's own sentence.
    fn is_theirs(&self) -> bool {
        self.see["wrote"]["new-one/p"]["says"] == self.contract
    }

    /// The number of the last line of the owner that has this.
    fn last(&self, what: &str) -> Option<u64> {
        let mut lines = self.lines().iter().rev();
        lines.find(|x| x[what] == true && x["by"] == "owner")?["n"].as_u64()
    }

    /// Whether the decision and the contract are for two ways.
    fn is_parted(&self) -> bool {
        way(&self.decided) != way(&self.contract)
    }
}

struct Game<'a, H: Harness> {
    h: &'a H,
    plan: Option<Plan<H::Store>>,
    /// A `write` that the agent began, with the `rev` that it read. It arrives later.
    begun: Option<Value>,
}

impl<'a, H: Harness> Game<'a, H> {
    /// Sent, with `a` in the decision and in the contract.
    async fn new(h: &'a H) -> Self {
        let plan = Plan::sent(h).await;
        plan.write(json!({ D: decision("a"), P: text("a") })).await;
        plan.send(&[]).await;
        let plan = Some(plan);
        let begun = None;
        Self { h, plan, begun }
    }

    fn plan(&self) -> &Plan<H::Store> {
        self.plan.as_ref().unwrap()
    }

    async fn now(&self) -> Now {
        let see = self.plan().see().await;
        let find = |list: &str, key: &str, field: &str| {
            let all = see["plan"][list].as_array().unwrap();
            let one = all.iter().find(|one| one["key"] == key);
            let text = one.and_then(|one| one[field].as_str());
            text.unwrap_or_default().to_string()
        };
        let decided = find("decisions", "d", "decided");
        let contract = find("contract", "new-one/p", "says");
        Now {
            see,
            decided,
            contract,
        }
    }

    /// As an older Blueprint left it: `done` was true with the decision still at `decides`, going back gave no line, and
    /// a choice had the `rev` of its press.
    async fn becomes_old(&mut self, decides: &str) {
        let old = behind(self.h, "plan", |record| {
            if !decides.is_empty() {
                let mut old = decision(decides);
                old["key"] = json!("d");
                record["plan"]["decisions"][0] = old;
            }
            let rev = record["rev"].clone();
            for line in record["lines"].as_array_mut().unwrap() {
                if line["said"]["closed"] == false && !line["chose"].is_null() {
                    line["said"]["rev"] = rev.clone();
                }
            }
        });
        let plan = self.plan.take().unwrap();
        self.plan = Some(plan.again(self.h, old).await);
    }

    async fn approve(&self) {
        let now = self.now().await;
        for line in now.lines() {
            if line["by"] == "agent" && line["closed"] == false {
                self.plan().take(&line["n"]).await;
            }
        }
        self.plan().approve().await;
    }

    /// Of the owner's own sentence it always says what is true.
    async fn handled(&self, did: &str) -> Value {
        let now = self.now().await;
        let open = now.lines().iter();
        let open = open.filter(|x| x["by"] == "owner" && x["closed"] == false);
        let how = |x: &Value| {
            let is_done = match x["rewritten"] == true {
                true => x["words"] == now.contract,
                false => did != "not",
            };
            if is_done {
                done(&x["n"], "-")
            } else {
                not(&x["n"], "-")
            }
        };
        let all: Vec<Value> = open.map(how).collect();
        json!({ "rev": now.see["rev"], "handled": all })
    }

    async fn sends(&self, did: &str) -> bool {
        let send = self.handled(did).await;
        self.plan().ask(AGENT, "send", send).await["ok"] == true
    }

    async fn press(&self, of: &str) -> Is {
        let (place, _, of) = on(of);
        let before = self.now().await;
        let saw = before.see["marks"][place].clone();
        let say = json!({ "on": place, "choose": of, "saw": saw });
        let n = self.plan().ok(OWNER, "say", say).await["n"].clone();
        let now = self.now().await;
        let count = now.lines().len() - before.lines().len();
        let stage = |now: &Now| now.see["stage"].clone();
        match (n.as_u64(), count) {
            (Some(n), 1) => {
                let line = &now.lines()[n as usize - 1];
                assert_eq!(
                    (&line["words"], &line["closed"]),
                    (&json!(of), &false.into())
                );
                assert_ne!(stage(&now), "approved");
                Is::Line
            }
            (Some(n), 0) => {
                let line = &now.lines()[n as usize - 1];
                assert_eq!(
                    (&line["words"], &line["closed"]),
                    (&json!(of), &false.into())
                );
                assert_eq!(now.lines(), before.lines());
                assert_eq!(
                    (stage(&now), &now.see["rev"]),
                    (stage(&before), &before.see["rev"])
                );
                Is::Same
            }
            (None, 0) => {
                let mut lines = now.lines().iter();
                assert!(
                    !lines.any(|x| x["on"] == place && x["chosen"] == true && x["closed"] == false)
                );
                assert_eq!(stage(&now), stage(&before));
                Is::None
            }
            other => panic!("{other:?}: {}", now.see),
        }
    }

    /// One step of a story. A press gives what became of it.
    async fn step(&mut self, step: &str) -> Option<Is> {
        let plan = self.plan();
        let (what, of) = step.split_once(' ').unwrap_or((step, ""));
        let (at, its, says) = on(of);
        let contract = |says: &str| match at {
            // The first step needs a line too.
            E => line(&format!("for {says}"), "s1"),
            _ => text(says),
        };
        let decides = || match at {
            E => settling(decision(says), &["new-one/m"]),
            _ => decision(says),
        };
        match what {
            "press" => {
                let is = self.press(of).await;
                self.turns().await;
                return Some(is);
            }
            "decision" => _ = plan.write(json!({ at: decides() })).await,
            "contract" => _ = plan.write(json!({ its: contract(says) })).await,
            "both" => {
                _ = plan
                    .write(json!({ at: decides(), its: contract(says) }))
                    .await
            }
            // A line that settles nothing here.
            "other" => _ = plan.write(json!({ M: line(of, "s1") })).await,
            // The second decision, settled by the line of the first.
            "shares" => _ = plan.write(json!({ E: decision(of) })).await,
            "forgets" => {
                // The way that was replaced isn't among the others.
                let left: Vec<&str> = OFFERED.into_iter().filter(|x| *x != of).collect();
                let now = self.now().await.decided;
                let left: Vec<&str> = left.into_iter().filter(|x| *x != now).collect();
                _ = plan.write(json!({ D: decided(&now, &left) })).await;
            }
            "takes-out" => _ = plan.remove(&[D]).await,
            "sentence" => _ = plan.rewrite(of).await,
            // It read the plan now, and what it writes arrives later.
            "begins" => {
                let rev = self.now().await.see["rev"].clone();
                let (what, of) = of.split_once(' ').unwrap();
                let set = match what {
                    "both" => json!({ D: decision(of), P: text(of) }),
                    _ => json!({ P: text(of) }),
                };
                self.begun = Some(json!({ "rev": rev, "set": set }));
            }
            "arrives" => {
                let write = self.begun.take().unwrap();
                _ = self.plan().ok(AGENT, "write", write).await;
            }
            "arrives-late" => {
                let write = self.begun.take().unwrap();
                let why = self.plan().no(AGENT, "write", write).await;
                assert_eq!(why["field"], "rev", "{why}");
            }
            "send" => assert!(self.sends(of).await, "{step} is refused"),
            "no-done" => assert!(!self.sends("done").await, "an untrue `done`"),
            "no-way" => {
                let saw = plan.see().await["marks"][D].clone();
                let say = json!({ "on": D, "choose": of, "saw": saw });
                assert_eq!(plan.no(OWNER, "say", say).await["field"], "choose");
            }
            "approve" => self.approve().await,
            "older" => self.becomes_old(of).await,
            // Where the story has to be before it goes on.
            "is" => assert_eq!(plan.see().await["stage"], of),
            _ => panic!("no such step: {step}"),
        }
        self.turns().await;
        None
    }

    /// The stage, the approval, the next step and what both sides have to do say the same.
    async fn turns(&self) {
        let see = self.plan().see().await;
        let todo = async |who| {
            let answer = self.plan().ok(who, "todo", json!({})).await;
            let what = answer["result"][0]["what"].as_array().cloned();
            what.unwrap_or_default()
        };
        let (agent, owner) = (todo(AGENT).await, todo(OWNER).await);
        let has = |all: &[Value], what: &str| all.iter().any(|x| x.get(what).is_some());
        let approved = see["stage"] == "approved";
        assert_eq!(has(&agent, "build"), approved, "{agent:?}");
        assert_eq!(
            see["next"],
            json!(if approved { vec!["s1"] } else { vec![] })
        );
        if approved {
            assert_eq!(see["approved"]["rev"], see["rev"]);
            assert_eq!(see["approved"]["plan"], see["plan"]);
            assert_eq!((agent.len(), owner.len()), (1, 0), "{agent:?} {owner:?}");
            return;
        }
        // Somebody has something to do, and the owner approves only when nothing is open on either side.
        assert!(
            !agent.is_empty() || !owner.is_empty(),
            "nobody's turn: {see}"
        );
        let mut lines = see["lines"].as_array().unwrap().iter();
        let is_open = lines.any(|x| x["closed"] == false);
        let is_theirs = see["stage"] == "with the owner" && !is_open;
        assert_eq!(has(&owner, "approve"), is_theirs, "{owner:?}");
        if is_theirs {
            assert_eq!(owner[0]["approve"], see["rev"]);
            assert!(agent.is_empty(), "{agent:?}");
        }
    }
}

/// Each order ends with a press, or with what has to be so. `Is` says what became of the last press.
async fn orders<H: Harness>(on: impl Fn(&str) -> H, orders: &[(&str, &str, Is)]) {
    for (name, order, is) in orders {
        println!("{name}: {order}");
        let h = on(&name.replace(' ', "-"));
        let mut game = Game::new(&h).await;
        let mut last = None;
        let mut before = game.now().await;
        for step in order.split("; ") {
            let now = game.now().await;
            if let Some(is) = game.step(step).await {
                last = Some(is);
                before = now;
            }
        }
        assert_eq!(last, Some(*is), "{name}: {order}");
        let now = game.now().await;
        // Whatever is open: nobody approves before the agent answered, and `done` is only for the way that they chose.
        if let Some(line) = now.open().filter(|_| *is == Is::Line) {
            let saw = json!({ "saw": now.see["view"] });
            game.plan().no(OWNER, "approve", saw).await;
            let chosen = line["words"].as_str().unwrap().to_string();
            if now.decided != chosen {
                game.step("no-done").await;
            }
            for step in [
                &*format!("both {chosen}"),
                "contract z",
                &*format!("contract {chosen}, anew"),
            ] {
                game.step(step).await;
            }
            for step in ["send done", "approve"] {
                game.step(step).await;
            }
            let now = game.now().await;
            assert_eq!(
                (&now.decided, way(&now.contract)),
                (&chosen, way(&chosen)),
                "{name}"
            );
        }
        // Going back to the agent's own way in time makes a new version, and one that had nothing to take back doesn't.
        if *is == Is::None && order.rsplit("; ").next().unwrap().starts_with("press") {
            let was_open = before.open().is_some() || order.contains("e:");
            let rev = |now: &Now| now.see["rev"].as_u64().unwrap();
            if !order.contains("e:") {
                assert_eq!(rev(&now), rev(&before) + u64::from(was_open), "{name}");
            }
        }
    }
}

/// The numbers are those of the list that the owner's rule was looked at with, and the names those of the first checks.
pub async fn the_last_choice_counts<H: Harness>(on: impl Fn(&str) -> H) {
    use Is::{Line, None, Same};
    let all = [
        // The contract is for another way than the one that they go back to.
        (
            "0 back",
            "press b; contract b; no-done; both b; send done; press a",
            Line,
        ),
        (
            "1 twice",
            "press b; both b; send done; press b; press a",
            Line,
        ),
        (
            "2 approved",
            "press b; both b; send done; approve; press b; is approved; press a",
            Line,
        ),
        (
            "approved-back",
            "press b; both b; send done; approve; press a",
            Line,
        ),
        (
            "3 third",
            "press b; both b; send done; press b; press c; press a",
            Line,
        ),
        ("8 writing", "press b; contract b; press a", Line),
        ("9 open", "press b; contract b; press c; press a", Line),
        (
            "not-in-between",
            "press b; both b; send done; press a; send not; press b; press a",
            Line,
        ),
        (
            "in-other-words",
            "press b; both b; send done; contract b, 2; send; press a",
            Line,
        ),
        (
            "two-writes",
            "press b; both a2; contract b; no-done; press a2",
            Line,
        ),
        ("17", "press b; decision a2; press a2", Line),
        (
            "19",
            "press b; both b; send done; both a; send; approve; press b",
            Line,
        ),
        (
            "26",
            "press b; both b; send done; contract a; send; approve; press a",
            Line,
        ),
        (
            "back-and-in-other-words",
            "press b; both b; send done; contract a; contract a, 2; press a",
            Line,
        ),
        (
            "28",
            "press b; both b; send done; sentence for a, mine; send done; approve; press a",
            Line,
        ),
        ("42", "press b; press c; press b", Line),
        // The agent answered `not`, and its plan is for b. So a is another way.
        (
            "15 answered-not",
            "press b; both b; send done; press a; send not; approve; press a",
            Line,
        ),
        // The agent put it back by itself. It wrote something, so it is asked once.
        (
            "14 put-back",
            "press b; contract b; press c; contract a; press a",
            Line,
        ),
        // Nothing was written for the other way, or both say this one.
        ("11 nothing-written", "press b; press a", None),
        (
            "11 around",
            "press b; press c; press a; press b; press a",
            None,
        ),
        ("11 writing", "both a2; press b; press c; press a2", None),
        ("never", "press a; approve; press a; is approved", None),
        (
            "12 both-anew",
            "press b; both b; send done; both a2; send; approve; press a2; is approved",
            None,
        ),
        (
            "in-parts",
            "press b; both b; send done; decision a2; contract a2; send; approve; press a2",
            None,
        ),
        (
            "13 refused",
            "press b; send not; both a2; send; approve; press a2; is approved",
            None,
        ),
        (
            "16 the-decision-follows",
            "press b; both b; send done; approve; press b; is approved",
            None,
        ),
        (
            "another-one-instead",
            "press b; both a2; send not; approve; press a2; is approved",
            None,
        ),
        (
            "21",
            "press b; both b; send done; decision b, 2; send; press b, 2",
            None,
        ),
        (
            "23",
            "press b; send not; approve; press a; is approved",
            None,
        ),
        (
            "24",
            "press b; both b; send done; both a; send; approve; press a; is approved",
            None,
        ),
        (
            "27 the-line",
            "press b; send not; contract a, 2; send; approve; press a",
            None,
        ),
        (
            "27 the-decision",
            "press b; send not; decision a, 2; send; approve; press a, 2",
            None,
        ),
        (
            "30",
            "press b; both b; send done; both a2; send; both a; send; approve; press a",
            None,
        ),
        // They wrote the contract themselves before they went back. `their_own_sentence` has the other orders.
        ("their-sentence", "press b; sentence for b; press a", Line),
        (
            "their-sentence, the decision fitted to it",
            "press b; sentence for b; press a; decision b; no-done",
            Line,
        ),
        (
            "their-sentence for-its-own",
            "press b; both b; send done; approve; press a; sentence for a; press b",
            Line,
        ),
        (
            "their-sentence, writing",
            "both a2; press b; sentence for a2, mine; press a2",
            Line,
        ),
        // Their sentence stands on the line, and the agent decides a third way: that is no `done` either.
        (
            "their-sentence stands, the-agent-decides-another",
            "sentence for a, mine; send done; press c; decision b; no-done; decision c; send done",
            Line,
        ),
        (
            "their-sentence for-it, the-agent-decides-another",
            "press c; sentence for c, mine; decision b; no-done; decision c; send done",
            Line,
        ),
        // The agent's `send` overtakes a `write` that it began before: that one is for a way that they left.
        (
            "late-after-done, theirs",
            "press b; sentence for a, mine; begins contract b; press a; send done; arrives-late; approve",
            Line,
        ),
        (
            "late-after-done, written",
            "press b; both b; press a; begins both a; press b; send done; arrives-late; approve",
            Line,
        ),
        (
            "late-after-done, another-way",
            "press b; both b; begins both a; send done; arrives-late; approve",
            Line,
        ),
        (
            "late-after-done, for-another",
            "both e:a; send; press e:b; both e:b; press b; sentence for a, mine; begins contract b; press a; send done; arrives-late; approve",
            Line,
        ),
        // They went back, and the contract is for it already: `done` is true with nothing changed.
        (
            "for-it-already",
            "press b; contract b; contract a; press a; send done; approve",
            Line,
        ),
        // It is as they want it, and the agent can't say `done`: no line changed since the press. It says `not`.
        (
            "in-parts, back",
            "press b; decision b; press a; decision a; no-done; send not",
            Line,
        ),
        (
            "in-parts, around",
            "press b; contract b; press c; press b; decision b; no-done; send not",
            Line,
        ),
        (
            "sentence",
            "press b; send not; sentence for a, mine; send done; approve; press a",
            None,
        ),
        // The same way again, while it is open.
        (
            "10 decision-only",
            "press b; decision b; press b; no-done",
            Same,
        ),
        (
            "written-already",
            "press b; both b; press b; send done; approve",
            Same,
        ),
        (
            "written-for-its-own",
            "press b; both b; send done; press a; contract a, 2; press a; no-done",
            Same,
        ),
        (
            "there-and-back",
            "press b; both b; send done; both a; send; press b; decision b; press b; no-done",
            Same,
        ),
        (
            "R1a",
            "press b; decision b; other for b; press b; no-done",
            Same,
        ),
        (
            "R1b",
            "press b; both b; send done; approve; press a; other for a; press a; no-done",
            Same,
        ),
        (
            "R1c",
            "shares a; send; press b; press e:b; both b; press b; no-done",
            Same,
        ),
        (
            "R1d",
            "press b; both b; send done; press a; contract b, 2; press a; no-done",
            Same,
        ),
        // `done` only with that way in the decision, word for word.
        (
            "20",
            "press b; contract b; decision a, 9; no-done; press b",
            Same,
        ),
        (
            "25",
            "press b; both b, with a cache; no-done; both b; press b; send done",
            Same,
        ),
        (
            "44 out",
            "press b; takes-out; contract b; no-done; send not",
            Line,
        ),
        (
            "R2",
            "press b; both b; send done; press a; sentence for a; no-done; decision a; send done",
            Line,
        ),
        (
            "46",
            "press b; both b; send done; forgets a; send; no-way a; press c",
            Line,
        ),
        // The write that was begun for the other way arrives late.
        (
            "4",
            "press b; begins both b; press a; arrives-late; press a; approve",
            None,
        ),
        (
            "5",
            "press b; begins both b; press a; arrives-late; approve",
            None,
        ),
        (
            "4 half-written",
            "press b; contract b; begins both b; press a; arrives; press a; no-done",
            Same,
        ),
        (
            "40",
            "press b; begins both b; press c; arrives; press a",
            Line,
        ),
        (
            "40 only-the-contract",
            "press b; begins contract b; press c; arrives; press a",
            Line,
        ),
        (
            "40 the-second",
            "press b; press c; begins both c; press a; arrives-late; approve",
            None,
        ),
        (
            "43",
            "press b; contract b; begins both b; press a; arrives; press b",
            Line,
        ),
        (
            "late-on-approved",
            "approve; press b; begins both b; press a; arrives-late; is with the owner; approve",
            None,
        ),
        (
            "late-for-another",
            "both e:a; send; press b; press e:b; begins both b; press e:a; arrives-late",
            None,
        ),
        // Nobody wrote anything with the version that going back makes.
        (
            "two-decisions",
            "both e:a; send; press b; press e:b; press e:a; press a",
            None,
        ),
        (
            "two-decisions-writing",
            "both e:a; press b; press e:b; press e:a; press a",
            None,
        ),
        (
            "one-of-two-is-written",
            "both e:a; send; press b; press e:b; both e:b; press a",
            Line,
        ),
        // An approved plan that they opened and left as it was waits for their approval, and nobody builds.
        (
            "opened",
            "approve; press b; press a; is with the owner; approve; is approved; press a",
            None,
        ),
    ];
    orders(on, &all).await;
}

/// The owner writes the line themselves, for each way: before they choose, in between and after it. On a plan that waits
/// and on an approved one, and with a second decision on the same line. Whatever they wrote since they took another way,
/// the agent hears that they went back.
pub async fn their_own_sentence<H: Harness>(on: impl Fn(&str) -> H) {
    for start in [
        "",
        "approve; ",
        "shares a; send; ",
        "shares a; send; approve; ",
    ] {
        let mut all = Vec::new();
        for way in OFFERED {
            let their = format!("sentence for {way}, mine");
            let mut add = |name: &str, order: String, is| {
                let name = format!("{name}-{way}-{}", start.len());
                all.push((name, format!("{start}{order}"), is));
            };
            // Nothing was written since they took b.
            add("before", format!("{their}; press b; press a"), Is::None);
            add("between", format!("press b; {their}; press a"), Is::Line);
            add(
                "and-a-third",
                format!("press b; {their}; press c; press a"),
                Is::Line,
            );
            // The sentence is what they said last, and the agent has it.
            add("after", format!("press b; press a; {their}"), Is::None);
            add(
                "on-what-is-written",
                format!("press b; both b; send done; press a; {their}; press b"),
                Is::Line,
            );
            if start.contains("shares") {
                add(
                    "two-decisions",
                    format!("press b; press e:b; {their}; press a; press e:a"),
                    Is::Line,
                );
            }
        }
        let all = all.iter().map(|(name, order, is)| (&**name, &**order, *is));
        orders(&on, &all.collect::<Vec<_>>()).await;
    }
}

/// Blueprint compares no texts to find out for which way they are. So it doesn't notice an agent that changes only the
/// decision or only the contract while no choice is open, or that leaves them so with its own `not`. Nor a sentence that
/// the owner wrote for another way while no choice was open. Left out on purpose.
/// Nor does it know a `done` that isn't true. There the agent was told.
pub async fn what_blueprint_doesnt_notice<H: Harness>(on: impl Fn(&str) -> H) {
    use Is::{Line, None};
    let all = [
        (
            "18",
            "press b; both b; send done; contract a; send; approve; press b",
            None,
        ),
        (
            "22 decision-only-later",
            "press b; send not; decision b; send; press b",
            None,
        ),
        ("31", "decision b; send; press b", None),
        (
            "32",
            "press b; both b; send done; press a; both a; send done; contract b; send; press a",
            None,
        ),
        (
            "33 reworded-in-two-writes",
            "press b; both b; send done; contract b, 2; decision a, 2; press a, 2",
            None,
        ),
        (
            "the-decision-in-other-words",
            "press b; both b; send done; decision a, 2; send; press a, 2",
            None,
        ),
        (
            "37",
            "press b; contract b; send not; approve; press a; is approved",
            None,
        ),
        (
            "38",
            "press b; decision b; send not; approve; press b",
            None,
        ),
        (
            "39",
            "press b; contract b; press a; send not; press a",
            None,
        ),
        (
            "R3",
            "press b; both b; send done; press a; send not; approve; both c; decision a; send; press a",
            None,
        ),
        (
            "34",
            "press b; both b; send done; takes-out; shares a; send; press e:a",
            None,
        ),
        (
            "their-sentence, nothing-open",
            "sentence for b; press a; send done; approve",
            None,
        ),
        (
            "their-sentence, nothing-open, and a third",
            "sentence for b; press c; press a; send done; approve",
            None,
        ),
        // The agent began it by itself, and no `done` came after it. The two are for one way, and not for theirs.
        (
            "late, nothing-open",
            "begins both b; press a; arrives; send; approve",
            None,
        ),
        (
            "late-after-not",
            "press b; sentence for a, mine; begins contract b; press a; send not; arrives; send; approve",
            Line,
        ),
        (
            "17 a-false-done",
            "press b; decision a2; press a2; contract b; send done; approve",
            Line,
        ),
        (
            "41",
            "press b; begins both b; press c; arrives; decision c; send done; approve",
            Line,
        ),
        (
            "their-sentence, a-false-done",
            "press b; sentence for b; press a; send done; approve",
            Line,
        ),
    ];
    for (name, order, is) in all {
        let h = on(&name.replace(' ', "-"));
        let mut game = Game::new(&h).await;
        let mut last = Option::None;
        for step in order.split("; ") {
            last = game.step(step).await.or(last);
        }
        assert_eq!(last, Some(is), "{name}: {order}");
        assert!(
            game.now().await.is_parted() || ["34", "late, nothing-open"].contains(&name),
            "{name}: {order}"
        );
    }
}

/// A plan that an older Blueprint saved opens, and goes on by the rule. Where the decision and the contract had parted
/// there already, nothing tells. Left out on purpose.
pub async fn an_older_plan<H: Harness>(on: impl Fn(&str) -> H) {
    use Is::{Line, None, Same};
    let all = [
        ("open", "press b; contract b; press c; older; press a", None),
        (
            "6",
            "press b; both b; send done; older a; press c; press a",
            None,
        ),
        ("7", "press b; both b; send done; older a; press a", None),
        (
            "7 approved",
            "press b; both b; send done; older a; approve; press a",
            None,
        ),
        ("36", "press b; both b; send not; older a; press a", None),
        (
            "35",
            "press b; both b; send done; older a; decision a, 2; send; press a, 2",
            None,
        ),
        (
            "both-anew",
            "press b; both b; send done; both a2; send; approve; older; press a2",
            None,
        ),
        ("nothing-written", "press b; older; press a", None),
        (
            "29",
            "press b; press a; older; approve; press a; is approved",
            None,
        ),
        ("never", "older; approve; press a; is approved", None),
        ("since", "press b; older; contract b; press a", Line),
        // The contract is right already, so no line changes: the agent has to say `not`, or put a line in other words.
        (
            "45",
            "press b; both b; send done; older a; press b; decision b; no-done; press b; send not",
            Same,
        ),
    ];
    orders(on, &all).await;
}

/// The same numbers for the same seed.
pub(crate) struct Dice(pub u64);

impl Dice {
    pub fn below(&mut self, n: u64) -> u64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let x = (self.0 ^ (self.0 >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        let x = (x ^ (x >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        (x ^ (x >> 31)) % n
    }

    pub fn one<T: Copy>(&mut self, of: &[T]) -> T {
        of[self.below(of.len() as u64) as usize]
    }
}

/// How the agent of a random game works.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Agent {
    /// It writes the decision and the contract for one way, at once or in parts, and says what is true.
    Careful,
    /// It leaves one of the two behind, stops halfway, and says `done` whenever Blueprint takes it.
    Careless,
    /// As the careful one, but what it writes and sends arrives late.
    Slow,
}

/// How often something happened that the rule is about. A game where nothing does shows nothing.
#[derive(Debug, Default)]
pub struct Seen {
    /// Back to the agent's own way: with a line, and without.
    pub told: u64,
    pub quiet: u64,
    /// The way that was open already.
    pub same: u64,
    /// What arrived too late and was refused, and what arrived late and was taken.
    pub refused: u64,
    pub late: u64,
    pub approved: u64,
    /// Approved with a contract for another way, and the agent had brought that about by itself, or been told.
    pub parted: u64,
    /// Back with a line only because the owner wrote something themselves.
    pub theirs: u64,
    /// Back with a line, and the decision and the contract were for that way already.
    pub idle: u64,
}

/// Random orders of an owner who changes their mind and writes the line of the contract themselves, for any way, and one of
/// three agents. The careful one and the slow one go by what the owner said last, their choice or their sentence, and
/// leave the sentence alone unless a later choice is for another way. The check keeps for itself for which way the
/// agent wrote the decision and the contract, and what the agent heard.
///
/// After each press: it did what the rule says, by what the check knows. At each approval: the contract is for the way in
/// the decision, or the agent parted the two while nothing was open, or as it answered.
pub async fn random_orders<H: Harness>(h: &H, seed: u64, agent: Agent) -> Seen {
    let mut dice = Dice(seed);
    let game = Game::new(h).await;
    let mut log: Vec<String> = Vec::new();
    let mut seen = Seen::default();
    // Whether anybody wrote anything since they began to choose there, and whether the agent did.
    let (mut wrote, mut agents) = (false, false);
    // Why the two are for two ways, where the rule lets that be.
    let mut excuse: Option<&str> = None;
    // The last choice. Nothing when the agent answered `not` to it, or wrote another way since: the owner sees that.
    let mut last: Option<String> = None;
    let mut late: Option<(&str, Value)> = None;
    // Whether the agent said `done` to a way since it began what is late.
    let mut is_stale = false;
    // What the contract said as they took another way.
    let mut then: Option<String> = None;
    for turn in 0..40 {
        let now = game.now().await;
        let open = now.open().map(|x| x["words"].as_str().unwrap().to_string());
        let wrong = |what: &str, log: &[String]| {
            format!("seed {seed}, {agent:?}: {what}\n{}", log.join("; "))
        };
        let new = format!("new{turn}");
        let mut lines = now.lines().iter();
        let is_asked = lines.any(|x| x["by"] == "owner" && x["closed"] == false);
        match dice.below(11) {
            0..4 => {
                // Going back once something was written is what the rule is about.
                let of = match dice.below(4) {
                    0..2 => now.decided.clone(),
                    2 if wrote && open.is_some() => now.decided.clone(),
                    _ => dice.one(&OFFERED).to_string(),
                };
                let saw = now.see["marks"][D].clone();
                let say = json!({ "on": D, "choose": of, "saw": saw });
                let own = of == now.decided;
                if !own && !OFFERED.iter().any(|x| *x == of && *x != way(&now.decided)) {
                    // `a` isn't offered beside `a, 3`.
                    game.plan().no(OWNER, "say", say).await;
                    continue;
                }
                log.push(format!("press {of}"));
                let is = game.press(&of).await;
                let want = match &open {
                    Some(open) if *open == of => Is::Same,
                    Some(_) if own && !wrote => Is::None,
                    None if own => Is::None,
                    _ => Is::Line,
                };
                assert_eq!(is, want, "{}", wrong("the press", &log));
                let after = game.now().await;
                let rev = |now: &Now| now.see["rev"].as_u64().unwrap();
                let back = is == Is::None && open.is_some();
                assert_eq!(
                    rev(&after),
                    rev(&now) + u64::from(back),
                    "{}",
                    wrong("the version", &log)
                );
                if own && is == Is::Line {
                    seen.told += 1;
                    seen.theirs += u64::from(!agents);
                    seen.idle += u64::from(!now.is_parted());
                }
                seen.quiet += u64::from(back);
                seen.same += u64::from(is == Is::Same);
                if open.is_none() || back {
                    (wrote, agents) = (false, false);
                }
                if is == Is::Line {
                    then = (!own).then(|| now.contract.clone());
                }
                last = Some(of);
            }
            4..7 => {
                // What the agent writes. The slow one read the plan now, and it arrives later.
                let of = match (&open, dice.below(6)) {
                    (Some(_), 0) | (None, _) if agent == Agent::Careless || dice.below(3) == 0 => {
                        new
                    }
                    (Some(open), _) => open.clone(),
                    _ => format!("{}, {turn}", way(&now.decided)),
                };
                let says = match dice.below(2) {
                    0 => of.clone(),
                    _ => format!("{}, {turn}", way(&of)),
                };
                let only = match agent {
                    Agent::Careless => dice.below(3),
                    _ => 2,
                };
                // What they said last is a sentence of theirs, so only the decision follows.
                let is_last = open.is_none() || now.last("chosen") < now.last("rewritten");
                let follows = agent != Agent::Careless && now.is_theirs() && is_last;
                let theirs = open.as_deref().filter(|x| way(x) == way(&now.contract));
                let theirs = theirs.unwrap_or(way(&now.contract));
                if follows && now.decided == theirs {
                    continue;
                }
                let set = match only {
                    _ if follows => json!({ D: decision(theirs) }),
                    0 => json!({ D: decision(&of) }),
                    1 => json!({ P: text(&says) }),
                    _ => json!({ D: decision(&of), P: text(&says) }),
                };
                let write = json!({ "rev": now.see["rev"], "set": set });
                if agent == Agent::Slow {
                    if late.is_none() {
                        log.push(format!("begins {of}"));
                        late = Some(("write", write));
                        is_stale = false;
                    }
                    continue;
                }
                log.push(format!("write {}", write["set"]));
                game.plan().ok(AGENT, "write", write).await;
                (wrote, agents) = (true, true);
            }
            7 if late.is_some() => {
                let (what, args) = late.take().unwrap();
                let is_in = game.plan().ask(AGENT, what, args.clone()).await["ok"] == true;
                log.push(format!("{what} arrives, {is_in}: {args}"));
                assert!(
                    !(is_in && is_stale && what == "write"),
                    "{}",
                    wrong("begun before a `done` to a way, and it is taken", &log)
                );
                seen.late += u64::from(is_in);
                seen.refused += u64::from(!is_in);
                wrote |= is_in && what == "write";
                agents |= is_in && what == "write";
            }
            10 => {
                let sentence = format!("for {}, mine {turn}", dice.one(&OFFERED));
                log.push(format!("sentence {sentence}"));
                game.plan().rewrite(&sentence).await;
                wrote = true;
                last = None;
            }
            _ if now.see["stage"] == "writing" || is_asked => {
                let is_true = open
                    .as_ref()
                    .is_none_or(|open| *open == now.decided && way(open) == way(&now.contract));
                // A careful agent doesn't send two that are for two ways.
                if agent != Agent::Careless && now.is_parted() {
                    continue;
                }
                let did = match is_true || agent == Agent::Careless && dice.below(3) > 0 {
                    true => "done",
                    false => "not",
                };
                let send = game.handled(did).await;
                if agent == Agent::Slow && late.is_none() && dice.below(2) == 0 {
                    log.push(format!("begins send {did}"));
                    late = Some(("send", send));
                    continue;
                }
                let mut is_in = game.plan().ask(AGENT, "send", send).await["ok"] == true;
                log.push(format!("send {did}, {is_in}"));
                if !is_in && dice.below(2) == 0 {
                    is_in = game.sends("not").await;
                    log.push(format!("send not, {is_in}"));
                }
            }
            _ if now.see["stage"] == "with the owner" => {
                log.push("approve".into());
                game.approve().await;
                seen.approved += 1;
                seen.parted += u64::from(now.is_parted());
                assert!(
                    !now.is_parted() || excuse.is_some(),
                    "{}",
                    wrong("approved, and the contract is for another way", &log)
                );
                if agent != Agent::Careless {
                    assert!(
                        !now.is_parted(),
                        "{}",
                        wrong("a careful agent, and the contract is for another way", &log)
                    );
                }
                if let Some(last) = &last {
                    let is_that = way(last) == way(&now.decided);
                    assert!(
                        is_that,
                        "{}",
                        wrong("approved, and it isn't what they chose last", &log)
                    );
                }
            }
            _ => {}
        }
        // What the check knows after this step.
        let after = game.now().await;
        let is_open = after.open().is_some();
        let is_handled =
            open.is_some() && !is_open && !log.last().is_some_and(|x| x.starts_with("press"));
        if is_handled {
            let line = after
                .lines()
                .iter()
                .rfind(|x| x["on"] == D && x["chosen"] == true);
            let did = &line.unwrap()["did"];
            if did == "not" {
                last = None;
            } else {
                assert_eq!(
                    Some(&after.decided),
                    open.as_ref(),
                    "{}",
                    wrong("`done`, and `decided` isn't that way", &log)
                );
                // Where their own sentence stands, the decision is what changed.
                assert!(
                    after.is_theirs() || Some(&after.contract) != then.as_ref(),
                    "{}",
                    wrong("`done`, and the contract says the same", &log)
                );
                is_stale = true;
            }
        }
        if !is_open && open.is_none() && after.decided != now.decided {
            // By itself, with nothing open.
            last = None;
        }
        if !after.is_parted() {
            excuse = None;
        } else if is_handled {
            excuse = Some("as it answered");
        } else if open.is_none() && !now.is_parted() {
            excuse = Some("with nothing open");
        }
        game.turns().await;
    }
    // Nobody is ever stuck: the agent can always say why not, and then the owner can approve.
    if game.now().await.see["stage"] != "approved" {
        let is_in = game.sends("not").await;
        assert!(is_in, "seed {seed}, {agent:?}: stuck\n{}", log.join("; "));
        game.approve().await;
    }
    seen
}
