//! The agent writes: place by place, and then the whole has to fit.

use super::{Form, Plan};
use crate::{
    No,
    fault::{is_key, is_name, together},
    no,
};
use blueprint_contract::{
    asks::{Gone, GoneDecision, GoneLine, Stage},
    code,
    errors::Code,
};
use serde_json::{Value, json};
use std::collections::{BTreeSet, HashMap, HashSet};

/// So much a client may keep for itself in one plan.
const LONGEST_EXTENSION: usize = 4000;

impl Plan {
    /// One place, written whole. The others stay.
    pub fn set(&mut self, place: &str, value: &Value, form: &Form) -> Result<(), No> {
        let (field, key) = place.split_once('/').unwrap_or((place, ""));
        let entry = value.as_object().filter(|_| !key.is_empty());
        if form.one_by_one(field) {
            let Some(entry) = entry else {
                let by = [("where", format!("{field}/<key>").into())];
                return refuse(code!("one_by_one"), place, by);
            };
            let mut entry = entry.clone();
            entry.insert("key".into(), json!(key));
            let list = self.plan.entry(field).or_insert_with(|| json!([]));
            let list = list.as_array_mut().into_iter();
            for list in list {
                match list.iter_mut().find(|one| one["key"] == key) {
                    Some(old) => *old = json!(entry),
                    None => list.push(json!(entry)),
                }
            }
            return Ok(());
        }
        if field == "extensions" {
            let Some(entry) = entry else {
                let by = [("where", "extensions/<client>".into())];
                return refuse(code!("one_by_one"), place, by);
            };
            if value.to_string().chars().count() > LONGEST_EXTENSION {
                let most = [("most", LONGEST_EXTENSION.into())];
                return refuse(code!("extension_too_long"), place, most);
            }
            let all = self.plan.entry(field).or_insert_with(|| json!({}));
            all[key] = json!(entry);
            return Ok(());
        }
        if place.contains('/') || ["", "id", "v"].contains(&field) {
            // Nothing here is known, so nothing says that the second part is a key.
            let place = if is_name(key) { place } else { field };
            return refuse(code!("not_yours"), place, []);
        }
        self.plan.insert(field.into(), value.clone());
        Ok(())
    }

    /// Takes a place out. A decision or a line is shown until the plan is approved.
    pub fn remove(&mut self, place: &str, form: &Form) -> Result<(), No> {
        let (field, key) = place.split_once('/').unwrap_or((place, ""));
        let gone = match self.plan.get_mut(field) {
            Some(Value::Array(list)) if form.one_by_one(field) => {
                let at = list.iter().position(|one| one["key"] == key);
                at.map(|at| list.remove(at))
            }
            Some(Value::Object(all)) if field == "extensions" => {
                let gone = all.shift_remove(key);
                if all.is_empty() {
                    self.plan.shift_remove(field);
                }
                gone
            }
            Some(_) if !place.contains('/') && !["id", "v", "title", "about"].contains(&field) => {
                self.plan.shift_remove(field)
            }
            _ => None,
        };
        let Some(gone) = gone else {
            return refuse(code!("cant_remove"), place, []);
        };
        let was = |field: &str| gone[field].as_str().unwrap_or_default().to_string();
        match field {
            "decisions" => self.gone.push(Gone::Decision(GoneDecision {
                decision: key.into(),
                was: was("decided"),
            })),
            "contract" => self.gone.push(Gone::Line(GoneLine {
                line: key.into(),
                was: was("says"),
            })),
            _ => {}
        }
        Ok(())
    }

    /// What was taken out and isn't in the plan now. What was taken out more than once is there once, as it was last.
    pub(super) fn taken_out(&self) -> Vec<Gone> {
        let at = |gone: &Gone| match gone {
            Gone::Decision(one) => ("decisions", one.decision.clone()),
            Gone::Line(one) => ("contract", one.line.clone()),
        };
        let mut seen = HashSet::new();
        let newest = self.gone.iter().rev().filter(|one| {
            let (field, key) = at(one);
            self.find(field, &key).is_none() && seen.insert((field, key))
        });
        let mut out: Vec<Gone> = newest.cloned().collect();
        out.reverse();
        out
    }

    /// After all places: the whole has to fit, and then it is a new version. Gives how long the plan is, in words.
    /// `wrong` is what was refused of the places. It is named together with what is wrong with the whole.
    pub fn written(&mut self, mut wrong: Vec<No>, form: &Form) -> Result<usize, No> {
        wrong.extend(form.faults(&json!(self.plan)));
        wrong.extend(self.secrets(form));
        wrong.extend(self.circle().err());
        together(wrong)?;
        self.typed()?;
        self.rev += 1;
        self.state = Stage::Writing;
        let texts = self.plan.iter();
        let texts = texts.filter(|(field, _)| !["v", "id", "extensions"].contains(&field.as_str()));
        Ok(texts.map(|(_, value)| words(value)).sum())
    }

