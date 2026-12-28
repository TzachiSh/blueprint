//! Which way the contract is written for, decision by decision. What a decision says doesn't tell that: the agent may
//! have written the contract for a choice of the owner, and left the decision as it was.
//!
//! Only the agent can tell, and it does in two ways: it says `done` to a choice, or it writes a decision and its lines
//! anew. Blueprint keeps how the lines were then. Texts are compared, never understood.
//! Check: checks/tests/ways.rs

use super::{
    Chose, Line, Plan,
    answers::{key, says, settles},
};
use blueprint_contract::asks::{SaidBy, SaidDid};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

/// It is there from the first other way that the owner took on a decision. Before that the contract is for what the
/// agent decided.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Ways {
    /// The contract as it was when it was for a way, once for each way. `was` is the way.
    known: Vec<Chose>,
    /// The decision and the contract at the last choice there or the last `send`.
    since: Chose,
}

impl Ways {
    fn new(now: Chose) -> Self {
        Self {
            known: vec![now.clone()],
            since: now,
        }
    }

    /// The contract as it is now is for this way.
    fn is_for(&mut self, way: &str, now: &Chose) {
        self.known.retain(|one| one.was != way);
        let was = way.into();
        self.known.push(Chose { was, ..now.clone() });
    }

    fn says(&self, way: &str, now: &Chose) -> bool {
        let mut known = self.known.iter();
        known.any(|one| one.was == way && one.same_lines(now))
    }

    /// New lines are for what the decision says when that is new too, or is the choice that is `open`.
    fn both(&mut self, now: &Chose, open: Option<&str>) -> bool {
        let decided = self.since.was != now.was || open == Some(&*now.was);
        let both = decided && !self.since.same_lines(now);
        if both {
            self.is_for(&now.was, now);
            self.since = now.clone();
        }
        both
    }

    /// After one `write`. Several of them may be parts of one change, so they are looked at together, before the next
    /// choice or `send`. Not while the contract is for another way than the decision says, or a choice is open: then two
    /// of them may be about two ways, and each has to tell by itself.
    fn written(&mut self, now: Chose, open: Option<&str>, chosen: bool) {
        if open.is_none() && !self.says(&self.since.was, &self.since) {
            self.follow(now, open, chosen);
        } else if !(open.is_some() && self.both(&now, open)) && self.says(&now.was, &now) {
            self.since = now;
        }
    }

    /// What the agent wrote since. While a choice is open any other change may be half of what it writes for that, so
    /// it tells nothing. Else lines alone are the same way in other words, unless they went back to what they were for
    /// one, and so is a decision alone. `chosen`: the owner took what the decision says now as another way before.
    fn follow(&mut self, now: Chose, open: Option<&str>, chosen: bool) {
        if self.both(&now, open) {
            return;
        }
        let renamed = self.since.was != now.was;
        if open.is_none() && renamed && !chosen && self.says(&self.since.was, &self.since) {
            self.is_for(&now.was, &now);
        } else if open.is_none() && !renamed && !self.known.iter().any(|one| one.same_lines(&now)) {
            let old = std::mem::take(&mut self.since.contract);
            let all: BTreeSet<&String> = old.keys().chain(now.contract.keys()).collect();
            for line in all {
                self.reword(line, old.get(line), now.contract.get(line));
            }
        }
        self.since = now;
    }

    /// Whatever way the line was for, it is for the same one in its new words.
    fn reword(&mut self, line: &str, old: Option<&String>, new: Option<&String>) {
        let all = self.known.iter_mut().chain([&mut self.since]);
        for one in all.filter(|one| one.contract.get(line) == old) {
            match new {
                Some(new) => _ = one.contract.insert(line.into(), new.clone()),
                None => _ = one.contract.remove(line),
            }
        }
    }
}

impl Chose {
    /// Whether the lines that settle the decision, then or now, say the same.
    fn same_lines(&self, now: &Self) -> bool {
        let mut lines = self.settles.iter().chain(&now.settles);
        lines.all(|line| self.contract.get(line) == now.contract.get(line))
    }
}

impl Line {
    fn chose_on(&self, decision: &str) -> bool {
        self.chose.is_some() && key(&self.said.on) == decision
    }
}

