//! The way that the owner chose last is what they approve. Each story is an order of what both sides do.
//!
//! In these plans the contract tells for which way it is written: "for b", or "for b, 3" in other words. Blueprint
//! doesn't know that. So the checks can look at the result, and not at how the core decides.

use crate::{
    answering::{D, P, behind, decided, done, not},
    passes::Harness,
    planning::{AGENT, Plan, line},
};
use serde_json::{Value, json};

/// The ways that stand in each decision, beside what is decided there.
const OFFERED: [&str; 3] = ["a", "b", "c"];

fn text(way: &str) -> Value {
    line(&format!("for {way}"), "s2")
}

/// `a`, and `a, 3` in other words, are one way.
fn way(says: &Value) -> String {
    let says = says.as_str().unwrap_or_default();
    let says = says.strip_prefix("for ").unwrap_or(says);
    says.split(',').next().unwrap_or_default().into()
}

fn decision(says: &str) -> Value {
    let own = way(&json!(says));
    let others: Vec<&str> = OFFERED.into_iter().filter(|x| *x != own).collect();
    decided(says, &others)
}

struct Now {
    see: Value,
    decided: String,
    contract: String,
}

struct Game<'a, H: Harness> {
    h: &'a H,
    plan: Option<Plan<H::Store>>,
}

impl<'a, H: Harness> Game<'a, H> {
    /// Sent, with `a` in the decision and in the contract.
    async fn new(h: &'a H) -> Self {
        let plan = Plan::sent(h).await;
        plan.write(json!({ D: decision("a"), P: text("a") })).await;
        plan.send(&[]).await;
        Self {
            h,
            plan: Some(plan),
        }
    }

    fn plan(&self) -> &Plan<H::Store> {
        self.plan.as_ref().unwrap()
    }

    async fn now(&self) -> Now {
        let see = self.plan().see().await;
        let find = |list: &str, key: &str, field: &str| {
            let all = see["plan"][list].as_array().unwrap();
            let one = all.iter().find(|one| one["key"] == key).unwrap();
            one[field].as_str().unwrap().to_string()
        };
        let decided = find("decisions", "d", "decided");
        let contract = find("contract", "new-one/p", "says");
        Now {
            see,
            decided,
            contract,
        }
    }

    /// The numbers of the open lines of one side.
    async fn open(&self, by: &str) -> Vec<Value> {
        let see = self.plan().see().await;
        let all = see["lines"].as_array().unwrap().iter();
        let open = all.filter(|x| x["by"] == by && x["closed"] == false);
        open.map(|x| x["n"].clone()).collect()
    }

    /// As it was before Blueprint kept which way the contract is for.
    async fn becomes_old(&mut self) {
        let old = behind(self.h, "plan", |record| {
            record.as_object_mut().unwrap().remove("ways");
        });
        let plan = self.plan.take().unwrap();
        self.plan = Some(plan.again(self.h, old).await);
    }

    async fn approve(&self) {
        for n in self.open("agent").await {
            self.plan().take(&n).await;
        }
        self.plan().approve().await;
    }

    /// One step of a story. A press gives whether the agent got a line.
    async fn step(&mut self, step: &str) -> Option<bool> {
        let plan = self.plan();
        let (what, of) = step.split_once(' ').unwrap_or((step, ""));
        match what {
            "press" => return Some(plan.choose(of).await.is_u64()),
            "decision" => _ = plan.write(json!({ D: decision(of) })).await,
            "contract" => _ = plan.write(json!({ P: text(of) })).await,
            "both" => _ = plan.write(json!({ D: decision(of), P: text(of) })).await,
            "sentence" => _ = plan.rewrite(of).await,
            "send" => {
                let how = |n: &Value| match of {
                    "not" => not(n, "-"),
                    _ => done(n, "-"),
                };
                let all: Vec<Value> = self.open("owner").await.iter().map(how).collect();
                plan.send(&all).await;
            }
            "approve" => self.approve().await,
            "old" => self.becomes_old().await,
            _ => panic!("no such step: {step}"),
        }
        None
    }
}

