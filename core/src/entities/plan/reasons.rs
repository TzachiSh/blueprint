//! What the owner approved and that is gone or different now. Without a reason of the agent they get a line about it.
//! Only the contract, against the approved plan, and not a sentence that the owner wrote: `handled` tells of that one.

use super::{Plan, answers::key};
use crate::{clock::By, mark::mark};
use blueprint_contract::asks::{Said, SaidBy, SaidDid};
use serde_json::{Map, Value, json};
use std::collections::{BTreeMap, BTreeSet};

/// They don't change what was approved. Whatever else a line has, or gets one day, does.
const FREE: [&str; 5] = ["key", "step", "check", "no_check", "already"];

/// One thing that is otherwise.
struct Change {
    /// The field, or `setting/<field>`.
    of: String,
    was: Value,
    now: Value,
    /// It may be a password, so its values are nowhere in the words.
    is_hidden: bool,
}

/// All that is otherwise in one line of the contract, and what the owner reads about it.
struct News {
    /// Of all the changes, also of what the words leave out. It is the `id` of the line, and by it Blueprint knows what
    /// they heard.
    mark: String,
    words: String,
}

impl Plan {
    /// They hear it once for each other content. A line that isn't true any more is taken back.
    pub(super) fn tell_what_has_no_reason(&mut self, by: &By) {
        let now = self.without_a_reason();
        for line in self.lines.iter_mut().filter(|x| x.open_of(SaidBy::Agent)) {
            let said = &mut line.said;
            if said.id.is_some() && now.get(&said.on).map(|news| &news.mark) != said.id.as_ref() {
                said.closed = true;
                said.did = Some(SaidDid::TakenBack);
            }
        }
        for (on, news) in now {
            if !self.heard(&on, &news.mark) {
                self.line(SaidBy::Agent, &on, &news.words, by).said.id = Some(news.mark);
            }
        }
    }

    /// Each place of the contract that isn't as the owner approved it, and has no reason.
    fn without_a_reason(&self) -> BTreeMap<String, News> {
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
            if has_reason(line) {
                return None;
            }
            let mut all = changes(was, self.find("contract", line));
            if self.wrote.contains_key(line) {
                // `handled` tells when their sentence doesn't stand. That it was to end, and doesn't, is told here,
                // unless they wrote it anew: then that is what they want.
                let is_theirs = was["ends"] != true || self.wrote_since(&on, approved.rev);
                all.retain(|one| match one.of.as_str() {
                    "says" => false,
                    "ends" | GONE => !is_theirs,
                    _ => true,
                });
            }
            Some((on, news(was, &all)?))
        });
        lines.collect()
    }

    fn said_by(&self, side: SaidBy, on: &str) -> impl Iterator<Item = &Said> {
        let lines = self.lines.iter().map(|line| &line.said);
        lines.filter(move |x| x.by == side && x.on == on)
    }

    fn wrote_since(&self, on: &str, rev: u64) -> bool {
        let mut theirs = self.said_by(SaidBy::Owner, on);
        theirs.any(|x| x.rewritten.is_some() && x.rev > rev)
    }

    /// They have it open, took it, or got an answer about it. When the agent said `done` to their answer and it is still
    /// so, they hear it again. Their words on that place are an answer too, once they had the line.
    fn heard(&self, on: &str, mark: &str) -> bool {
        let since = self.approved.as_ref().map_or(0, |approved| approved.rev);
        let is_done = |n: u64| {
            let at_line = format!("line/{n}");
            let place = self.said_by(SaidBy::Owner, on);
            let later = place.filter(|x| x.n > n && x.rewritten.is_none());
            let mut answers = self.said_by(SaidBy::Owner, &at_line).chain(later);
            answers.any(|x| x.did == Some(SaidDid::Done))
        };
        let mut same = self
            .said_by(SaidBy::Agent, on)
            .filter(|x| x.rev >= since && x.id.as_deref() == Some(mark));
        same.any(|x| !x.closed || x.did.is_none() && !is_done(x.n))
    }
}

