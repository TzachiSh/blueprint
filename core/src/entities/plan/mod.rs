//! What a plan is, what is open on it and for whom, where it stands, its marks, and bringing an old one up.
//! In: a plan. Out: an answer about it. One that can't be read is named, and hides no other.
//! Check: checks/tests/planning.rs
//!
//! What the agent writes is kept as it came, with the fields that nobody knows. What it says is read by its type.

mod change;
mod form;

pub use form::Form;

use crate::{No, mark::mark, no};
use blueprint_contract::{
    asks::{Capability, Gone, Item, ItemApprove, ItemElsewhere, ItemWrite, Listed, Screen, Stage},
    plan::{self, PlanThingsItemState as State},
};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use std::collections::{HashMap, HashSet};

/// One record: the agent's part, and what Blueprint knows about it.
/// With a field that this version doesn't know it can't be read, so that nothing in it gets lost.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Plan {
    plan: Map<String, Value>,
    pub rev: u64,
    state: Stage,
    /// The window that has it.
    has: String,
    /// What the agent took out since the last approval.
    gone: Vec<Gone>,
}

impl Plan {
    pub fn new(id: &str, window: &str) -> Self {
        let plan = [("v", blueprint_contract::VERSION), ("id", id)];
        Self {
            plan: plan
                .map(|(k, v)| (k.to_string(), json!(v)))
                .into_iter()
                .collect(),
            rev: 0,
            state: Stage::Writing,
            has: window.into(),
            gone: Vec::new(),
        }
    }

    /// Nothing when it isn't a plan that this version knows. There is no older version to bring up yet.
    pub fn read(record: &Value, form: &Form) -> Option<Self> {
        let plan: Self = serde_json::from_value(record.clone()).ok()?;
        (form.fits(&record["plan"]) && plan.typed().is_ok()).then_some(plan)
    }

    /// What the agent wrote, by its type.
    fn typed(&self) -> Result<plan::Plan, No> {
        serde_json::from_value(json!(self.plan)).or_else(|_| {
            let says = "it doesn't fit the form";
            no("plan", says, "the form in `guide`")
        })
    }

    pub fn id(&self) -> &str {
        self.text("id").unwrap_or_default()
    }

    fn text(&self, field: &str) -> Option<&str> {
        self.plan.get(field)?.as_str()
    }

    /// The entries of a field that is written one by one, each with its key.
    fn entries(&self, field: &str) -> impl Iterator<Item = (&str, &Value)> {
        let all = self.plan.get(field).and_then(Value::as_array);
        let all = all.into_iter().flatten();
        all.map(|one| (one["key"].as_str().unwrap_or_default(), one))
    }

    pub fn stage(&self) -> Stage {
        self.state
    }

    /// Only the window that has a plan writes and sends it.
    pub fn only_for(&self, window: &str) -> Result<(), No> {
        if self.has == window {
            return Ok(());
        }
        no(
            "plan",
            format!("another window has it: {}", self.has),
            "take, if the user wants that, or another id for another plan",
        )
    }

    pub fn take(&mut self, window: &str) {
        self.has = window.into();
    }

    /// To the owner. Gives the lines that are new in the contract: all of them, until #11 knows what is in it.
    pub fn send(&mut self, form: &Form) -> Result<Vec<String>, No> {
        let missing = self.missing(form)?;
        if !missing.is_empty() {
            let says = format!("missing: {}", missing.join(", "));
            return no("plan", says, "the form in `guide`");
        }
        self.state = Stage::WithTheOwner;
        let lines = self.entries("contract");
        let lines = lines.filter(|(_, line)| line["ends"] != true);
        Ok(lines.map(|(key, _)| key.to_string()).collect())
    }

