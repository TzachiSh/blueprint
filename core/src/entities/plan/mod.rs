//! What a plan is, what is open on it and for whom, where it stands, its marks, and bringing an old one up.
//! In: a plan. Out: an answer about it. One that can't be read is named, and hides no other.
//! Check: checks/tests/planning.rs
//!
//! What the agent writes is kept as it came, with the fields that nobody knows. What it says is read by its type.

mod answers;
mod change;
mod form;
mod handled;
mod reasons;
mod short;

pub use form::Form;
pub use handled::Handled;
pub use short::{Short, line, made_by};

use crate::{No, clock::By, fault::together, mark::mark, no};
use blueprint_contract::{
    asks::{
        Agent, Approved, Capability, Gone, Item, ItemApprove, ItemBuild, ItemElsewhere, ItemLine,
        ItemSetUp, ItemWrite, Listed, Look, Press, Said, SaidBy, Screen, Sentence, Stage,
    },
    code,
    plan::{self, PlanThingsItemState as State},
};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

/// One record: the agent's part, and what Blueprint knows about it.
/// With a field that this version doesn't know it can't be read, so that nothing in it gets lost.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Plan {
    plan: Map<String, Value>,
    pub rev: u64,
    /// When it was last changed. The gateway sets it at each save.
    #[serde(default)]
    pub at: u64,
    state: Stage,
    /// The window that has it.
    has: String,
    /// Each time that the agent took something out since the last approval. What is out now, `taken_out` says.
    gone: Vec<Gone>,
    /// The words of both sides, by their number.
    #[serde(default)]
    lines: Vec<Line>,
    /// Which decisions the owner looked at, by key.
    #[serde(default)]
    seen: BTreeMap<String, Look>,
    /// What the owner said is set up, by key.
    #[serde(default)]
    ready: BTreeMap<String, Look>,
    /// The lines of the contract that the owner wrote themselves, by key.
    #[serde(default)]
    wrote: BTreeMap<String, Wrote>,
    /// What they want back, by its place. It is over once they say something else there, or the agent said `not`.
    /// An older Blueprint doesn't know it, and opens the plan as long as there is nothing in it.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    wants: BTreeMap<String, Wish>,
    /// By its decision, where the lines don't say it: they took the agent's own way, or something was there before it. An
    /// older Blueprint can't open a plan that has it.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    took: BTreeMap<String, Took>,
    #[serde(default)]
    stopped: Option<Press>,
    #[serde(default)]
    dropped: Option<Press>,
    #[serde(default)]
    approved: Option<Approved>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Line {
    said: Said,
    /// There when the owner took a way with it.
    chose: Option<Chose>,
}

impl Line {
    fn open_of(&self, by: SaidBy) -> bool {
        self.said.by == by && !self.said.closed
    }

    fn is_open_choice(&self) -> bool {
        self.chose.is_some() && !self.said.closed
    }
}

/// How it was when the owner took a way. By that Blueprint knows whether the agent wrote it.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Chose {
    /// What the agent had decided.
    was: String,
    settles: Vec<String>,
    /// What each line of the contract said, as a mark.
    contract: BTreeMap<String, String>,
}

