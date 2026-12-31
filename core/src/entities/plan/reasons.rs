//! What the owner said last at a place, and what stands there now. Where the two differ they hear it, before they can
//! approve: in one line for each place, and once for each other content.

use super::{Plan, Took, answers::key};
use crate::{clock::By, mark::mark};
use blueprint_contract::asks::{Gone, Said, SaidBy, SaidDid};
use serde_json::{Map, Value, json};
use std::collections::{BTreeMap, BTreeSet};

/// The fields that don't change what was approved. This is the one place that says so: whatever else a line has, or gets
/// one day, does change it.
const FREE: [&str; 5] = ["key", "step", "check", "no_check", "already"];

/// What they said last at one place: with `back`, with a sentence of their own, or with their approval.
struct LastWord {
    /// The place as it has to be by that.
    line: Value,
    /// The version from which on they heard of it.
    since: u64,
    said: Spoke,
    /// As they approved it, when they did. Not when they want back a way that they took over it.
    approved: Option<Value>,
}

/// How they said it. What they approved, a way that they took and what holds may change with a reason in the plan.
#[derive(Clone, Copy, PartialEq)]
enum Spoke {
    Back,
    /// They want back the way that they took.
    BackToWay,
    /// They want a line to stay that the plan ends, and that they never approved in this plan.
    Stay,
    Sentence,
    Way,
    Approval,
    /// Nothing, and the plan ends it. So it holds until then, and they had it.
    Nothing,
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
        let on = format!("contract/{line}");
        let last = self.last_word(&on)?;
        let is_theirs = last.said == Spoke::Sentence;
        let all = is_theirs.then(|| changes(&last.line, at(&self.plan, &on).as_ref()))?;
        of_the_sentence(&all)
    }

    /// The newest of three counts: what they approved, a sentence of their own, and what they want back. A sentence is one
    /// only when it is newer than the approval, and a wish ends with whatever they say after it.
    /// At a decision the way that they took last stands for the first two, and where they took none nothing counts but a
    /// wish. What they want back there is that way too: `was` says it.
    /// Where they said nothing and the plan ends a line, what holds counts: `ending` says it.
    /// A stop takes nothing back: it ends the building, and what they approved last still counts.
    fn last_word(&self, on: &str) -> Option<LastWord> {
        let mut approved = self.as_approved(on);
        let since = self.approved_at();
        // Around their text all is as they approved it. Where they approved nothing yet, only the text counts.
        let with = |says: &str| {
            let around = approved.clone().or_else(|| at(&self.plan, on));
            let around = around.and_then(|x| x.as_object().cloned());
            let mut line = around.unwrap_or_default();
            line.insert("says".into(), json!(says));
            line.shift_remove("ends");
            json!(line)
        };
        let (line, since, said) = if let Some(wish) = self.wants.get(on)
            && on.starts_with("decisions/")
        {
            let way = self.way(on);
            approved = approved.filter(|one| one["says"] == wish.says);
            let said = match approved.is_none() && way == Some(wish.says.as_str()) {
                true => Spoke::BackToWay,
                false => Spoke::Back,
            };
            (json!({ "says": wish.says }), since, said)
        } else if let Some(wish) = self.wants.get(on) {
            let line = approved.clone().unwrap_or_else(|| with(&wish.says));
            let said = match wish.stays {
                true => Spoke::Stay,
                false => Spoke::Back,
            };
            (line, since, said)
        } else if on.starts_with("decisions/") {
            let way = self.way(on)?;
            (json!({ "says": way }), since, Spoke::Way)
        } else if let Some(sentence) = self.sentence_since(on, since) {
            (with(&sentence.words), sentence.rev, Spoke::Sentence)
        } else if let Some(says) = self.ending(on) {
            (with(says), since, Spoke::Nothing)
        } else {
            let one = approved.clone()?;
            let wrote = self.wrote.get(key(on));
            let is_theirs = wrote.is_some_and(|wrote| one["says"] == wrote.sentence.says);
            let said = match is_theirs && one["ends"] != true {
                true => Spoke::Sentence,
                false => Spoke::Approval,
            };
            (one, since, said)
        };
        Some(LastWord {
            line,
            since,
            said,
            approved,
        })
    }

    fn sentence_since(&self, on: &str, since: u64) -> Option<&Said> {
        let wrote = self.said_by(SaidBy::Owner, on);
        wrote
            .filter(|x| x.rewritten.is_some() && x.rev > since)
            .last()
    }

    /// The way that they took last, once it stands in the plan: the agent did it, or had it already. Once they approved
    /// another one there, that one counts.
    fn way(&self, on: &str) -> Option<&str> {
        let (way, rev) = match self.took.get(on) {
            Some(took) => (&took.way, Some(took.rev)),
            None => {
                let mut lines = self.lines.iter().rev().filter(|x| x.said.on == on);
                let last =
                    lines.find(|x| x.chose.is_some() && x.said.did == Some(SaidDid::Done))?;
                (&last.said.words, last.said.handled_rev)
            }
        };
        let is_new = rev >= Some(self.approved_at());
        let approved = self.as_approved(on);
        let stands = is_new || approved.is_some_and(|one| one["says"] == *way);
        stands.then_some(way)
    }

    /// From now on this way is theirs, and what was there before it counts for nothing: the reasons, and what they heard.
    pub(super) fn takes(&mut self, on: &str, way: &str) {
        let all = reasons(&self.plan).into_iter();
        let reasons: Vec<_> = all.filter(|(of, _)| of == on).map(|(_, why)| why).collect();
        let told = self.said_by(SaidBy::Agent, on);
        let heard = told
            .filter(|x| x.change.is_some())
            .last()
            .map_or(0, |x| x.n);
        self.took.remove(on);
        if heard > 0 || !reasons.is_empty() || self.way(on) != Some(way) {
            let took = Took {
                way: way.into(),
                rev: self.rev,
                heard,
                reasons,
            };
            self.took.insert(on.into(), took);
        }
    }

    fn approved_at(&self) -> u64 {
        self.approved.as_ref().map_or(0, |approved| approved.rev)
    }

    fn as_approved(&self, on: &str) -> Option<Value> {
        at(&self.approved.as_ref()?.plan, on)
    }

    /// What a line said that this plan ends, when they approved nothing there. The project's contract would know it, and
    /// that comes with #11. Until then it is what the plan says of it.
    fn ending(&self, on: &str) -> Option<&str> {
        let line = self.find("contract", on.strip_prefix("contract/")?)?;
        let is_new = line["ends"] == true && self.as_approved(on).is_none();
        is_new.then(|| line["says"].as_str())?
    }

    /// The text that they can want back at this place: at a decision the way that they took last, then what they approved
    /// there, a line that the plan ends, and else what was taken out last. And whether it is there to stay: then it is
    /// back also when the plan leaves it out.
    pub(super) fn was(&self, on: &str) -> Option<(String, bool)> {
        if let Some(way) = self.way(on) {
            return Some((way.into(), false));
        }
        if let Some(approved) = self.as_approved(on) {
            return approved["says"].as_str().map(|says| (says.into(), false));
        }
        if let Some(says) = self.ending(on) {
            return Some((says.into(), true));
        }
        let mut gone = self.gone.iter().rev();
        gone.find_map(|gone| {
            let (place, was) = match gone {
                Gone::Decision(one) => (format!("decisions/{}", one.decision), &one.was),
                Gone::Line(one) => (format!("contract/{}", one.line), &one.was),
            };
            (place == on).then(|| (was.clone(), false))
        })
    }

    /// Each place that isn't as they said last, and that they have to hear of.
    fn news(&self) -> BTreeMap<String, News> {
        // A reason that they approved already was for another change.
        let old = self.approved.as_ref().map(|x| reasons(&x.plan));
        let (old, new) = (old.unwrap_or_default(), reasons(&self.plan));
        let has_reason = |on: &str| {
            let overruled = self.took.get(on).map_or(&[][..], |x| &x.reasons);
            let mut new = new.difference(&old).filter(|(of, _)| of == on);
            new.any(|(_, why)| !overruled.contains(why))
        };
        let approved_at = self.approved_at();
        let approved = self.approved.iter();
        let approved = approved.filter_map(|x| x.plan.get("contract")?.as_array());
        let lines = approved.flatten().filter_map(|one| one["key"].as_str());
        let lines = lines.chain(self.wrote.keys().map(String::as_str));
        let places = lines.map(|line| format!("contract/{line}"));
        let ways = self.lines.iter().filter(|line| line.chose.is_some());
        let places = places.chain(ways.map(|line| line.said.on.clone()));
        let places = places.chain(self.took.keys().cloned());
        let ends = self
            .entries("contract")
            .filter(|(_, line)| line["ends"] == true);
        let places = places.chain(ends.map(|(key, _)| format!("contract/{key}")));
        let places: BTreeSet<String> = places.chain(self.wants.keys().cloned()).collect();
        let news = places.into_iter().filter_map(|on| {
            let last = self.last_word(&on)?;
            let now = at(&self.plan, &on);
            if last.said == Spoke::Stay && now.is_none() {
                return None;
            }
            let mut all = changes(&last.line, now.as_ref());
            // What a line says while it ends is no other text.
            if last.said == Spoke::Stay && all.iter().any(|one| one.of == "ends") {
                all.retain(|one| one.of == "ends");
            }
            let is_sentence = last.said == Spoke::Sentence;
            if is_sentence && self.said_why_not(&on, last.since, &all) {
                all.retain(|one| !one.is_of_the_sentence());
            }
            let said = match last.said {
                // Their sentence stands, and what is around it is as they approved it or not.
                Spoke::Sentence if !all.iter().any(Change::is_of_the_sentence) => Spoke::Approval,
                said => said,
            };
            let may_change = matches!(said, Spoke::Approval | Spoke::Way | Spoke::Nothing);
            if all.is_empty() || may_change && has_reason(&on) {
                return None;
            }
            // What the agent writes around a new sentence is no other matter than it was before that sentence.
            let since = match said {
                Spoke::Sentence => last.since,
                _ => approved_at,
            };
            Some((on, last.news(&all, said, since)))
        });
        news.collect()
    }

    fn said_by(&self, side: SaidBy, on: &str) -> impl Iterator<Item = &Said> {
        let lines = self.lines.iter().map(|line| &line.said);
        lines.filter(move |x| x.by == side && x.on == on)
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
        let overruled = self.took.get(on).map_or(0, |x| x.heard);
        same.any(|x| !x.closed || x.n > overruled && x.rev >= news.since && self.counts(x))
    }

    /// They have this line of the agent open, took it, or got an answer about it. Whatever they say about that place once
    /// they had the line is an answer to it. When the agent said `done` to one it doesn't count, because it is still so.
    fn counts(&self, line: &Said) -> bool {
        let mut answers = self.lines.iter().map(|x| &x.said).filter(|x| {
            let is_later = x.by == SaidBy::Owner && x.n > line.n && x.rewritten.is_none();
            is_later && self.place(&x.on) == Some(&line.on)
        });
        let is_done = answers.any(|x| x.did == Some(SaidDid::Done));
        !line.closed || line.did.is_none() && !is_done
    }
}

