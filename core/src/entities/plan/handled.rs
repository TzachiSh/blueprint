//! The agent says for each line of the owner what it did. Nothing that the owner said goes by without a word.

use super::{
    Chose, Plan,
    answers::{key, says, settles},
};
use crate::{No, clock::By, no};
use blueprint_contract::asks::{SaidBy, SaidDid};
use std::collections::BTreeSet;

/// What the agent did about a line.
pub struct Handled<'a> {
    pub n: u64,
    pub done: bool,
    pub how: &'a str,
}

impl Plan {
    /// Each open line of the owner has to be named, and `done` has to be true. Gives all that is wrong.
    pub(super) fn handle(&mut self, handled: &[Handled], by: &By) -> Vec<No> {
        // All that is wrong at once, so that it takes one more round and not one for each.
        let mut named = BTreeSet::new();
        let all = handled.iter().map(|one| {
            let is_twice = !named.insert(one.n);
            self.handle_one(one, is_twice, by).err()
        });
        let mut wrong: Vec<No> = all.collect::<Vec<_>>().into_iter().flatten().collect();
        let left = self.lines.iter().filter(|x| x.open_of(SaidBy::Owner));
        let left = left.map(|line| line.said.n);
        let left = left.filter(|n| handled.iter().all(|one| one.n != *n));
        let left: Vec<String> = left.map(|n| n.to_string()).collect();
        if !left.is_empty() {
            let says = format!("not handled yet: {}", left.join(", "));
            wrong.extend(no::<()>("handled", says, "say how, for each").err());
        }
        wrong.extend(self.already_theirs());
        wrong
    }

    fn handle_one(&mut self, one: &Handled, is_twice: bool, by: &By) -> Result<(), No> {
        let n = one.n;
        if is_twice {
            return no(
                "handled",
                format!("line {n} stands there twice"),
                "each line once",
            );
        }
        let mut lines = self.lines.iter();
        let at = lines.position(|line| line.said.n == n && line.open_of(SaidBy::Owner));
        let Some(at) = at else {
            return no("handled", format!("line {n} isn't open"), "todo");
        };
        let line = self.lines[at].clone();
        let on = line.said.on.as_str();
        if let Some(chose) = line.chose.as_ref().filter(|_| one.done)
            && let Some(says) = self.not_that_way(key(on), &line.said.words, chose)
        {
            let instead = format!(
                "make `decided` \"{}\", word for word, and write its lines for it. What you add goes into `why`. Or say why not",
                line.said.words
            );
            return no("handled", format!("line {n}: {says}"), &instead);
        }
        if line.said.rewritten.is_some() {
            let now = self.instead_of_theirs(key(on));
            match (&now, one.done) {
                (Some(_), true) => {
                    return no(
                        "handled",
                        format!("line {n}: the owner's sentence was changed or taken out"),
                        "leave their sentence as it is, or `not` and why",
                    );
                }
                (None, false) => {
                    return no(
                        "handled",
                        format!("line {n}: the owner's sentence still stands"),
                        "write what can stand, and then `not` and why. Or `done`",
                    );
                }
                _ => {}
            }
            if let Some(wrote) = self.wrote.get_mut(key(on)) {
                wrote.told = now;
            }
        }
        let said = &mut self.lines[at].said;
        said.closed = true;
        said.did = Some(if one.done {
            SaidDid::Done
        } else {
            SaidDid::Not
        });
        said.how = Some(one.how.into());
        said.handled_rev = Some(self.rev);
        if !one.done {
            self.wants.retain(|_, wish| wish.n != n);
            let words = format!("Not done, your line {n}: {}", one.how);
            let said = &mut self.line(SaidBy::Agent, on, &words, by).said;
            said.rewritten = line.said.rewritten;
            said.answers = Some(n);
        }
        Ok(())
    }

    /// Why the plan isn't for the way that they took. Nothing when it is: `decided` is that way, and the contract changed
    /// for it. When it was `decided` already as they took it, the contract may be for it, and nothing has to change.
    fn not_that_way(&self, decision: &str, way: &str, chose: &Chose) -> Option<String> {
        if chose.was != way
            && let Some(same) = self.says_the_same(decision, chose)
        {
            return Some(format!(
                "the owner took another way, and {same} says the same as before"
            ));
        }
        let decided = self.find("decisions", decision).map(|x| &x["decided"]);
        let is_that = decided.is_some_and(|decided| decided == way);
        (!is_that).then(|| "`decided` isn't the way that the owner took".into())
    }

    /// After another way was taken, one of the lines that settle it has to say something else, whether `settles`
    /// names it now or named it then. A sentence that the owner wrote stays, so it is no such change: then the
    /// decision itself may change. Gives what says the same as before.
    fn says_the_same(&self, decision: &str, chose: &Chose) -> Option<String> {
        let decision = self.find("decisions", decision);
        let mut lines: BTreeSet<String> = chose.settles.iter().cloned().collect();
        lines.extend(decision.map(settles).unwrap_or_default());
        let (owners, agents): (Vec<_>, Vec<_>) =
            lines.into_iter().partition(|line| self.says_theirs(line));
        let changed = |line: &String| {
            let now = self.find("contract", line).map(says);
            now.as_ref() != chose.contract.get(line)
        };
        if agents.iter().any(changed) {
            return None;
        }
        if owners.is_empty() {
            return Some(agents.join(", "));
        }
        let decided = decision.and_then(|x| x["decided"].as_str());
        let same = decided == Some(chose.was.as_str());
        same.then(|| "the decision".into())
    }

    /// The sentence that the owner wrote stands there, whoever put it there last.
    fn says_theirs(&self, line: &str) -> bool {
        let now = self.find("contract", line).filter(|x| x["ends"] != true);
        let wrote = self.wrote.get(line);
        now.zip(wrote)
            .is_some_and(|(now, wrote)| now["says"] == wrote.sentence.says)
    }

    fn already_theirs(&self) -> Vec<No> {
        let already = |line: &&String| {
            let now = self.find("contract", line);
            self.says_theirs(line) && now.is_some_and(|x| x["already"] == true)
        };
        let refuse = |line: &String| {
            let says = "the owner wrote it, so it isn't so `already`";
            no::<()>(&format!("contract/{line}"), says, "without `already`").err()
        };
        self.wrote
            .keys()
            .filter(already)
            .filter_map(refuse)
            .collect()
    }
}