/// Whether the last press of each order gives the agent a line. Then nobody approves before the agent answered.
async fn orders<H: Harness>(on: impl Fn(&str) -> H, orders: &[(&str, &str)], told: bool) {
    for (name, order) in orders {
        let h = on(name);
        let mut game = Game::new(&h).await;
        let mut last = None;
        let mut before = Value::Null;
        for step in order.split("; ") {
            before = game.plan().see().await;
            last = game.step(step).await;
        }
        assert_eq!(last, Some(told), "{name}: {order}");
        let now = game.now().await;
        if told {
            let line = now.see["lines"].as_array().unwrap().last().unwrap();
            assert_eq!(
                (&line["chosen"], &line["closed"]),
                (&true.into(), &false.into())
            );
            let saw = json!({ "saw": now.see["view"] });
            game.plan().no(crate::planning::OWNER, "approve", saw).await;
            assert_eq!(
                game.open("owner").await.len(),
                1,
                "{name}: the last choice counts"
            );
            // `done` is true only once the contract says something else.
            let send = json!({ "rev": now.see["rev"], "handled": [done(&line["n"], "-")] });
            game.plan().no(AGENT, "send", send).await;
            let chosen = way(&line["words"]);
            for step in [&*format!("both {chosen}, anew"), "send done", "approve"] {
                game.step(step).await;
            }
            assert_eq!(way(&json!(game.now().await.contract)), chosen, "{name}");
        } else {
            // Nothing new for the agent, and the plan stays where it was.
            assert_eq!(now.see["stage"], before["stage"], "{name}: {order}");
            let count = |see: &Value| see["lines"].as_array().unwrap().len();
            assert_eq!(count(&now.see), count(&before), "{name}: {order}");
            let mut lines = now.see["lines"].as_array().unwrap().iter();
            assert!(
                !lines.any(|x| x["chosen"] == true && x["closed"] == false),
                "{name}: {order}"
            );
        }
    }
}

/// The owner chooses what stands in the decision, and the contract is written for another way.
pub async fn the_contract_is_for_another_way<H: Harness>(on: impl Fn(&str) -> H) {
    let all = [
        ("back", "press b; contract b; send done; press a"),
        ("twice", "press b; contract b; send done; press b; press a"),
        (
            "approved",
            "press b; contract b; send done; approve; press b; press a",
        ),
        (
            "approved-back",
            "press b; contract b; send done; approve; press a",
        ),
        (
            "third",
            "press b; contract b; send done; press b; press c; press a",
        ),
        ("writing", "press b; contract b; press a"),
        ("open", "press b; contract b; press c; press a"),
        ("decision-only", "press b; decision b; press b"),
        (
            "not-in-between",
            "press b; contract b; send done; press a; send not; press b; press a",
        ),
        (
            "in-other-words",
            "press b; contract b; send done; contract b, 2; send; press a",
        ),
        (
            "the-decision-in-other-words",
            "press b; contract b; send done; decision a, 2; send; press a, 2",
        ),
        (
            "reworded-in-two-writes",
            "press b; contract b; send done; contract b, 2; decision a, 2; press a, 2",
        ),
        (
            "two-writes",
            "press b; both a2; contract b; send done; press a2",
        ),
        (
            "decision-only-later",
            "press b; send not; decision b; send; press b",
        ),
        (
            "there-and-back",
            "press b; contract b; send done; contract a; send; press b; decision b; press b",
        ),
    ];
    orders(on, &all, true).await;
}

/// The owner chooses what stands in the decision, and the contract says it.
pub async fn there_is_nothing_to_do<H: Harness>(on: impl Fn(&str) -> H) {
    let all = [
        ("nothing-written", "press b; press a"),
        (
            "both-anew",
            "press b; both b; send done; both a2; send; approve; press a2",
        ),
        (
            "both-anew-in-parts",
            "press b; both b; send done; decision a2; contract a2; send; approve; press a2",
        ),
        (
            "refused",
            "press b; send not; both a2; send; approve; press a2",
        ),
        (
            "put-back",
            "press b; contract b; press c; contract a; press a",
        ),
        (
            "answered-not",
            "press b; contract b; send done; press a; send not; approve; press a",
        ),
        ("written-already", "press b; both b; press b"),
        (
            "written-for-its-own",
            "press b; contract b; send done; press a; contract a, 2; press a",
        ),
        (
            "another-one-instead",
            "press b; both a2; send not; approve; press a2",
        ),
        (
            "in-other-words",
            "press b; send not; contract a, 2; send; approve; press a",
        ),
        (
            "the-decision-in-other-words",
            "press b; send not; decision a, 2; send; approve; press a, 2",
        ),
        (
            "the-decision-follows",
            "press b; contract b; send done; decision b; send; approve; press b",
        ),
        (
            "back-and-in-other-words",
            "press b; contract b; send done; contract a; contract a, 2; press a",
        ),
        // Their sentence is a line of its own, and no answer of the agent to a choice.
        (
            "their-own-sentence-meanwhile",
            "press b; sentence for a, mine; press a",
        ),
        (
            "their-own-sentence",
            "press b; send not; sentence for a, mine; send done; approve; press a",
        ),
    ];
    orders(on, &all, false).await;
}