/// The reasons that the agent gave, each with its line of the contract. Another space makes no new one.
fn reasons(plan: &Map<String, Value>) -> BTreeSet<(&str, String)> {
    let all = plan.get("short").and_then(|short| short["was"].as_array());
    let all = all.into_iter().flatten().filter_map(|one| {
        let why: Vec<&str> = one["why"].as_str()?.split_whitespace().collect();
        Some((one["line"].as_str()?, why.join(" ")))
    });
    all.collect()
}

/// Stands for the whole line, when it isn't there any more.
const GONE: &str = "";

fn changes(was: &Value, now: Option<&Value>) -> Vec<Change> {
    let Some(now) = now else {
        let (was, now) = (Value::Bool(true), Value::Null);
        let of = GONE.into();
        return vec![Change {
            of,
            was,
            now,
            is_hidden: false,
        }];
    };
    let ends = |line: &Value| json!(line["ends"] == true);
    let mut all = vec![Change {
        of: "ends".into(),
        was: ends(was),
        now: ends(now),
        is_hidden: false,
    }];
    let but: Vec<&str> = FREE.into_iter().chain(["ends", "setting"]).collect();
    all.extend(each("", was, now, &but, |_| false));
    let (was, now) = (&was["setting"], &now["setting"]);
    let is_secret = was["secret"] == true || now["secret"] == true;
    let is_hidden = |name: &str| is_secret && !["name", "type", "secret"].contains(&name);
    all.extend(each("setting/", was, now, &[], is_hidden));
    all.retain(|one| one.was != one.now);
    all
}

/// Each field that one of the two has.
fn each(
    of: &str,
    was: &Value,
    now: &Value,
    but: &[&str],
    is_hidden: impl Fn(&str) -> bool,
) -> Vec<Change> {
    let names = [was, now].into_iter().filter_map(Value::as_object);
    let names: BTreeSet<&String> = names.flat_map(Map::keys).collect();
    let names = names
        .into_iter()
        .filter(|name| !but.contains(&name.as_str()));
    let change = |name: &String| Change {
        of: format!("{of}{name}"),
        was: was[name].clone(),
        now: now[name].clone(),
        is_hidden: is_hidden(name),
    };
    names.map(change).collect()
}

fn news(was: &Value, all: &[Change]) -> Option<News> {
    if all.is_empty() {
        return None;
    }
    let says = was["says"].as_str().unwrap_or_default();
    let approved = match was["ends"] == true {
        true => format!("that \"{says}\" ends"),
        false => format!("\"{says}\""),
    };
    let what: Vec<String> = all.iter().map(in_words).collect();
    let what = what.join(", and ");
    let content = all.iter().map(|one| json!([one.of, one.was, one.now]));
    Some(News {
        mark: mark(&content.collect()),
        words: format!("You approved {approved}, and now {what}. The agent gave no reason"),
    })
}

fn in_words(one: &Change) -> String {
    let (was, now) = (&one.was, &one.now);
    let name = match one.of.as_str() {
        GONE => return "it is taken out".into(),
        "ends" if *now == true => return "it ends".into(),
        "ends" => return "it stays".into(),
        "says" => return format!("it says {}", show(now)),
        of => match of.strip_prefix("setting/") {
            Some(name) => format!("the {name} of its setting"),
            None => format!("its {of}"),
        },
    };
    match (was, now) {
        (Value::Null, _) if one.is_hidden => format!("{name} is there, which wasn't"),
        (Value::Null, now) => format!("{name} is {}, which wasn't there", show(now)),
        (_, Value::Null) if one.is_hidden => format!("{name} is taken out"),
        (was, Value::Null) => format!("{name} {} is taken out", show(was)),
        _ if one.is_hidden => format!("{name} is another one"),
        (was, now) => format!("{name} is {} and was {}", show(now), show(was)),
    }
}

fn show(value: &Value) -> String {
    match value {
        Value::String(text) => format!("\"{text}\""),
        other => other.to_string(),
    }
}