impl LastWord {
    fn news(&self, all: &[Change], said: Spoke, since: u64) -> News {
        let approved = self.approved.as_ref();
        let line = match said {
            Spoke::Sentence | Spoke::Way => &self.line,
            _ => approved.unwrap_or(&self.line),
        };
        let says = show(&line["says"]);
        let that = match line["ends"] == true {
            true => format!("that {says} ends"),
            false => says.clone(),
        };
        let last = match said {
            Spoke::Sentence => format!("You wrote {says}"),
            Spoke::Way => format!("You took {says}"),
            Spoke::Approval => format!("You approved {that}"),
            Spoke::BackToWay => format!("You took {says} and want it back"),
            Spoke::Back if approved.is_some() => format!("You approved {that} and want it back"),
            Spoke::Back => format!("You wanted {says} back"),
            Spoke::Stay => format!("You wanted {says} to stay"),
            Spoke::Nothing => format!("The plan ends {says}"),
        };
        let why = match said {
            Spoke::Approval | Spoke::Way | Spoke::Nothing => ". The agent gave no reason",
            _ => "",
        };
        let what: Vec<String> = all.iter().map(in_words).collect();
        let what = match said {
            Spoke::Nothing => String::new(),
            _ => format!(", and now {}", what.join(", and ")),
        };
        let content = all.iter().map(|one| json!([one.of, one.was, one.now]));
        // Another text that ends is another change.
        let ends = (said == Spoke::Nothing).then(|| says.into());
        let content = content.chain(ends);
        News {
            mark: mark(&content.collect()),
            words: format!("{last}{what}{why}"),
            since,
            is_about_their_sentence: said == Spoke::Sentence,
        }
    }
}