/// A plan that an older Blueprint saved opens, and its choices tell enough.
pub async fn an_older_plan<H: Harness>(on: impl Fn(&str) -> H) {
    let told = [
        (
            "open",
            "press b; contract b; send done; press c; old; press a",
        ),
        ("before", "press b; contract b; send done; old; press a"),
        (
            "before-approved",
            "press b; contract b; send done; approve; old; press a",
        ),
        (
            "decision-only",
            "press b; decision b; press c; old; press b",
        ),
        // It can't know that both were written anew. One line too many, and none too few.
        (
            "both-anew",
            "press b; both b; send done; both a2; send; approve; old; press a2",
        ),
    ];
    orders(&on, &told, true).await;
    let quiet = [
        ("nothing-written", "press b; old; press a"),
        ("never", "old; approve; press a"),
    ];
    orders(&on, &quiet, false).await;
}

/// The same numbers for the same seed.
struct Dice(u64);

impl Dice {
    fn below(&mut self, n: u64) -> u64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let x = (self.0 ^ (self.0 >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        let x = (x ^ (x >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        (x ^ (x >> 31)) % n
    }

    fn one<T: Copy>(&mut self, of: &[T]) -> T {
        of[self.below(of.len() as u64) as usize]
    }
}

/// How often something happened that the two questions are about. A game where nothing does shows nothing.
#[derive(Debug, Default)]
pub struct Seen {
    pub told: u64,
    pub quiet: u64,
    pub approved: u64,
}

/// Random orders of a careful agent: it never says `done` to what isn't done, and writes the contract for another way
/// only for a choice or together with the decision. It may leave the decision behind, write in parts, and stop halfway.
/// After each press: did a line come though the contract says that way? At each approval: does it say another way than
/// the owner chose last, and the agent never heard?
pub async fn random_orders<H: Harness>(h: &H, seed: u64) -> Seen {
    let mut dice = Dice(seed);
    let mut game = Game::new(h).await;
    let mut log: Vec<String> = Vec::new();
    let mut seen = Seen::default();
    // The last choice, and whether the agent got a line for it since the owner chose something else.
    let mut last: Option<(String, bool)> = None;
    // How the contract said each way when the agent was last through with it.
    let mut texts = std::collections::BTreeMap::from([("a".to_string(), "a".to_string())]);
    // And how the decision did.
    let mut names = std::collections::BTreeMap::from([("a".to_string(), "a".to_string())]);
    // Before the first other way Blueprint keeps nothing.
    let mut begun = false;
    let mut was_old = false;
    // The contract at the last choice or `send`.
    let mut before = String::new();
    for turn in 0..30 {
        let now = game.now().await;
        let open = now.see["lines"].as_array().unwrap().iter();
        let open = open.filter(|x| x["by"] == "owner" && x["closed"] == false);
        let open = open
            .map(|x| x["words"].as_str().unwrap().to_string())
            .next();
        let (decided, contract) = (way(&json!(now.decided)), way(&json!(now.contract)));
        let is_said =
            texts.get(&contract) == Some(&now.contract.trim_start_matches("for ").to_string());
        let is_named = names.get(&decided) == Some(&now.decided);
        let mut steps: Vec<String> = Vec::new();
        let so_far = log.len();
        match (dice.below(10), &open) {
            (0..4, _) => {
                let others = OFFERED.into_iter().filter(|x| *x != decided);
                let others: Vec<&str> = others.collect();
                let of = match dice.below(2) {
                    0 => now.decided.as_str(),
                    _ => dice.one(&others),
                };
                steps.push(format!("press {of}"));
            }
            (4, _) if seed.is_multiple_of(4) && !was_old => {
                was_old = true;
                steps.push("old".into());
            }
            (4..7, Some(of)) => steps.push(match (dice.below(6), texts.get(&decided)) {
                (0, _) => format!("decision {of}"),
                (1, _) => format!("both {of}"),
                (2, _) => format!("both new{turn}"),
                (3, Some(before)) => format!("contract {before}"),
                _ => format!("contract {of}"),
            }),
            (4..7, None) => match (dice.below(6), texts.get(&decided)) {
                (0, _) => steps.push(format!("contract {contract}, {turn}")),
                (1, _) => steps.push(format!("decision {decided}, {turn}")),
                (2, _) => steps.push(format!("both new{turn}")),
                // In parts only from a plan that hangs together. Else Blueprint can't know, and a line too many comes.
                (3, _) if decided == contract && is_said && is_named => {
                    let mut parts = [format!("decision new{turn}"), format!("contract new{turn}")];
                    if dice.below(2) == 0 {
                        parts.reverse();
                    }
                    steps.extend(parts);
                }
                (4, _) if decided != contract => {
                    let name = names.get(&contract).unwrap_or(&contract);
                    steps.push(format!("decision {name}"));
                }
                (_, Some(before)) if decided != contract => {
                    steps.push(format!("contract {before}"))
                }
                _ => {}
            },
            _ if now.see["stage"] == "writing" || open.is_some() => {
                // `done` when it is true and Blueprint takes it. It doesn't when nothing is new since the choice.
                let n = &game.open("owner").await;
                let is_done = match (open.as_ref(), n.first()) {
                    (Some(of), Some(n)) if way(&json!(of)) == contract => {
                        let send = json!({ "rev": now.see["rev"], "handled": [done(n, "-")] });
                        game.plan().ask(AGENT, "send", send).await["ok"] == true
                    }
                    _ => false,
                };
                match (is_done, &open) {
                    (true, _) => log.push("send done".into()),
                    (_, Some(_)) => steps.push("send not".into()),
                    _ => steps.push("send".into()),
                }
            }
            _ if now.see["stage"] == "with the owner" => steps.push("approve".into()),
            _ => {}
        }
        let parts = steps.len() == 2;
        for step in steps {
            log.push(step.clone());
            let wrong = |what: &str| format!("seed {seed}: {what}\n{}", log.join("; "));
            let told = game.step(&step).await;
            if let Some(told) = told {
                let of = way(&json!(step.trim_start_matches("press ")));
                let own = of == decided;
                assert!(own || told, "{}", wrong("another way, and no line"));
                // Blueprint can't know what the agent never said, and an older plan doesn't tell all. Then a line too many
                // is no harm.
                let needless = own && told && of == contract && is_said && is_named && !was_old;
                assert!(!needless, "{}", wrong("a line, and there is nothing to do"));
                begun |= !own;
                seen.told += u64::from(own && told);
                seen.quiet += u64::from(own && !told);
                let heard = last.filter(|(before, heard)| *before == of && *heard);
                last = Some((of, told || heard.is_some()));
            }
            if step == "approve" {
                seen.approved += 1;
                let missed = last
                    .as_ref()
                    .filter(|(of, heard)| *of == decided && decided != contract && !heard);
                assert!(
                    missed.is_none(),
                    "{}",
                    wrong("approved, and the contract is for another way")
                );
            }
        }
        // What the agent said with this: for which way the contract is, and how both put it.
        let after = game.now().await;
        let says = after.contract.trim_start_matches("for ").to_string();
        let of = way(&json!(says));
        let decides = way(&json!(after.decided));
        let last = log.get(so_far..).and_then(<[String]>::last);
        let last = last.map_or("", String::as_str);
        let own = open.as_ref() == Some(&after.decided) && of == decides;
        let wrote = last.starts_with("both") || last.starts_with("contract") && own;
        let both = parts || wrote && after.contract != now.contract && after.contract != before;
        let reworded = open.is_none() && is_said && of == contract;
        if last == "send done" {
            names.insert(of.clone(), open.unwrap_or_default());
            texts.insert(of, says);
        } else if both {
            names.insert(of.clone(), after.decided);
            texts.insert(of, says);
        } else if last.starts_with("contract") && reworded {
            texts.insert(of, says);
        } else if last.starts_with("decision") && reworded && decided == contract && is_named {
            names.insert(way(&json!(after.decided)), after.decided);
        }
        // What was written since then is what is new.
        if both || last.starts_with("press") || last.starts_with("send") {
            before = after.contract;
        }
        if !begun {
            texts.retain(|of, _| *of == decides);
        }
    }
    seen
}
