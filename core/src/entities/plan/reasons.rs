//! What the owner approved and that is gone or different now. Without a reason of the agent they get a line about it.
//! Only the contract, against the approved plan, and not a sentence that the owner wrote: `handled` tells of that one.

use super::{Plan, answers::key};
use crate::clock::By;
use blueprint_contract::asks::{SaidBy, SaidDid};
use serde_json::{Map, Value};
use std::collections::{BTreeMap, BTreeSet};

/// So each of these lines begins, and no other one. By that Blueprint knows them again.
const APPROVED: &str = "You approved ";

impl Plan {
    /// They hear it once for each other text. A line that isn't true any more is taken back.
    pub(super) fn tell_what_has_no_reason(&mut self, by: &By) {
        let now = self.without_a_reason();
        for line in self.lines.iter_mut().filter(|x| x.open_of(SaidBy::Agent)) {
            let said = &mut line.said;
            if said.words.starts_with(APPROVED) && now.get(&said.on) != Some(&said.words) {
                said.closed = true;
                said.did = Some(SaidDid::TakenBack);
            }
        }
        for (on, words) in now {
            if !self.heard(&on, &words) {
                self.line(SaidBy::Agent, &on, &words, by);
            }
        }
    }

    /// Each place of the contract, with what the owner approved there and what is there now.
    fn without_a_reason(&self) -> BTreeMap<String, String> {
        let Some(approved) = &self.approved else {
            return BTreeMap::new();
        };
        // One that they approved already was for another change.
        let (old, new) = (reasons(&approved.plan), reasons(&self.plan));
        let has_reason = |line: &str| new.difference(&old).any(|(of, _)| *of == line);
        let lines = approved.plan.get("contract").and_then(Value::as_array);
        let lines = lines.into_iter().flatten().filter_map(|was| {
            let on = format!("contract/{}", was["key"].as_str()?);
            let line = key(&on);
            let now = self.find("contract", line);
            let what = differs(was, now, self.wrote.contains_key(line))?;
            (!has_reason(line)).then(|| {
                let ends = if was["ends"] == true { " ends" } else { "" };
                let that = if ends.is_empty() { "" } else { "that " };
                let says = was["says"].as_str().unwrap_or_default();
                let words = format!(
                    "{APPROVED}{that}\"{says}\"{ends}, and now {what}. The agent gave no reason"
                );
                (on, words)
            })
        });
        lines.collect()
    }

    /// They have it open, took it, or got an answer about it. When the agent said `done` to their answer and it is still
    /// so, they hear it again.
    fn heard(&self, on: &str, words: &str) -> bool {
        let since = self.approved.as_ref().map_or(0, |approved| approved.rev);
        let is_done = |n: u64| {
            let on = format!("line/{n}");
            let mut lines = self.lines.iter().map(|line| &line.said);
            lines.any(|x| x.by == SaidBy::Owner && x.on == on && x.did == Some(SaidDid::Done))
        };
        let lines = self.lines.iter().map(|line| &line.said);
        let mut same = lines
            .filter(|x| x.by == SaidBy::Agent && x.rev >= since && x.on == on && x.words == words);
        same.any(|x| !x.closed || x.did.is_none() && !is_done(x.n))
    }
}

/// The reasons that the agent gave, each with its line of the contract.
fn reasons(plan: &Map<String, Value>) -> BTreeSet<(&str, &str)> {
    let all = plan.get("short").and_then(|short| short["was"].as_array());
    let all = all.into_iter().flatten();
    all.filter_map(|one| Some((one["line"].as_str()?, one["why"].as_str()?)))
        .collect()
}

/// What is otherwise, in words. `owners`: they wrote the sentence, so only what the agent wrote around it counts.
fn differs(was: &Value, now: Option<&Value>, owners: bool) -> Option<String> {
    let Some(now) = now else {
        return (!owners).then(|| "it is taken out".into());
    };
    let (ended, ends) = (was["ends"] == true, now["ends"] == true);
    if ended != ends {
        let what = if ends { "it ends" } else { "it stays" };
        return (!owners).then(|| what.into());
    }
    let mut all = Vec::new();
    if !owners && was["says"] != now["says"] {
        all.push(format!("it says {}", show(&now["says"])));
    }
    all.extend(field("detail", &was["detail"], &now["detail"]));
    let (old, new) = (&was["setting"], &now["setting"]);
    if old.is_object() && new.is_object() && old["secret"] != true && new["secret"] != true {
        let (old, new) = (old.as_object(), new.as_object());
        let names = old.into_iter().chain(new).flat_map(Map::keys);
        let names: BTreeSet<&String> = names.collect();
        let of = |all: Option<&Map<String, Value>>, name: &str| {
            all.and_then(|all| all.get(name).cloned())
                .unwrap_or_default()
        };
        all.extend(
            names
                .into_iter()
                .filter_map(|name| field(name, &of(old, name), &of(new, name))),
        );
    } else if old != new {
        // Of a secret nothing is repeated.
        all.push("its setting is another one".into());
    }
    (!all.is_empty()).then(|| all.join(", and "))
}

fn field(name: &str, was: &Value, now: &Value) -> Option<String> {
    (was != now).then(|| match (was, now) {
        (Value::Null, now) => format!("its {name} is {}, which wasn't there", show(now)),
        (was, Value::Null) => format!("its {name} {} is taken out", show(was)),
        (was, now) => format!("its {name} is {} and was {}", show(now), show(was)),
    })
}

fn show(value: &Value) -> String {
    match value {
        Value::String(text) => format!("\"{text}\""),
        other => other.to_string(),
    }
}