/// What stands at a place that they can want back. A decision says what was decided, and nothing else of it counts.
fn at(plan: &Map<String, Value>, on: &str) -> Option<Value> {
    let (field, key) = on.split_once('/')?;
    let text = match field {
        "contract" => None,
        "decisions" => Some("decided"),
        _ => return None,
    };
    let one = plan.get(field)?.as_array()?;
    let one = one.iter().find(|one| one["key"] == key)?;
    Some(match text {
        Some(text) => json!({ "says": one[text] }),
        None => one.clone(),
    })
}

fn of_the_sentence(all: &[Change]) -> Option<String> {
    let all = all.iter().filter(|one| one.is_of_the_sentence());
    let words: Vec<String> = all.map(in_words).collect();
    (!words.is_empty()).then(|| words.join(", and "))
}

/// The reasons that the agent gave, each with its place. Another space makes no new one.
fn reasons(plan: &Map<String, Value>) -> BTreeSet<(String, String)> {
    let all = plan.get("short").and_then(|short| short["was"].as_array());
    let all = all.into_iter().flatten().filter_map(|one| {
        let why: Vec<&str> = one["why"].as_str()?.split_whitespace().collect();
        let line = one["line"].as_str().map(|line| format!("contract/{line}"));
        let decision = || Some(format!("decisions/{}", one["decision"].as_str()?));
        Some((line.or_else(decision)?, why.join(" ")))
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
