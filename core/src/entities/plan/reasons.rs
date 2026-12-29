//! What the owner said last at a line of the contract, and what stands there now. Where the two differ they hear it,
//! before they can approve: in one line for each place, and once for each other content.

use super::{Plan, answers::key};
use crate::{clock::By, mark::mark};
use blueprint_contract::asks::{Said, SaidBy, SaidDid};
use serde_json::{Map, Value, json};
use std::collections::{BTreeMap, BTreeSet};

/// The fields that don't change what was approved. This is the one place that says so: whatever else a line has, or gets
/// one day, does change it.
const FREE: [&str; 5] = ["key", "step", "check", "no_check", "already"];

/// What they said last at one line of the contract: with a sentence of their own, or with their approval.
struct LastWord<'a> {
    /// The line as it has to be by that.
    line: Value,
    /// The version in which they said it.
    since: u64,
    /// The text is a sentence of their own. A reason in the plan is not enough to change that.
    is_theirs: bool,
    approved: Option<&'a Value>,
}

/// One thing that is otherwise.
struct Change {
    /// The field, or `setting/<field>`.
    of: String,
    was: Value,
    now: Value,
    /// It may be a password, so its values are nowhere in the words.
    is_hidden: bool,
}

impl Change {
    /// Whether their sentence still stands goes by these. The rest is what the agent writes around it.
    fn is_of_the_sentence(&self) -> bool {
        ["says", "ends", GONE].contains(&self.of.as_str())
    }
}

/// All that they have to hear about one line of the contract.
struct News {
    /// Of all the changes, also of what the words leave out. It is `change` on the line, and by it Blueprint knows what
    /// they heard.
    mark: String,
    words: String,
    /// What they heard before this version was about something else.
    since: u64,
    is_about_their_sentence: bool,
}

impl Plan {
    /// A line that isn't true any more is taken back.
    pub(super) fn tell_what_differs(&mut self, by: &By) {
        let now = self.news();
        for line in self.lines.iter_mut().filter(|x| x.open_of(SaidBy::Agent)) {
            let said = &mut line.said;
            if said.change.is_some()
                && now.get(&said.on).map(|news| &news.mark) != said.change.as_ref()
            {
                said.closed = true;
                said.did = Some(SaidDid::TakenBack);
            }
        }
        for (on, news) in now {
            if !self.heard(&on, &news) {
                let said = &mut self.line(SaidBy::Agent, &on, &news.words, by).said;
                said.change = Some(news.mark);
                said.rewritten = news.is_about_their_sentence.then_some(true);
            }
        }
    }

    /// What stands in place of the sentence that they wrote. Nothing when it still stands, or when they approved another
    /// one since.
    pub(super) fn instead_of_theirs(&self, line: &str) -> Option<String> {
        let last = self.last_word(line).filter(|last| last.is_theirs)?;
        of_the_sentence(&changes(&last.line, self.find("contract", line)))
    }