/// The way that they took last at a decision, and what was there before it. That counts for nothing since.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Took {
    way: String,
    rev: u64,
    /// The last line about a change that they had by then.
    heard: u64,
    reasons: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Wrote {
    sentence: Sentence,
    /// What stood in its place when the agent said `not`, and why.
    told: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Wish {
    /// Their line that says so.
    n: u64,
    /// The text that they want back, as it was when they said so.
    says: String,
    /// The plan ended it. So it is back also when the plan leaves it out: then it holds as before.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    stays: bool,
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
            at: 0,
            state: Stage::Writing,
            has: window.into(),
            gone: Vec::new(),
            lines: Vec::new(),
            seen: BTreeMap::new(),
            ready: BTreeMap::new(),
            wrote: BTreeMap::new(),
            wants: BTreeMap::new(),
            took: BTreeMap::new(),
            stopped: None,
            dropped: None,
            approved: None,
        }
    }

    /// Nothing when it isn't a plan that this version knows. There is no older version to bring up yet.
    pub fn read(record: &Value, form: &Form) -> Option<Self> {
        let plan: Self = serde_json::from_value(record.clone()).ok()?;
        let approved = &record["approved"];
        let fits = approved.is_null() || form.fits(&approved["plan"]);
        (fits && form.fits(&record["plan"]) && plan.typed().is_ok()).then_some(plan)
    }

    /// What the agent wrote, by its type.
    fn typed(&self) -> Result<plan::Plan, No> {
        serde_json::from_value(json!(self.plan)).or_else(|_| no(code!("misfit"), "plan", []))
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

    fn find(&self, field: &str, key: &str) -> Option<&Value> {
        let mut entries = self.entries(field);
        entries.find(|(k, _)| *k == key).map(|(_, one)| one)
    }

    fn find_mut(&mut self, field: &str, key: &str) -> Option<&mut Value> {
        let mut all = self.plan.get_mut(field)?.as_array_mut()?.iter_mut();
        all.find(|one| one["key"] == key)
    }

    /// Dropping is final.
    pub fn living(&self) -> Result<(), No> {
        match self.state {
            Stage::Dropped => no(code!("plan_dropped"), "plan", []),
            _ => Ok(()),
        }
    }

    pub fn stage(&self) -> Stage {
        self.state
    }

    /// Only the window that has a plan writes and sends it.
    pub fn only_for(&self, window: &str) -> Result<(), No> {
        if self.has == window {
            return Ok(());
        }
        let window = [("window", json!(self.has))];
        no(code!("other_window"), "plan", window)
    }

    pub fn take(&mut self, window: &str) {
        self.has = window.into();
    }

    /// To the owner. A `done` to a way that they took makes a new version, so that a `write` begun before it is refused:
    /// it is for how the plan was meant before. Gives the lines that are new in the contract: all of them, until #11 knows what is in it.
    pub fn send(&mut self, handled: &[Handled], form: &Form, by: &By) -> Result<Vec<String>, No> {
        let mut wrong = self.unfit(form)?;
        let is_way = |n| {
            self.lines
                .iter()
                .any(|x| x.said.n == n && x.chose.is_some())
        };
        if handled.iter().any(|one| one.done && is_way(one.n)) {
            self.rev += 1;
        }
        wrong.extend(self.handle(handled, by));
        if self.state == Stage::Approved {
            wrong.push(No::new(code!("no_change_to_send"), "plan", []));
        }
        together(wrong)?;
        self.tell_what_differs(by);
        self.state = Stage::WithTheOwner;
        self.stopped = None;
        let lines = self.entries("contract");
        let lines = lines.filter(|(_, line)| line["ends"] != true);
        Ok(lines.map(|(key, _)| key.to_string()).collect())
    }

    /// What the owner can't decide without, and what doesn't hang together.
    fn unfit(&self, form: &Form) -> Result<Vec<No>, No> {
        let gap = |part: &String| {
            let code = match self.plan.get(part) {
                Some(Value::String(text)) if text.is_empty() => code!("part_empty"),
                Some(Value::Array(all)) if all.is_empty() => code!("part_empty"),
                None => code!("part_missing"),
                _ => return None,
            };
            Some(No::new(code, "plan", [("part", json!(part))]))
        };
        let mut out: Vec<No> = form.to_send.iter().filter_map(gap).collect();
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
                let details = [("step", json!(step.key)), ("on", json!(on))];
                out.push(No::new(code!("depends_on_nothing"), "plan", details));
            }
        }
        for step in &plan.steps {
            if !kept.contains(step.key.as_str()) && step.checks.is_empty() {
                let step = [("step", json!(step.key))];
                out.push(No::new(code!("step_keeps_nothing"), "plan", step));
            }
        }
        for line in &plan.contract {
            let (key, step) = (line.key.as_str(), line.step.as_str());
            let thing = key.split('/').next().unwrap_or_default();
            let ends = line.ends == Some(true);
            let of_line = |code| No::new(code, "plan", [("requirement", json!(key))]);
            if !steps.contains(step) {
                let details = [("requirement", key.into()), ("step", step.into())];
                out.push(No::new(code!("kept_by_nothing"), "plan", details));
            }
            if line.check.is_none() && line.no_check.is_none() && !ends {
                out.push(of_line(code!("line_without_check")));
            }
            if thing != WHOLE && !things.contains_key(thing) {
                let details = [("requirement", key.into()), ("thing", thing.into())];
                out.push(No::new(code!("about_nothing"), "plan", details));
            }
            if things.get(thing) == Some(&State::Goes) && !ends {
                out.push(of_line(code!("about_what_goes")));
            }
            if line.already == Some(true) && ends {
                out.push(of_line(code!("already_and_ends")));
            }
        }
        if things.contains_key(WHOLE) {
            out.push(No::new(code!("key_of_the_whole"), "plan", []));
        }
        for decision in &plan.decisions {
            let settles = decision.settles.iter();
            for line in settles.filter(|line| !lines.contains(line.as_str())) {
                let details = [
                    ("decision", json!(decision.key)),
                    ("requirement", json!(line)),
                ];
                out.push(No::new(code!("settles_nothing"), "plan", details));
            }
        }
        Ok(out)
    }

    /// What this connection can do now, in this window. Nothing when it is the other side's turn.
    /// `waits`: as in `unready`.
    pub fn open_for(&self, can: &[Capability], window: &str, waits: bool) -> Vec<Item> {
        if self.state == Stage::Dropped {
            return Vec::new();
        }
        let unready = self.unready(waits);
        if can.contains(&Capability::Write) {
            return self.for_agent(window, unready);
        }
        let mut open = self.open_lines(SaidBy::Agent);
        if self.state == Stage::WithTheOwner && open.is_empty() {
            let waits = self.lines.iter().any(|x| x.open_of(SaidBy::Owner));
            if waits || !can.contains(&Capability::Approve) {
                return Vec::new();
            }
            let approve = ItemApprove {
                approve: self.rev,
                handled: self.handled(),
                not_looked_at: self.not_looked_at(),
            };
            return vec![approve.into()];
        }
        if !can.contains(&Capability::Answer) {
            return Vec::new();
        }
        if self.state == Stage::Approved && !unready.is_empty() {
            open.push(ItemSetUp { set_up: unready }.into());
        }
        open
    }

    /// The same without what waits for somebody else, or is there only to know.
    pub fn work_for(&self, can: &[Capability], window: &str, waits: bool) -> Vec<Item> {
        let mut open = self.open_for(can, window, waits);
        open.retain(|item| match item {
            Item::Build(now) => !now.build.is_empty() || !now.have_another_agent_review.is_empty(),
            Item::Elsewhere(_) => false,
            _ => true,
        });
        open
    }

    /// Nothing more comes of it.
    pub fn is_over(&self) -> bool {
        matches!(self.stage(), Stage::Done | Stage::Dropped)
    }

    fn for_agent(&self, window: &str, unready: Vec<String>) -> Vec<Item> {
        if self.has != window {
            let with_another_window = self.has.clone();
            let taken = ItemElsewhere {
                with_another_window,
            };
            return vec![taken.into()];
        }
        let mut open = self.open_lines(SaidBy::Owner);
        match self.state {
            Stage::Writing => {
                let write = ItemWrite {
                    because: Vec::new(),
                    write_and_send: self.rev,
                };
                open.push(write.into());
            }
            Stage::Approved => {
                let build = ItemBuild {
                    rev: self.rev,
                    build: self.next(&unready),
                    have_another_agent_review: Vec::new(),
                    waits_for_the_setup: unready,
                    waits_for_the_owner: Vec::new(),
                    accepted: Vec::new(),
                };
                open.push(build.into());
            }
            _ => {}
        }
        open
    }

    /// The steps that can be built now. No step is accepted before `report` comes with #10, so only those that need no
    /// other one begin.
    fn next(&self, unready: &[String]) -> Vec<String> {
        if self.state != Stage::Approved || !unready.is_empty() {
            return Vec::new();
        }
        let needs = |step: &Value| {
            step["depends_on"]
                .as_array()
                .is_some_and(|on| !on.is_empty())
        };
        let begin = self.entries("steps").filter(|(_, step)| !needs(step));
        begin.map(|(key, _)| key.to_string()).collect()
    }

    fn open_lines(&self, by: SaidBy) -> Vec<Item> {
        let open = self.lines.iter().filter(|line| line.open_of(by));
        let item = |line: &Line| {
            let about = self.place(&line.said.on);
            let about = about.filter(|on| by == SaidBy::Owner && *on != line.said.on);
            // Only of the owner's: to the owner the words say it.
            let owners = |is: bool| (is && by == SaidBy::Owner).then_some(true);
            ItemLine {
                line: line.said.n,
                on: line.said.on.clone(),
                words: line.said.words.clone(),
                about: about.map(str::to_string),
                chosen: owners(line.chose.is_some()),
                rewritten: owners(line.said.rewritten.is_some()),
                back: owners(line.said.back.is_some()),
            }
            .into()
        };
        open.map(item).collect()
    }

    /// What words are about. An answer is about the same place as the line that it answers, however many answers there are
    /// between. Nothing when there is no such line.
    fn place<'a>(&'a self, mut on: &'a str) -> Option<&'a str> {
        let mut before = self.lines.len() as u64 + 1;
        while let Some(n) = on.strip_prefix("line/") {
            // It answers an earlier one, so this comes to an end.
            let n: u64 = n.parse().ok().filter(|n| (1..before).contains(n))?;
            on = &self.lines[n as usize - 1].said.on;
            before = n;
        }
        Some(on)
    }

    /// The lines of the owner that the agent handled since the last approval.
    fn handled(&self) -> Vec<u64> {
        let since = self.approved.as_ref().map_or(0, |approved| approved.rev);
        let new = |line: &&Line| line.said.handled_rev.is_some_and(|rev| rev >= since);
        let new = self.lines.iter().filter(new);
        new.map(|line| line.said.n).collect()
    }

    /// The decisions that the owner didn't look at as they are now. It stops nothing.
    fn not_looked_at(&self) -> Vec<String> {
        self.unseen("decisions", &self.seen)
    }

    /// What only the owner can set up, and they didn't say of it as it is now that it is there.
    /// `waits`: the build waits for that. Else it is nothing.
    fn unready(&self, waits: bool) -> Vec<String> {
        match waits {
            true => self.unseen("setup", &self.ready),
            false => Vec::new(),
        }
    }

    fn unseen(&self, field: &str, seen: &BTreeMap<String, Look>) -> Vec<String> {
        let new = |(key, one): &(&str, &Value)| seen.get(*key).is_none_or(|x| x.saw != mark(one));
        let new = self.entries(field).filter(new);
        new.map(|(key, _)| key.to_string()).collect()
    }

    /// One for each place that the owner presses on.
    fn marks(&self) -> BTreeMap<String, String> {
        let places = ["decisions", "contract", "setup"].into_iter();
        let marks = places.flat_map(|field| {
            let entries = self.entries(field);
            entries.map(move |(key, one)| (format!("{field}/{key}"), mark(one)))
        });
        marks.collect()
    }

    /// The mark of the whole screen. With #11 also of what is agreed already.
    fn view(&self) -> String {
        let lines: Vec<&Said> = self.lines.iter().map(|line| &line.said).collect();
        let gone = self.taken_out();
        mark(&json!([self.rev, self.state, self.plan, lines, gone]))
    }

    /// The places that aren't as in the last approved one.
    fn changed(&self, form: &Form) -> Vec<String> {
        let Some(approved) = &self.approved else {
            return Vec::new();
        };
        let (old, new) = (places(&approved.plan, form), places(&self.plan, form));
        let all: BTreeSet<&String> = old.keys().chain(new.keys()).collect();
        let changed = all.into_iter().filter(|at| old.get(*at) != new.get(*at));
        changed.cloned().collect()
    }

    /// The window that has it.
    pub fn has(&self) -> &str {
        &self.has
    }

    pub fn listed(&self, agent: Agent) -> Listed {
        Listed {
            project: None,
            plan: self.id().into(),
            title: self.text("title").map(str::to_string),
            stage: self.stage(),
            has: self.has.clone(),
            agent,
            steps: self.entries("steps").count() as u64,
            accepted: 0,
            bugs: 0,
            waits: None,
        }
    }

    /// All there is on it. What nobody can say yet is empty: the reports come with #10, and what is agreed already
    /// with #11. `waits`: as in `unready`.
    pub fn screen(&self, form: &Form, waits: bool) -> Screen {
        let lines = self.entries("contract");
        let said = |line: &Line| Said {
            chosen: line.chose.is_some().then_some(true),
            ..line.said.clone()
        };
        let not_ready = self.unready(waits);
        let wrote = self.wrote.iter();
        Screen {
            plan: self.plan.clone(),
            rev: self.rev,
            has: self.has.clone(),
            stage: self.stage(),
            view: self.view(),
            marks: self.marks(),
            gone: self.taken_out(),
            today: lines.map(|(key, _)| (key.to_string(), None)).collect(),
            holds: Default::default(),
            lines: self.lines.iter().map(said).collect(),
            seen: self.seen.clone(),
            ready: self.ready.clone(),
            wrote: wrote
                .map(|(k, x)| (k.clone(), x.sentence.clone()))
                .collect(),
            not_looked_at: self.not_looked_at(),
            next: self.next(&not_ready),
            not_ready,
            stopped: self.stopped.clone(),
            dropped: self.dropped.clone(),
            approved: self.approved.clone(),
            changed: self.changed(form),
            outdated: Vec::new(),
            reports: Default::default(),
            told: Vec::new(),
            bugs: Vec::new(),
        }
    }
}

/// Everything in a plan by its place, as `write` names it.
fn places<'a>(plan: &'a Map<String, Value>, form: &Form) -> BTreeMap<String, &'a Value> {
    let mut all = BTreeMap::new();
    for (field, value) in plan {
        match value {
            Value::Array(list) if form.one_by_one(field) => {
                let key = |one: &Value| one["key"].as_str().unwrap_or_default().to_string();
                all.extend(list.iter().map(|x| (format!("{field}/{}", key(x)), x)));
            }
            Value::Object(clients) if field == "extensions" => {
                all.extend(clients.iter().map(|(k, x)| (format!("{field}/{k}"), x)));
            }
            _ => _ = all.insert(field.clone(), value),
        }
    }
    all
}

/// In the place of a thing, it stands for the whole project.
const WHOLE: &str = "project";
