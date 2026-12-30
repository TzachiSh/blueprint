//! What an agent reported on the steps of the approved plan, and what that lets it do next. Rules 8, 10 and 12.
//! In: a report. Out: a refusal, or the plan with it. Check: checks/tests/reports.rs
//!
//! What was tried and noticed at the end, and bugs, come with #10.

use super::{Line, Plan, answers::key};
use crate::{No, clock::By, mark::mark, no};
use blueprint_contract::{
    asks::{SaidBy, SaidDid, ScreenReportsValue as How, Stage, Started, Told, ToldState as State},
    code,
};
use serde_json::{Map, Value, json};
use std::collections::BTreeSet;

/// One report on a step.
pub struct Report<'a> {
    pub rev: Option<u64>,
    pub step: &'a str,
    pub state: State,
    pub text: &'a str,
    pub cause: Option<&'a str>,
    pub change: Option<&'a str>,
    /// The answers of the owner that the agent read.
    pub handled: Vec<u64>,
}

/// How the parts are set that have a say in it.
pub struct Rules {
    /// The build waits until the owner set up what only they can.
    pub setup: bool,
    /// A step that came back needs its cause.
    pub cause: bool,
}

impl Plan {
    pub fn report(&mut self, one: Report, rules: &Rules, window: &str, by: &By) -> Result<(), No> {
        self.is_built_from(one.rev)?;
        self.allows(&one, rules)?;
        let at = by.press();
        let place = place(one.step);
        self.started.remove(one.step);
        let how = match one.state {
            State::Started => {
                let (at, text) = (at.at, one.text.into());
                self.started.insert(one.step.into(), Started { at, text });
                None
            }
            State::Back => {
                self.reports.remove(&place);
                self.came_back.insert(one.step.into());
                None
            }
            State::Built => {
                self.came_back.remove(one.step);
                Some(How::Built)
            }
            State::Accepted => Some(How::Accepted),
            State::Stuck => {
                let words = format!("stuck: {}", one.text);
                self.line(SaidBy::Agent, &place, &words, by);
                Some(How::Stuck)
            }
        };
        if let Some(how) = how {
            self.reports.insert(place, how);
        }
        let rev = self.rev;
        let handled = self.lines.iter_mut();
        for line in handled.filter(|line| one.handled.contains(&line.said.n)) {
            line.said.closed = true;
            line.said.did = Some(SaidDid::Done);
            line.said.how = Some(one.text.into());
            line.said.handled_rev = Some(rev);
        }
        self.told.push(Told {
            at: at.at,
            by: format!("{}/{window}", at.by),
            rev: one.rev,
            step: Some(one.step.into()),
            state: Some(one.state),
            text: Some(one.text.into()),
            cause: one.cause.map(str::to_string),
            change: one.change.map(str::to_string),
            handled: one.handled,
            tried: Default::default(),
            noticed: Default::default(),
            found: Default::default(),
            bug: None,
        });
        Ok(())
    }

    /// A report is on the plan that is approved now. A late one is refused.
    fn is_built_from(&self, rev: Option<u64>) -> Result<(), No> {
        let approved = self.approved.as_ref().map(|approved| approved.rev);
        if self.state == Stage::Approved && approved == rev {
            return Ok(());
        }
        if self.stopped.is_some() {
            return no(code!("owner_stopped"), "rev", []);
        }
        let stage = [("stage", json!(self.stage()))];
        no(code!("not_approved_now"), "rev", stage)
    }

    fn allows(&self, one: &Report, rules: &Rules) -> Result<(), No> {
        let (step, state) = (one.step, one.state);
        let is = self.how(step);
        let begins = matches!(state, State::Started | State::Built);
        if self.find("steps", step).is_none() {
            return no(code!("step_unknown"), "step", []);
        }
        if begins {
            let before = self.before(step);
            if !before.is_empty() {
                let steps = [("steps", json!(before.join(", ")))];
                return no(code!("steps_before"), "step", steps);
            }
            let unready = self.unready(rules.setup);
            if !unready.is_empty() {
                let setup = [("setup", json!(unready.join(", ")))];
                return no(code!("not_set_up"), "step", setup);
            }
        }
        let came_back = rules.cause && self.came_back.contains(step);
        if state == State::Built && came_back && one.cause.is_none() {
            return no(code!("cause_missing"), "cause", []);
        }
        let is_built = match state {
            State::Accepted => is == Some(How::Built),
            State::Back => matches!(is, Some(How::Built | How::Accepted)),
            _ => true,
        };
        if !is_built {
            return no(code!("not_built"), "step", []);
        }
        if (begins || state == State::Accepted) && self.waits_for_the_owner(step) {
            return no(code!("not_answered"), "step", []);
        }
        if state == State::Started && !one.handled.is_empty() {
            return no(code!("started_handles_nothing"), "handled", []);
        }
        let mut open: BTreeSet<u64> = self.answers(step).collect();
        let mut named = BTreeSet::new();
        for n in &one.handled {
            let line = [("line", json!(n))];
            if !named.insert(n) {
                return no(code!("line_twice"), "handled", line);
            }
            if !open.remove(n) {
                return no(code!("line_not_open"), "handled", line);
            }
        }
        if matches!(state, State::Built | State::Accepted) && !open.is_empty() {
            return no(code!("answer_open"), "handled", [("lines", json!(open))]);
        }
        Ok(())
    }

