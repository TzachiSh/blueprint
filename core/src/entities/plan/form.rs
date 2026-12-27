//! What contract/plan.schema.json says of a plan: what fits, what is written one by one, and the form in the guide.

use crate::{No, fault::fault};
use jsonschema::Validator;
use regex::Regex;
use serde_json::{Map, Value};

pub struct Form {
    whole: Validator,
    /// Its fields, by their name in the schema.
    fields: Map<String, Value>,
    /// What `send` needs.
    pub to_send: Vec<String>,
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
            let place: String = at.join("/").chars().take(200).collect();
            let (names, says) = fault(&error);
            if names.is_empty() {
                return vec![(place, says)];
            }
            let one = |name| (place.clone(), format!("`{name}`, {says}"));
            names.into_iter().map(one).collect()
        };
        let mut all: Vec<_> = self.whole.iter_errors(plan).flat_map(of).collect();
        all.sort();
        let no = |(field, says)| No {
            field,
            says,
            instead: "the form in `guide`".into(),
        };
        all.into_iter().map(no).collect()
    }

    /// The plan as `write` takes it, in the order of the schema.
    pub fn text(&self) -> String {
        let shown = self.fields.iter().filter(|(_, of)| of["x-form"] != false);
        let lines = shown.map(|(name, of)| {
            let need = if self.to_send.contains(name) { "" } else { "?" };
            let (key, one) = match (has_keys(of), name.as_str()) {
                (true, "contract") => ("/<thing>/<line>", &of["items"]),
                (true, _) => ("/<key>", &of["items"]),
                (false, _) => ("", of),
            };
            format!(" \"{name}{key}\"{need}: {}", show(one))
        });
        format!("{{\n{}\n}}", lines.collect::<Vec<_>>().join(",\n"))
    }
}

fn names(list: &Value) -> Vec<String> {
    let list = list.as_array().into_iter().flatten();
    list.filter_map(Value::as_str).map(str::to_string).collect()
}

fn has_keys(of: &Value) -> bool {
    names(&of["items"]["required"]).iter().any(|k| k == "key")
}

/// One part of a JSON pointer, as it was written.
fn plain(part: &str) -> String {
    part.replace("~1", "/").replace("~0", "~")
}

fn show(of: &Value) -> String {
    if let Some(fields) = of["properties"].as_object() {
        let required = names(&of["required"]);
        let fields = fields.iter().filter(|(name, _)| *name != "key");
        let fields = fields.map(|(name, of)| {
            let need = if required.contains(name) { "" } else { "?" };
            format!("\"{name}\"{need}: {}", show(of))
        });
        return format!("{{{}}}", fields.collect::<Vec<_>>().join(", "));
    }
    if of["type"] == "array" {
        return format!("[{}]", show(&of["items"]));
    }
    if !of["enum"].is_null() {
        return format!("\"{}\"", names(&of["enum"]).join(" or "));
    }
    if of["type"] == "boolean" {
        return "true or false".into();
    }
    "\"...\"".into()
}