    /// A stop takes nothing back: it ends the building, and what they approved last still counts.
    fn last_word(&self, line: &str) -> Option<LastWord<'_>> {
        let since = self.approved_at();
        let mut lines = self.approved_lines();
        let approved = lines.find(|(k, _)| *k == line).map(|(_, one)| one);
        let on = format!("contract/{line}");
        let wrote = self.said_by(SaidBy::Owner, &on);
        let wrote = wrote.filter(|x| x.rewritten.is_some() && x.rev > since);
        if let Some(sentence) = wrote.last() {
            // Around it all is as they approved it. Where they approved nothing yet, only the sentence counts.
            let around = approved.or_else(|| self.find("contract", line));
            let around = around.and_then(Value::as_object);
            let mut line = around.cloned().unwrap_or_default();
            line.insert("says".into(), json!(sentence.words));
            line.shift_remove("ends");
            return Some(LastWord {
                line: json!(line),
                since: sentence.rev,
                is_theirs: true,
                approved,
            });
        }
        let one = approved?;
        let wrote = self.wrote.get(line);
        let is_theirs = wrote.is_some_and(|wrote| one["says"] == wrote.sentence.says);
        Some(LastWord {
            line: one.clone(),
            since,
            is_theirs: is_theirs && one["ends"] != true,
            approved,
        })
    }

    fn approved_at(&self) -> u64 {
        self.approved.as_ref().map_or(0, |approved| approved.rev)
    }

    /// Each line of the contract in the approved plan, with its key.
    fn approved_lines(&self) -> impl Iterator<Item = (&str, &Value)> {
        let plan = self.approved.as_ref().map(|approved| &approved.plan);
        let lines = plan.and_then(|plan| plan.get("contract")?.as_array());
        let lines = lines.into_iter().flatten();
        lines.filter_map(|one| Some((one["key"].as_str()?, one)))
    }

    /// Each place of the contract that isn't as they said last, and that they have to hear of.
    fn news(&self) -> BTreeMap<String, News> {
        // A reason that they approved already was for another change.
        let old = self.approved.as_ref().map(|x| reasons(&x.plan));
        let (old, new) = (old.unwrap_or_default(), reasons(&self.plan));
        let has_reason = |line: &str| new.difference(&old).any(|(of, _)| *of == line);
        let approved_at = self.approved_at();
        let lines = self.approved_lines().map(|(line, _)| line);
        let lines: BTreeSet<&str> = lines.chain(self.wrote.keys().map(String::as_str)).collect();
        let news = lines.into_iter().filter_map(|line| {
            let on = format!("contract/{line}");
            let last = self.last_word(line)?;
            let mut all = changes(&last.line, self.find("contract", line));
            if last.is_theirs && self.said_why_not(&on, last.since, &all) {
                all.retain(|one| !one.is_of_the_sentence());
            }
            let is_theirs = last.is_theirs && all.iter().any(Change::is_of_the_sentence);
            let in_vain = !is_theirs && has_reason(line);
            if all.is_empty() || in_vain && !self.want_it_back(&on, approved_at) {
                return None;
            }
            // What the agent writes around a new sentence is no other matter than it was before that sentence.
            let since = if is_theirs { last.since } else { approved_at };
            Some((on, last.news(&all, is_theirs, in_vain, since)))
        });
        news.collect()
    }

    fn said_by(&self, side: SaidBy, on: &str) -> impl Iterator<Item = &Said> {
        let lines = self.lines.iter().map(|line| &line.said);
        lines.filter(move |x| x.by == side && x.on == on)
    }

    /// They want back what they approved, and the agent said `done`. Then a reason is not enough. They say it at the place
    /// or at a line of the agent about it.
    fn want_it_back(&self, on: &str, since: u64) -> bool {
        let place = |x: &Said| match x.on.strip_prefix("line/") {
            Some(n) => self
                .said_by(SaidBy::Agent, on)
                .any(|line| line.n.to_string() == n),
            None => x.on == on,
        };
        let mut lines = self.lines.iter().map(|line| &line.said);
        lines
            .any(|x| x.back.is_some() && x.rev >= since && x.did == Some(SaidDid::Done) && place(x))
    }

    /// With `not` the agent said why their sentence doesn't stand. That is for what stood there then, and nothing else.
    fn said_why_not(&self, on: &str, since: u64, all: &[Change]) -> bool {
        let now = of_the_sentence(all);
        let told = self.wrote.get(key(on)).and_then(|x| x.told.as_ref());
        let mut nots = self
            .said_by(SaidBy::Agent, on)
            .filter(|x| x.rewritten.is_some() && x.change.is_none() && x.rev >= since);
        now.is_some() && now.as_ref() == told && nots.any(|x| self.counts(x))
    }

    fn heard(&self, on: &str, news: &News) -> bool {
        let mut same = self
            .said_by(SaidBy::Agent, on)
            .filter(|x| x.change.as_ref() == Some(&news.mark));
        same.any(|x| !x.closed || x.rev >= news.since && self.counts(x))
    }

    /// They have this line of the agent open, took it, or got an answer about it. When the agent said `done` to their
    /// answer it doesn't count, because it is still so. Their words on that place are an answer too, once they had the
    /// line.
    fn counts(&self, line: &Said) -> bool {
        let at_line = format!("line/{}", line.n);
        let place = self.said_by(SaidBy::Owner, &line.on);
        let later = place.filter(|x| x.n > line.n && x.rewritten.is_none());
        let mut answers = self.said_by(SaidBy::Owner, &at_line).chain(later);
        let is_done = answers.any(|x| x.did == Some(SaidDid::Done));
        !line.closed || line.did.is_none() && !is_done
    }
}

impl LastWord<'_> {
    /// `in_vain`: the agent gave a reason, and the owner wants it back all the same.
    fn news(&self, all: &[Change], is_theirs: bool, in_vain: bool, since: u64) -> News {
        let line = match is_theirs {
            true => &self.line,
            false => self.approved.unwrap_or(&self.line),
        };
        let says = show(&line["says"]);
        let last = match (is_theirs, line["ends"] == true) {
            (true, _) => format!("You wrote {says}"),
            (false, true) => format!("You approved that {says} ends"),
            (false, false) => format!("You approved {says}"),
        };
        let what: Vec<String> = all.iter().map(in_words).collect();
        let what = what.join(", and ");
        let (back, why) = match (is_theirs, in_vain) {
            (true, _) => ("", ""),
            (false, true) => (" and want it back", ""),
            (false, false) => ("", ". The agent gave no reason"),
        };
        let content = all.iter().map(|one| json!([one.of, one.was, one.now]));
        News {
            mark: mark(&content.collect()),
            words: format!("{last}{back}, and now {what}{why}"),
            since,
            is_about_their_sentence: is_theirs,
        }
    }
}

fn of_the_sentence(all: &[Change]) -> Option<String> {
    let all = all.iter().filter(|one| one.is_of_the_sentence());
    let words: Vec<String> = all.map(in_words).collect();
    (!words.is_empty()).then(|| words.join(", and "))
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
