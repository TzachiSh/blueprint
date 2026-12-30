//! One part of a plan, and what it needs to be understood: contract/messages.md, "One part of a plan".
//! In: its place. Out: the part, or that there is none. Check: checks/tests/part.rs

use super::{Form, Line, Plan, places};
use crate::{No, mark::mark, no};
use blueprint_contract::{
    asks::{Gone, Part, Said},
    code,
};
use serde_json::{Map, Value, json};

impl Line {
    pub(super) fn shown(&self) -> Said {
        Said {
            chosen: self.chose.is_some().then_some(true),
            ..self.said.clone()
        }
    }
}

impl Plan {
    pub fn part(&self, project: &str, part: &str, form: &Form) -> Result<Part, No> {
        let (field, key) = part.split_once('/').unwrap_or((part, ""));
        let there = self.stands_at(part, form);
        let Some(is) = there.clone().or_else(|| self.was_at(part, form)) else {
            return no(code!("part_unknown"), "args/part", [("kind", field.into())]);
        };
        // Around what is gone nothing is said: what it belonged to may be gone too.
        let around = there.iter().flat_map(|is| self.around(field, key, is));
        let around: Map<String, Value> = around
            .filter_map(|place| Some((place.clone(), self.stands_at(&place, form)?)))
            .collect();
        let of_steps = around.keys().map(String::as_str).chain([part]);
        let reports = of_steps.filter(|place| place.starts_with("steps/"));
        let reports = reports.filter_map(|place| Some((place.into(), *self.reports.get(place)?)));
        let reports = reports.collect();
        let on_it = |line: &&Line| line.said.on == part && (field == "line" || !line.said.closed);
        let last = self.told.iter().rev();
        let last = last
            .filter(|_| field == "steps")
            .find(|one| one.step.as_deref() == Some(key));
        let saw = match field {
            "decisions" | "contract" | "setup" => there.as_ref().map(mark),
            _ => None,
        };
        let said = self.ready.get(key).map(|look| &look.saw);
        let ready = there
            .as_ref()
            .filter(|_| field == "setup")
            .map(|_| said == saw.as_ref());
        let was = self.approved_at(part, form);
        let was = was.filter(|was| field == "contract" && there.as_ref().is_some_and(|x| x != was));
        let text = |name: &str| self.plan.get(name)?.as_str().map(str::to_string);
        Ok(Part {
            project: project.into(),
            plan: self.id().into(),
            title: text("title"),
            why: text("why"),
            rev: self.rev,
            stage: self.stage(),
            part: part.into(),
            is,
            gone: there.is_none().then_some(true),
            saw,
            lines: self.lines.iter().filter(on_it).map(Line::shown).collect(),
            around,
            reports,
            told: last.cloned().into_iter().collect(),
            was,
            ready,
        })
    }

    /// The places of what it needs to be understood.
    fn around(&self, field: &str, key: &str, is: &Value) -> Vec<String> {
        let under = |field: &str, of: &Value| -> Vec<String> {
            let keys = of
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(Value::as_str);
            keys.map(|key| format!("{field}/{key}")).collect()
        };
        match field {
            "decisions" => under("contract", &is["settles"]),
            "contract" => {
                let thing = key.split('/').next().unwrap_or_default();
                let step = is["step"].as_str().unwrap_or_default();
                let settles = |one: &Value| {
                    let keys = one["settles"].as_array();
                    keys.is_some_and(|keys| keys.iter().any(|x| x == key))
                };
                let settle = self.entries("decisions").filter(|(_, one)| settles(one));
                let settle = settle.map(|(key, _)| format!("decisions/{key}"));
                let mut all = vec![format!("things/{thing}"), format!("steps/{step}")];
                all.extend(settle);
                all
            }
            "steps" => {
                let lines = self.entries("contract").filter(|(_, x)| x["step"] == key);
                let mut all: Vec<String> =
                    lines.map(|(key, _)| format!("contract/{key}")).collect();
                all.extend(under("steps", &is["depends_on"]));
                all
            }
            "line" => vec![is["on"].as_str().unwrap_or_default().into()],
            _ => Vec::new(),
        }
    }

    /// What stands there now.
    fn stands_at(&self, place: &str, form: &Form) -> Option<Value> {
        let Some(n) = place.strip_prefix("line/") else {
            return places(&self.plan, form).remove(place).cloned();
        };
        let n: u64 = n.parse().ok()?;
        let line = self.lines.iter().find(|line| line.said.n == n)?;
        Some(json!(line.shown()))
    }

    fn approved_at(&self, place: &str, form: &Form) -> Option<Value> {
        let approved = self.approved.as_ref()?;
        places(&approved.plan, form).remove(place).cloned()
    }

    /// What stood there before the agent took it out. `gone` has only the text of a decision and of a line, and the
    /// approved plan has all the others.
    fn was_at(&self, place: &str, form: &Form) -> Option<Value> {
        let gone = self.taken_out().into_iter().find_map(|one| match one {
            Gone::Decision(one) => (place == format!("decisions/{}", one.decision))
                .then(|| json!({ "key": one.decision, "decided": one.was })),
            Gone::Line(one) => (place == format!("contract/{}", one.line))
                .then(|| json!({ "key": one.line, "says": one.was })),
        });
        gone.or_else(|| self.approved_at(place, form))
    }
}