impl Plan {
    /// A decision and the contract as they are now.
    pub(super) fn stands(&self, decision: &str) -> Chose {
        let decision = self.find("decisions", decision);
        let decided = decision.and_then(|x| x["decided"].as_str());
        let contract = self.entries("contract");
        Chose {
            was: decided.unwrap_or_default().into(),
            settles: decision.map(settles).unwrap_or_default(),
            contract: contract.map(|(key, x)| (key.into(), says(x))).collect(),
        }
    }

    /// The choice on this decision that the agent didn't handle yet.
    fn open_choice(&self, decision: &str) -> Option<String> {
        let mut lines = self.lines.iter();
        let open = lines.find(|line| line.chose_on(decision) && line.open_of(SaidBy::Owner));
        open.map(|line| line.said.words.clone())
    }

    /// After each `write`.
    pub(super) fn follow_write(&mut self) {
        self.follow_all(Ways::written);
    }

    /// Before `send`.
    pub(super) fn follow_send(&mut self) {
        self.follow_all(Ways::follow);
    }

    /// Before a choice.
    pub(super) fn follow_choice(&mut self, decision: &str) {
        self.follow(decision, Ways::follow);
    }

    fn follow(&mut self, decision: &str, how: fn(&mut Ways, Chose, Option<&str>, bool)) {
        let now = self.stands(decision);
        let open = self.open_choice(decision);
        let mut lines = self.lines.iter();
        let chosen = lines.any(|line| line.chose_on(decision) && line.said.words == now.was);
        if let Some(ways) = self.ways.get_mut(decision) {
            how(ways, now, open.as_deref(), chosen);
        }
    }

    fn follow_all(&mut self, how: fn(&mut Ways, Chose, Option<&str>, bool)) {
        let all: Vec<String> = self.ways.keys().cloned().collect();
        all.iter().for_each(|decision| self.follow(decision, how));
    }

    /// The agent wrote the contract for this choice, and says so.
    pub(super) fn is_for(&mut self, decision: &str, way: &str) {
        let now = self.stands(decision);
        if let Some(ways) = self.ways.get_mut(decision) {
            ways.is_for(way, &now);
        }
    }

    /// Whether the agent has nothing to do for its own way: the contract is for it, or the agent said why not when the
    /// owner chose the same the last time.
    pub(super) fn has_written(&self, decision: &str, way: &str) -> bool {
        let Some(ways) = self.ways.get(decision) else {
            return true;
        };
        let mut choices = self.lines.iter().rev();
        let last = choices.find(|line| line.chose_on(decision));
        let refused = last.is_some_and(|line| {
            let own = line.chose.as_ref().is_some_and(|chose| chose.was == way);
            own && line.said.words == way && line.said.did == Some(SaidDid::Not)
        });
        refused || ways.says(way, &self.stands(decision))
    }

    /// From this choice on Blueprint has to know which way the contract is for.
    pub(super) fn begin(&mut self, decision: &str, now: &Chose) {
        let ways = self.ways.entry(decision.into());
        ways.or_insert_with(|| Ways::new(now.clone()));
    }

    /// The owner wrote this line of the contract themselves. That is no answer of the agent to a choice.
    pub(super) fn reworded(&mut self, line: &str, old: &str, new: &str) {
        for ways in self.ways.values_mut() {
            ways.reword(line, Some(&old.into()), Some(&new.into()));
        }
    }

    /// A plan from before Blueprint kept this. Its choices tell how the contract was at each of them, and nothing of what
    /// was written in between. So it knows less, and a line too many can come.
    pub(super) fn bring_up(&mut self) {
        if !self.ways.is_empty() {
            return;
        }
        let choices = self.lines.iter().filter_map(|line| {
            let chose = line.chose.as_ref()?;
            Some((key(&line.said.on).to_string(), &line.said, chose))
        });
        let choices: Vec<_> = choices.collect();
        let mut all = BTreeMap::new();
        for (at, (decision, said, chose)) in choices.iter().enumerate() {
            let ways = all.entry(decision.clone());
            let ways = ways.or_insert_with(|| Ways::new((*chose).clone()));
            let mut later = choices[at + 1..].iter();
            let next = later.find(|(of, ..)| of == decision);
            let next = next.map_or_else(|| self.stands(decision), |(.., chose)| (*chose).clone());
            if said.did == Some(SaidDid::Done) {
                ways.is_for(&said.words, &next);
            }
            ways.since = next;
        }
        self.ways = all;
    }
}
