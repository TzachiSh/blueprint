//! The owner answers: a press, words, or a sentence of their own. And the one approval at the end.
//! What they say is a line with a number. It never changes, and it is open until the agent handled exactly that number.

use super::{Chose, Line, Plan, Wish, Wrote};
use crate::{No, clock::By, mark::mark, no};
use blueprint_contract::{
    asks::{Approved, Look, Press, Said, SaidBy, SaidDid, Sentence, Stage},
    code,
};
use serde_json::{Value, json};

impl Plan {
    /// Whatever they press counts only for the text that they saw.
    pub fn saw(&self, on: &str, saw: &str) -> Result<(), No> {
        match self.marks().get(on) {
            Some(now) if now == saw => Ok(()),
            Some(_) => no(code!("written_anew"), "saw", []),
            None => no(code!("not_in_plan"), "on", []),
        }
    }

    /// They looked at a decision. It says nothing about what they chose there.
    pub fn looked(&mut self, on: &str, saw: &str, by: &By) {
        let look = look(saw, by);
        self.seen.insert(key(on).into(), look);
    }

    /// The newest choice counts. Another way than the agent decided is a line, and the agent writes it into the contract.
    /// For the agent's own way there is nothing to do, unless the agent or they wrote something since they took one that is
    /// still open: then it is a line too. If nobody did, a `write` begun for that one is refused by the new version.
    ///
    /// The `rev` of an open choice is the last version in which nobody wrote anything since they began to choose there.
    /// So one that takes the place of an open one keeps it, and the version that going back makes moves it along.
    pub fn choose(&mut self, on: &str, way: &str, by: &By) -> Result<Option<u64>, No> {
        let decision = self.find("decisions", key(on)).cloned().unwrap_or_default();
        let own = decision["decided"] == way;
        let mut others = decision["instead"].as_array().into_iter().flatten();
        if !own && !others.any(|other| other["says"] == way) {
            return no(code!("way_unknown"), "choose", []);
        }
        self.wants.remove(on);
        let mut lines = self.lines.iter_mut();
        let open = lines.find(|line| line.said.on == on && line.is_open_choice());
        let since = open.as_ref().map(|line| line.said.rev);
        if let Some(line) = open {
            if line.said.words == way {
                return Ok(Some(line.said.n));
            }
            take_back(std::iter::once(line));
        }
        if own && since.is_none_or(|rev| rev == self.rev) {
            if since.is_some() {
                let open = self.lines.iter_mut().filter(|line| line.is_open_choice());
                for line in open.filter(|line| line.said.rev == self.rev) {
                    line.said.rev += 1;
                }
                self.rev += 1;
            }
            let overruled = self.overruled_at(on);
            for line in self.lines.iter_mut().filter(|line| line.said.on == on) {
                match line.chose.as_mut() {
                    Some(chose) if line.said.words == way => chose.overruled = overruled.clone(),
                    Some(chose) => chose.is_over = true,
                    None => {}
                }
            }
            return Ok(None);
        }
        let contract = self.entries("contract");
        let chose = Chose {
            was: decision["decided"].as_str().unwrap_or_default().into(),
            settles: settles(&decision),
            contract: contract.map(|(key, x)| (key.into(), says(x))).collect(),
            is_over: false,
            overruled: None,
        };
        let line = self.line(SaidBy::Owner, on, way, by);
        line.chose = Some(chose);
        line.said.rev = since.unwrap_or(line.said.rev);
        let n = line.said.n;
        self.opens();
        Ok(Some(n))
    }

    /// Their own words, on any place. On a line of the agent they answer it.
    pub fn words(&mut self, on: &str, words: &str, by: &By) -> u64 {
        if let Some(line) = self.asked(on) {
            line.said.closed = true;
        }
        let n = self.line(SaidBy::Owner, on, words, by).said.n;
        self.opens();
        n
    }

    /// Words that want back the way that they took, what they approved there, or what was taken out. It takes the place of a sentence and of a
    /// way that the agent didn't handle yet, and an open line about a change is for what they said before.
    pub fn want_back(&mut self, on: &str, words: &str, by: &By) -> Result<u64, No> {
        let place = self.place(on).map(str::to_string);
        let wanted = place.and_then(|place| Some((self.was(&place)?, place)));
        let Some(((says, stays), place)) = wanted else {
            return no(code!("nothing_to_want_back"), "back", []);
        };
        let n = self.words(on, words, by);
        let before = self.lines.iter_mut().filter(|line| line.said.on == place);
        take_back(before.filter(|line| {
            let is_sentence = line.said.rewritten.is_some() && line.said.by == SaidBy::Owner;
            is_sentence || line.chose.is_some() || line.said.change.is_some()
        }));
        self.lines[n as usize - 1].said.back = Some(true);
        self.wants.insert(place, Wish { n, says, stays });
        Ok(n)
    }

    /// Their own sentence stands at once, and the agent looks whether the rest still fits.
    pub fn rewrite(&mut self, on: &str, sentence: &str, by: &By) -> Result<u64, No> {
        let line = self.find_mut("contract", key(on));
        let Some(line) = line.and_then(Value::as_object_mut) else {
            return no(code!("not_in_plan"), "on", []);
        };
        if line.get("says").is_some_and(|now| now == sentence) {
            return no(code!("says_that_already"), "says", []);
        }
        line.insert("says".into(), json!(sentence));
        line.shift_remove("already");
        line.shift_remove("ends");
        let left = mark(&json!(line));
        self.rev += 1;
        let before = self.lines.iter_mut();
        take_back(before.filter(|line| line.said.on == on && line.said.rewritten.is_some()));
        let line = self.line(SaidBy::Owner, on, sentence, by);
        line.said.rewritten = Some(true);
        let n = line.said.n;
        let sentence = Sentence {
            says: sentence.into(),
            by: line.said.name.clone(),
            at: line.said.at,
            mark: Some(left),
        };
        let told = None;
        self.wrote.insert(key(on).into(), Wrote { sentence, told });
        self.wants.remove(on);
        self.opens();
        Ok(n)
    }