    fn how(&self, step: &str) -> Option<How> {
        self.reports.get(&place(step)).copied()
    }

    /// What the owner said on this step, and no report handled yet.
    fn answers(&self, step: &str) -> impl Iterator<Item = u64> {
        let open = self.lines.iter().filter(|x| x.open_of(SaidBy::Owner));
        let its = open.filter(move |line| self.stuck_at(&line.said.on) == Some(step));
        its.map(|line| line.said.n)
    }

    /// The step, when this is the line of the agent on one that is stuck now. An answer there doesn't open the plan.
    pub(super) fn stuck_at(&self, on: &str) -> Option<&str> {
        let n: u64 = on.strip_prefix("line/")?.parse().ok()?;
        let approved = self.approved.as_ref()?.rev;
        let since = |line: &&Line| line.said.by == SaidBy::Agent && line.said.rev == approved;
        let line = self.lines.iter().find(|line| line.said.n == n);
        let step = line.filter(since)?.said.on.strip_prefix("steps/")?;
        let is_stuck = self.state == Stage::Approved && self.how(step) == Some(How::Stuck);
        is_stuck.then_some(step)
    }

    /// It is stuck, and the owner didn't answer yet.
    fn waits_for_the_owner(&self, step: &str) -> bool {
        let place = place(step);
        let mut open = self.lines.iter().filter(|x| x.open_of(SaidBy::Agent));
        open.any(|line| line.said.on == place)
    }

    /// What has to be accepted before this one.
    fn before(&self, step: &str) -> Vec<&str> {
        let on = self.find("steps", step).map(|step| &step["depends_on"]);
        let on = on.and_then(Value::as_array).into_iter().flatten();
        let on = on.filter_map(Value::as_str);
        on.filter(|on| self.how(on) != Some(How::Accepted))
            .collect()
    }

    /// The steps that stand like this, in the order of the plan.
    pub(super) fn steps(&self, how: How) -> Vec<String> {
        self.steps_that(|step| self.how(step) == Some(how))
    }

    /// The steps that can be built now, and those that could if the owner had answered.
    pub(super) fn can_begin(&self) -> (Vec<String>, Vec<String>) {
        let open = |step: &str| {
            matches!(self.how(step), None | Some(How::Stuck)) && self.before(step).is_empty()
        };
        let now = self.steps_that(|step| open(step) && !self.waits_for_the_owner(step));
        let waits = self.steps_that(|step| open(step) && self.waits_for_the_owner(step));
        (now, waits)
    }

    fn steps_that(&self, is: impl Fn(&str) -> bool) -> Vec<String> {
        let all = self.entries("steps").filter(|(step, _)| is(step));
        all.map(|(step, _)| step.to_string()).collect()
    }

    /// A new approval. What was said of a step holds on while the step and its lines are the same. One that the owner
    /// wrote on since is reviewed again.
    pub(super) fn keep_what_stays(&mut self) {
        self.started.clear();
        let Some(old) = &self.approved else {
            return;
        };
        let (was, now) = (&old.plan, &self.plan);
        let built = |how: &How| matches!(how, How::Built | How::Accepted);
        let mut reports = self.reports.clone();
        reports.retain(|at, how| built(how) && work(was, key(at)) == work(now, key(at)));
        // Asked for something else, it is another step, and nobody has to say why it came back.
        let same = |step: &String| asked(now, step).is_some_and(|x| asked(was, step) == Some(x));
        let came_back = self.came_back.iter().filter(|step| same(step));
        let came_back = came_back.cloned().collect();
        let since = |line: &&Line| line.said.by == SaidBy::Owner && line.said.rev >= old.rev;
        for line in self.lines.iter().filter(since) {
            let on = line.said.on.as_str();
            let of_line = on.strip_prefix("contract/");
            let line = of_line.and_then(|line| self.find("contract", line));
            let step = line.and_then(|line| line["step"].as_str()).map(place);
            if let Some(how) = reports.get_mut(step.as_deref().unwrap_or(on)) {
                *how = How::Built;
            }
        }
        self.reports = reports;
        self.came_back = came_back;
    }
}

fn place(step: &str) -> String {
    format!("steps/{step}")
}

type Fields = Map<String, Value>;

fn entry<'a>(plan: &'a Fields, step: &str) -> Option<&'a Value> {
    let mut steps = plan.get("steps")?.as_array()?.iter();
    steps.find(|one| one["key"] == step)
}

/// The lines of the contract that this step keeps.
fn kept_by<'a>(plan: &'a Fields, step: &str) -> Vec<&'a Value> {
    let all = plan.get("contract").and_then(Value::as_array);
    let all = all.into_iter().flatten();
    all.filter(|line| line["step"] == step).collect()
}

fn work<'a>(plan: &'a Fields, step: &str) -> (Option<&'a Value>, Vec<&'a Value>) {
    (entry(plan, step), kept_by(plan, step))
}

/// What has to be so once the step is built: its checks and its lines, in no order. Nothing when it isn't there.
fn asked(plan: &Fields, step: &str) -> Option<BTreeSet<String>> {
    let checks = entry(plan, step)?["checks"].as_array();
    let checks = checks.into_iter().flatten().map(mark);
    let lines = kept_by(plan, step).into_iter().map(|line| {
        let mut line = line.clone();
        if let Some(line) = line.as_object_mut() {
            line.shift_remove("already");
        }
        mark(&line)
    });
    Some(checks.chain(lines).collect())
}
