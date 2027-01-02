//! What contract/plan.schema.json says of a plan: what fits, what is written one by one, and the form in the guide.

use crate::{
    No,
    fault::{faults, plain},
};
use jsonschema::Validator;
use regex::Regex;
use serde_json::{Map, Value};

pub struct Form {
    whole: Validator,
    /// Its fields, by their name in the schema.
    fields: Map<String, Value>,
    /// What `send` needs, by its place. `*` is each entry of a list.
    to_send: Vec<String>,
    /// A setting with this in it has to say whether it is a secret.
    pub sounds_like_a_secret: Regex,
}

impl Form {
    pub fn read() -> Result<Self, String> {
        let bad = |what: &str| format!("the form of a plan can't be read: {what}");
        let schema: Value =
            serde_json::from_str(blueprint_contract::PLAN).map_err(|e| bad(&e.to_string()))?;
        let fields = schema["properties"].as_object().cloned();
        let secret = "/properties/contract/items/properties/setting/x-sounds-like-a-secret";
        let secret = schema.pointer(secret).and_then(Value::as_str);
        let secret = secret.ok_or_else(|| bad("a setting without `x-sounds-like-a-secret`"))?;
        Ok(Self {
            whole: jsonschema::validator_for(&schema).map_err(|e| bad(&e.to_string()))?,
            fields: fields.ok_or_else(|| bad("no `properties`"))?,
            to_send: names(&schema["x-to-send"]),
            sounds_like_a_secret: Regex::new(secret).map_err(|e| bad(&e.to_string()))?,
        })
    }

    /// Whether the contract names this field of a plan.
    pub fn knows(&self, field: &str) -> bool {
        self.fields.contains_key(field)
    }

    /// Whether this field is a list whose entries have a key, so that each one is written by itself.
    pub fn one_by_one(&self, field: &str) -> bool {
        self.fields.get(field).is_some_and(has_keys)
    }

    pub fn fits(&self, plan: &Value) -> bool {
        self.whole.is_valid(plan)
    }

    /// Everything that is wrong, each with its place as `write` names it.
    pub fn faults(&self, plan: &Value) -> Vec<No> {
        let of = |error: jsonschema::ValidationError| {
            let path = error.instance_path().as_str().trim_start_matches('/');
            let mut at: Vec<String> = path.split('/').map(plain).collect();
            if let [field, i, ..] = &at[..]
                && self.one_by_one(field)
                && let Ok(i) = i.parse::<usize>()
                && let Some(key) = plan[field.as_str()][i]["key"].as_str()
            {
                at[1] = key.into();
            }
            faults(&error, &at)
        };
        let mut all: Vec<No> = self.whole.iter_errors(plan).flat_map(of).collect();
        all.sort_by(|a, b| (&a.field, a.code.name()).cmp(&(&b.field, b.code.name())));
        all
    }

    /// The plan as `write` takes it, in the order of the schema.
    pub fn text(&self) -> String {
        let shown = self.fields.iter().filter(|(_, of)| of["x-form"] != false);
        let lines = shown.map(|(name, of)| {
            let need = if self.needs(name) { "" } else { "?" };
            let (key, one, place) = match (has_keys(of), name.as_str()) {
                (true, "contract") => ("/<thing>/<line>", &of["items"], format!("{name}/*")),
                (true, _) => ("/<key>", &of["items"], format!("{name}/*")),
                (false, _) => ("", of, name.clone()),
            };
            format!(" \"{name}{key}\"{need}: {}", self.show(one, &place))
        });
        format!("{{\n{}\n}}", lines.collect::<Vec<_>>().join(",\n"))
    }

    /// Whether `send` needs what stands at this place, or something in it. The entries of a list aren't needed themselves.
    fn needs(&self, place: &str) -> bool {
        let mut rests = self.to_send.iter().filter_map(|x| x.strip_prefix(place));
        rests.any(|rest| rest.is_empty() || rest.starts_with('/') && !rest.starts_with("/*"))
    }

    fn show(&self, of: &Value, place: &str) -> String {
        if let Some(fields) = of["properties"].as_object() {
            let required = names(&of["required"]);
            let fields = fields.iter().filter(|(name, _)| *name != "key");
            let fields = fields.map(|(name, of)| {
                let place = format!("{place}/{name}");
                let is_needed = required.contains(name) || self.needs(&place);
                let need = if is_needed { "" } else { "?" };
                format!("\"{name}\"{need}: {}", self.show(of, &place))
            });
            return format!("{{{}}}", fields.collect::<Vec<_>>().join(", "));
        }
        if of["type"] == "array" {
            return format!("[{}]", self.show(&of["items"], &format!("{place}/*")));
        }
        if !of["enum"].is_null() {
            return format!("\"{}\"", names(&of["enum"]).join(" or "));
        }
        if of["type"] == "boolean" {
            return "true or false".into();
        }
        "\"...\"".into()
    }

    /// What `send` needs and isn't there, each with its place as `write` names it, and whether it is there and empty.
    /// In the short texts a list may be empty: it says that there is nothing.
    pub fn gaps(&self, plan: &Value) -> Vec<(String, bool)> {
        let all = self.to_send.iter();
        all.flat_map(|place| gaps(plan, place, "")).collect()
    }
}

/// `at`: where `of` stands.
fn gaps(of: &Value, place: &str, at: &str) -> Vec<(String, bool)> {
    let (first, rest) = match place.split_once('/') {
        Some((first, rest)) => (first, Some(rest)),
        None => (place, None),
    };
    if first == "*" {
        let all = of.as_array().into_iter().flatten().enumerate();
        return all
            .flat_map(|(i, one)| {
                let key = one["key"].as_str().map_or(i.to_string(), str::to_string);
                gaps(one, rest.unwrap_or_default(), &format!("{at}{key}/"))
            })
            .collect();
    }
    let here = format!("{at}{first}");
    match (&of[first], rest) {
        // A list whose entries need something may itself be missing.
        (_, Some(rest)) => gaps(&of[first], rest, &format!("{here}/")),
        (Value::Null, None) => vec![(here, false)],
        (Value::String(text), None) if text.is_empty() => vec![(here, true)],
        (Value::Array(all), None) if all.is_empty() && at.is_empty() => vec![(here, true)],
        _ => Vec::new(),
    }
}

fn names(list: &Value) -> Vec<String> {
    let list = list.as_array().into_iter().flatten();
    list.filter_map(Value::as_str).map(str::to_string).collect()
}

fn has_keys(of: &Value) -> bool {
    names(&of["items"]["required"]).iter().any(|k| k == "key")
}