    /// A password or a key is named and never held. No refusal repeats what stands there.
    fn secrets(&self, form: &Form) -> Vec<No> {
        let mut wrong = Vec::new();
        for (key, line) in self.entries("contract") {
            let Some(setting) = line["setting"].as_object() else {
                continue;
            };
            let place = format!("contract/{key}");
            let more = setting.keys().map(String::as_str);
            let more = more.filter(|field| !["name", "type", "secret"].contains(field));
            // The name of another field may be the secret itself.
            let more: BTreeSet<&str> = more
                .map(|field| match field {
                    "default" => field,
                    _ => "anything else",
                })
                .collect();
            if setting.get("secret") == Some(&json!(true)) && !more.is_empty() {
                let more = Vec::from_iter(more.into_iter().rev()).join(" and ");
                let more = [("more", more.into())];
                wrong.extend(refuse(code!("secret_has_more"), &place, more).err());
            }
            let sounds = |text: &str| form.sounds_like_a_secret.is_match(text);
            let suspect = |(field, value): (&String, &Value)| match (field.as_str(), value) {
                ("type" | "secret", _) => false,
                ("name" | "default", Value::String(text)) => sounds(text),
                _ => sounds(field) || sounds(&value.to_string()),
            };
            if !setting.contains_key("secret") && setting.iter().any(suspect) {
                wrong.extend(refuse(code!("maybe_secret"), &place, []).err());
            }
        }
        wrong
    }

    /// Steps that wait for one another would never be built.
    fn circle(&self) -> Result<(), No> {
        let steps: HashMap<&str, Vec<&str>> = self
            .entries("steps")
            // A key that is written wrong is refused already, and isn't repeated here.
            .filter(|(key, _)| is_key(key))
            .map(|(key, step)| {
                let on = step["depends_on"].as_array().into_iter().flatten();
                (key, on.filter_map(Value::as_str).collect())
            })
            .collect();
        // How many steps each one still waits for, and who waits for it. Whoever waits for none is taken away.
        let mut waits: HashMap<&str, usize> = HashMap::new();
        let mut before: HashMap<&str, Vec<&str>> = HashMap::new();
        for (key, on) in &steps {
            let on = on.iter().filter(|on| steps.contains_key(*on));
            waits.insert(key, on.clone().count());
            on.for_each(|on| before.entry(on).or_default().push(key));
        }
        let free = waits.iter().filter(|(_, n)| **n == 0);
        let mut free: Vec<&str> = free.map(|(key, _)| *key).collect();
        while let Some(key) = free.pop() {
            waits.remove(key);
            for next in before.remove(key).unwrap_or_default() {
                if let Some(n) = waits.get_mut(next) {
                    *n -= 1;
                    if *n == 0 {
                        free.push(next);
                    }
                }
            }
        }
        // Each one that is left waits for another one that is left, so going on comes back somewhere.
        let Some(first) = self
            .entries("steps")
            .find(|(key, _)| waits.contains_key(key))
        else {
            return Ok(());
        };
        let mut way = vec![first.0];
        loop {
            let last = way[way.len() - 1];
            let Some(next) = steps[last].iter().find(|on| waits.contains_key(*on)) else {
                return Ok(());
            };
            if let Some(from) = way.iter().position(|key| key == next) {
                let circle = [&way[from..], &[*next]].concat().join(" > ");
                let circle: String = circle.chars().take(300).collect();
                return no(code!("circle"), "steps", [("way", circle.into())]);
            }
            way.push(next);
        }
    }
}

fn refuse<const N: usize>(
    code: Code,
    place: &str,
    details: [(&'static str, Value); N],
) -> Result<(), No> {
    let (field, key) = place.split_once('/').unwrap_or((place, ""));
    let place = match (is_name(field), is_key(key)) {
        (true, true) => place.chars().take(200).collect(),
        (true, false) => field.to_string(),
        (false, _) => "args/set".into(),
    };
    no(code, place, details)
}

/// The words that somebody reads. Told to the agent, and never a reason to refuse.
fn words(value: &Value) -> usize {
    const NOT_READ: &[&str] = &[
        "key",
        "state",
        "step",
        "depends_on",
        "files",
        "settles",
        "uses",
        "label",
        "weight",
    ];
    match value {
        Value::String(text) => text.split_whitespace().count(),
        Value::Array(all) => all.iter().map(words).sum(),
        Value::Object(all) => {
            let read = all.iter().filter(|(k, _)| !NOT_READ.contains(&k.as_str()));
            read.map(|(_, value)| words(value)).sum()
        }
        _ => 0,
    }
}