    /// What only they can set up is there, or isn't after all.
    pub fn set_up(&mut self, on: &str, ready: bool, saw: &str, by: &By) {
        let look = look(saw, by);
        match ready {
            true => self.ready.insert(key(on).into(), look),
            false => self.ready.remove(key(on)),
        };
    }

    /// Nobody builds until they approve again.
    pub fn stop(&mut self, by: &By) -> Result<(), No> {
        if self.state != Stage::Approved {
            let stage = [("stage", json!(self.state))];
            return no(code!("nobody_builds"), "plan", stage);
        }
        self.state = Stage::WithTheOwner;
        self.stopped = Some(by.press());
        Ok(())
    }

    /// They take what the agent said.
    pub fn taken(&mut self, on: &str) -> Result<(), No> {
        match self.asked(on) {
            Some(line) => line.said.closed = true,
            None => return no(code!("no_such_line"), "on", []),
        }
        Ok(())
    }

    /// Of exactly what is on the screen, and for the whole.
    pub fn approve(&mut self, saw: &str, by: &By) -> Result<(), No> {
        if saw != self.view() {
            return no(code!("new_since"), "saw", []);
        }
        if self.state != Stage::WithTheOwner {
            let code = match self.state {
                Stage::Writing => code!("not_sent_yet"),
                Stage::Approved => code!("approved_already"),
                _ => code!("plan_over"),
            };
            return no(code, "plan", []);
        }
        let open = self.lines.iter().filter(|line| !line.said.closed);
        let open: Vec<Value> = open.map(|line| in_short(&line.said)).collect();
        if !open.is_empty() {
            return no(code!("still_open"), "plan", [("open", open.into())]);
        }
        let not_looked_at = self.not_looked_at();
        let Press { by, at } = by.press();
        self.rev += 1;
        self.state = Stage::Approved;
        self.stopped = None;
        self.gone.clear();
        self.wants.clear();
        self.approved = Some(Approved {
            rev: self.rev,
            by,
            at,
            plan: self.plan.clone(),
            not_looked_at,
        });
        Ok(())
    }

    /// Over, for good.
    pub fn drop(&mut self, by: &By) {
        self.state = Stage::Dropped;
        self.dropped = Some(by.press());
    }

    /// A new line, of either side. Its number is one more than the last.
    pub(super) fn line(&mut self, side: SaidBy, on: &str, words: &str, by: &By) -> &mut Line {
        let Press { by: name, at } = by.press();
        let said = Said {
            n: self.lines.len() as u64 + 1,
            by: side,
            name,
            at,
            on: on.into(),
            closed: false,
            words: words.into(),
            id: (side == SaidBy::Owner).then(|| by.ask.into()),
            chosen: None,
            rev: self.rev,
            did: None,
            how: None,
            handled_rev: None,
            rewritten: None,
            back: None,
            answers: None,
            change: None,
            offers: None,
        };
        self.lines.push(Line { said, chose: None });
        let last = self.lines.len() - 1;
        &mut self.lines[last]
    }

    /// The open line of the agent that `line/<n>` names.
    fn asked(&mut self, on: &str) -> Option<&mut Line> {
        let n: u64 = on.strip_prefix("line/")?.parse().ok()?;
        let mut lines = self.lines.iter_mut();
        lines.find(|line| line.said.n == n && line.open_of(SaidBy::Agent))
    }

    /// There is something for the agent to do, so nobody builds.
    fn opens(&mut self) {
        if self.state == Stage::Approved {
            self.state = Stage::WithTheOwner;
        }
    }
}

fn look(saw: &str, by: &By) -> Look {
    let Press { by, at } = by.press();
    let saw = saw.into();
    Look { saw, by, at }
}

/// `decisions/<key>`, `contract/<thing>/<line>` or `setup/<key>`, without its first part.
pub(super) fn key(on: &str) -> &str {
    on.split_once('/').map_or("", |(_, key)| key)
}

/// The lines of the contract that say what was decided.
pub(super) fn settles(decision: &Value) -> Vec<String> {
    let all = decision["settles"].as_array().into_iter().flatten();
    all.filter_map(Value::as_str).map(str::to_string).collect()
}

/// The mark of what a line of the contract says, and whether it ends. Its example and its step may change without that.
pub(super) fn says(line: &Value) -> String {
    let ends = line["ends"] == true;
    mark(&json!([
        line["says"],
        line["detail"],
        line["setting"],
        ends
    ]))
}

/// An open line for a refusal: its number and its words. The way out leaves only the first ones.
fn in_short(said: &Said) -> Value {
    json!({ "line": said.n, "about": said.words })
}

fn take_back<'a>(lines: impl Iterator<Item = &'a mut Line>) {
    for line in lines.filter(|line| !line.said.closed) {
        line.said.closed = true;
        line.said.did = Some(SaidDid::TakenBack);
    }
}