    /// What the owner can't decide without, and what doesn't hang together.
    fn missing(&self, form: &Form) -> Result<Vec<String>, No> {
        let empty = |field: &&String| match self.plan.get(*field) {
            Some(Value::String(text)) => text.is_empty(),
            Some(Value::Array(all)) => all.is_empty(),
            other => other.is_none(),
        };
        let mut out: Vec<String> = form.to_send.iter().filter(empty).cloned().collect();
        let plan = self.typed()?;
        let steps: HashSet<&str> = plan.steps.iter().map(|x| x.key.as_str()).collect();
        let lines: HashSet<&str> = plan.contract.iter().map(|x| x.key.as_str()).collect();
        let kept: HashSet<&str> = plan.contract.iter().map(|x| x.step.as_str()).collect();
        let things: HashMap<&str, State> = plan
            .things
            .iter()
            .map(|x| (x.key.as_str(), x.state))
            .collect();
        for step in &plan.steps {
            for on in step
                .depends_on
                .iter()
                .filter(|on| !steps.contains(on.as_str()))
            {
                out.push(format!("{} depends on {on}, which isn't there", *step.key));
            }
        }
        for step in &plan.steps {
            if !kept.contains(step.key.as_str()) && step.checks.is_empty() {
                let key = step.key.as_str();
                out.push(format!(
                    "step {key} keeps no line of the contract, and has no `checks`"
                ));
            }
        }
        for line in &plan.contract {
            let (key, step) = (line.key.as_str(), line.step.as_str());
            let thing = key.split('/').next().unwrap_or_default();
            let ends = line.ends == Some(true);
            if !steps.contains(step) {
                out.push(format!("{key} is kept by {step}, which isn't there"));
            }
            if line.check.is_none() && line.no_check.is_none() && !ends {
                out.push(format!(
                    "{key} has no `check`, and no `no_check` that says why"
                ));
            }
            if thing != WHOLE && !things.contains_key(thing) {
                out.push(format!("{key} is about {thing}, which isn't in `things`"));
            }
            if things.get(thing) == Some(&State::Goes) && !ends {
                out.push(format!("{key} is about a thing that this plan takes out"));
            }
            if line.already == Some(true) && ends {
                out.push(format!("{key} can't be `already` and `ends`"));
            }
        }
        if things.contains_key(WHOLE) {
            out.push(format!(
                "things/{WHOLE}: that key stands for the whole project"
            ));
        }
        for decision in &plan.decisions {
            let settles = decision.settles.iter();
            for line in settles.filter(|line| !lines.contains(line.as_str())) {
                let key = decision.key.as_str();
                out.push(format!(
                    "decisions/{key} settles {line}, which isn't in the contract"
                ));
            }
        }
        Ok(out)
    }

    /// What this connection can do now, in this window. Nothing when it is the other side's turn.
    pub fn open_for(&self, can: &[Capability], window: &str) -> Vec<Item> {
        if can.contains(&Capability::Write) {
            if self.has != window {
                let with_another_window = self.has.clone();
                return vec![
                    ItemElsewhere {
                        with_another_window,
                    }
                    .into(),
                ];
            }
            if self.state == Stage::Writing {
                let write_and_send = self.rev;
                let because = Vec::new();
                return vec![
                    ItemWrite {
                        because,
                        write_and_send,
                    }
                    .into(),
                ];
            }
            return Vec::new();
        }
        if self.state == Stage::WithTheOwner && can.contains(&Capability::Approve) {
            let decisions = self.entries("decisions");
            return vec![
                ItemApprove {
                    approve: self.rev,
                    handled: Vec::new(),
                    not_looked_at: decisions.map(|(key, _)| key.to_string()).collect(),
                }
                .into(),
            ];
        }
        Vec::new()
    }

    pub fn listed(&self) -> Listed {
        Listed {
            plan: self.id().into(),
            title: self.text("title").map(str::to_string),
            stage: self.stage(),
            has: self.has.clone(),
            steps: self.entries("steps").count() as u64,
            accepted: 0,
            bugs: 0,
        }
    }

    /// All there is on it. What nobody can say yet is empty: the owner's side comes with #6, the reports with #10,
    /// and what is agreed already with #11.
    pub fn screen(&self) -> Screen {
        let places = ["decisions", "contract", "setup"].into_iter();
        let marks = places.flat_map(|field| {
            let entries = self.entries(field);
            entries.map(move |(key, one)| (format!("{field}/{key}"), mark(one)))
        });
        let lines = self.entries("contract");
        Screen {
            plan: self.plan.clone(),
            rev: self.rev,
            has: self.has.clone(),
            stage: self.stage(),
            view: mark(&json!([self.rev, self.state, self.plan, self.gone])),
            marks: marks.collect(),
            gone: self.gone.clone(),
            today: lines.map(|(key, _)| (key.to_string(), None)).collect(),
            holds: Default::default(),
            lines: Vec::new(),
            seen: Default::default(),
            ready: Default::default(),
            wrote: Default::default(),
            stopped: None,
            dropped: None,
            approved: None,
            changed: Vec::new(),
            outdated: Vec::new(),
            reports: Default::default(),
            told: Vec::new(),
            bugs: Vec::new(),
        }
    }
}

/// In the place of a thing, it stands for the whole project.
const WHOLE: &str = "project";
