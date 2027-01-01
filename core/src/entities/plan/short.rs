//! A plan in one line, as the list shows it. It is made here only, and saved in the same statement as the plan.
//! So the list reads no whole plan.

use super::Plan;
use crate::ports::Line;
use blueprint_contract::asks::{Agent, Capability, Listed, SaidBy, Stage, Waits, WaitsFor};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

/// All that decides what a line says. scripts/rules.sh looks that no file of this folder is missing.
const MADE_FROM: &[&str] = &[
    include_str!("answers.rs"),
    include_str!("change.rs"),
    include_str!("form.rs"),
    include_str!("handled.rs"),
    include_str!("mod.rs"),
    include_str!("reasons.rs"),
    include_str!("short.rs"),
    include_str!("../../mark.rs"),
    blueprint_contract::PLAN,
    blueprint_contract::ASKS,
];

/// So much of the first words that wait, and then "…".
const START: usize = 200;

/// The facts, and not what follows from them for one connection: what it may do, and which parts are on, can change
/// without a save.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Short {
    title: Option<String>,
    stage: Stage,
    has: String,
    steps: u64,
    accepted: u64,
    bugs: u64,
    /// How many lines of the agent the owner didn't answer, and the start of the first one.
    asks: u64,
    words: Option<String>,
    /// Whether words of the owner wait for the agent.
    is_agents_turn: bool,
    handled: u64,
    unready: u64,
}

/// Another one when a line is made otherwise. Then those that are there are made anew.
pub fn made_by() -> String {
    let mut hash = Sha256::new();
    for part in MADE_FROM {
        hash.update(part.len().to_le_bytes());
        hash.update(part);
    }
    let hash = hash.finalize();
    hash.iter().take(8).map(|b| format!("{b:02x}")).collect()
}

/// Of one that can't be read: it is in the list, and says no more than that.
pub fn line(plan: Option<&Plan>, made_by: &str) -> Line {
    let short = plan.map(Plan::short);
    Line {
        is_open: short.as_ref().is_none_or(Short::is_open),
        short: json!(short),
        made_by: made_by.into(),
    }
}

impl Plan {
    pub(super) fn short(&self) -> Short {
        let asks = |by| self.lines.iter().filter(move |line| line.open_of(by));
        let words = asks(SaidBy::Agent).map(|line| &line.said.words).next();
        Short {
            title: self.text("title").map(str::to_string),
            stage: self.stage(),
            has: self.has.clone(),
            steps: self.entries("steps").count() as u64,
            accepted: 0,
            bugs: 0,
            asks: asks(SaidBy::Agent).count() as u64,
            words: words.map(|words| match words.char_indices().nth(START) {
                Some((end, _)) => format!("{}…", &words[..end]),
                None => words.clone(),
            }),
            is_agents_turn: asks(SaidBy::Owner).next().is_some(),
            handled: self.handled().len() as u64,
            unready: self.unready(true).len() as u64,
        }
    }
}

impl Short {
    /// Nothing when the plan can't be read.
    pub fn read(short: &Value) -> Option<Self> {
        serde_json::from_value(short.clone()).ok()?
    }

    /// Whether it stands in the list without `done`: also when it is done, and something still waits on it.
    fn is_open(&self) -> bool {
        match self.stage {
            Stage::Dropped => false,
            Stage::Done => self.asks > 0 || self.is_agents_turn,
            _ => true,
        }
    }

    pub fn has(&self) -> &str {
        &self.has
    }

    /// What waits here for whoever decides, the first one first. `todo` gives the items of all of it, and the list only
    /// the first. `waits`: whether the build waits for what only the owner can set up.
    pub fn waits_for(&self, can: &[Capability], waits: bool) -> Vec<Waits> {
        if can.contains(&Capability::Write) || self.stage == Stage::Dropped {
            return Vec::new();
        }
        let one = |r#for, count| Waits {
            for_: r#for,
            count,
            words: None,
            handled: None,
        };
        if self.stage == Stage::WithTheOwner && self.asks == 0 {
            let may = can.contains(&Capability::Approve) && !self.is_agents_turn;
            let approve = may.then(|| Waits {
                handled: Some(self.handled).filter(|n| *n > 0),
                ..one(WaitsFor::Approve, 1)
            });
            return approve.into_iter().collect();
        }
        if !can.contains(&Capability::Answer) {
            return Vec::new();
        }
        let answer = (self.asks > 0).then(|| Waits {
            words: self.words.clone(),
            ..one(WaitsFor::Answer, self.asks)
        });
        let sets_up = self.stage == Stage::Approved && waits && self.unready > 0;
        let setup = sets_up.then(|| one(WaitsFor::Setup, self.unready));
        answer.into_iter().chain(setup).collect()
    }

    pub fn listed(
        self,
        project: String,
        plan: String,
        agent: Agent,
        waits: Option<Waits>,
    ) -> Listed {
        Listed {
            project: Some(project),
            plan,
            title: self.title,
            stage: self.stage,
            has: self.has,
            agent,
            steps: self.steps,
            accepted: self.accepted,
            bugs: self.bugs,
            waits,
        }
    }
}
