//! What an ask has to look like: the limits, and the part of the schema that its `do` names.
//! It knows the asks only from contract/asks.schema.json.

use crate::{
    No,
    entities::access::Need,
    fault::{fault, together},
    no,
};
use jsonschema::{ValidationError, Validator, error::ValidationErrorKind};
use serde_json::{Map, Value, json};
use std::collections::BTreeMap;

const HELP: &str = "what this ask takes stands in the help of your tool";

/// The asks of the contract, by their `do`.
pub struct Shapes {
    asks: BTreeMap<String, Shape>,
    /// How many characters an `id` may have.
    pub longest_id: usize,
    /// And the name of a window.
    pub longest_window: usize,
    defs: Value,
}

pub struct Shape {
    /// The capability that it needs, from `x-needs`. Nothing only where the contract says `null`.
    pub needs: Option<Need>,
    /// Whether the ask is about one project.
    pub in_project: bool,
    /// Whether it may leave the project out, and then is about all that the connection sees.
    pub or_all: bool,
    /// Only `v`, `id` and `do` have to be there, and the args are any object. For before it is known who asks.
    envelope: Validator,
    whole: Value,
}

impl Shapes {
    pub fn read() -> Result<Self, String> {
        let bad = |what: &str| format!("the contract can't be read: {what}");
        let schema: Value =
            serde_json::from_str(blueprint_contract::ASKS).map_err(|e| bad(&e.to_string()))?;
        let defs = schema["$defs"].clone();
        let longest = |name: &str| match defs[name]["maxLength"].as_u64() {
            Some(n) => Ok(n as usize),
            None => Err(bad(&format!("`{name}` has no `maxLength`"))),
        };
        let (longest_id, longest_window) = (longest("Id")?, longest("Window")?);
        let mut asks = BTreeMap::new();
        for one in schema["oneOf"].as_array().into_iter().flatten() {
            let name = one["$ref"]
                .as_str()
                .and_then(|r| r.strip_prefix("#/$defs/"));
            let whole = name.map(|name| defs[name].clone()).unwrap_or_default();
            let Some(name) = whole["properties"]["do"]["const"].as_str() else {
                return Err(bad("an ask without a `do`"));
            };
            let needs = match whole.get("x-needs") {
                Some(Value::Null) => None,
                Some(Value::String(text)) => match serde_json::from_value(json!(text)) {
                    Ok(need) => Some(need),
                    Err(_) => {
                        let says =
                            format!("`{name}` needs `{text}`, and there is no such capability");
                        return Err(bad(&says));
                    }
                },
                Some(_) => {
                    return Err(bad(&format!(
                        "`x-needs` of `{name}` is neither text nor null"
                    )));
                }
                None => return Err(bad(&format!("`{name}` has no `x-needs`"))),
            };
            let required: Vec<&str> = whole["required"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .collect();
            let mut envelope = whole.clone();
            envelope["required"] = json!(["v", "id", "do"]);
            envelope["properties"]["args"] = json!({ "type": "object" });
            let shape = Shape {
                needs,
                in_project: required.contains(&"project"),
                or_all: !required.contains(&"project")
                    && whole["properties"].get("project").is_some(),
                envelope: validator(&envelope, &defs).map_err(|e| bad(&e))?,
                whole: whole.clone(),
            };
            asks.insert(name.to_string(), shape);
        }
        Ok(Self {
            asks,
            longest_id,
            longest_window,
            defs,
        })
    }

    /// The limits, the version, and the outside of the ask. Gives the ask as an object, its `do` and its shape.
    pub fn outside<'a>(
        &'a self,
        ask: &'a Value,
    ) -> Result<(&'a Map<String, Value>, &'a str, &'a Shape), No> {
        if serde_json::to_string(ask).map_or(0, |text| text.len()) > 1_000_000 {
            return no("ask", "more than 1 MB", "a smaller one");
        }
        fits(ask, 32)?;
        let Some(fields) = ask.as_object() else {
            return no("ask", "it is no object", HELP);
        };
        let ours = blueprint_contract::VERSION;
        if fields.get("v").and_then(Value::as_str) != Some(ours) {
            let theirs = match fields.get("v") {
                Some(Value::String(v)) => v.chars().take(20).collect(),
                Some(Value::Number(v)) => v.to_string().chars().take(20).collect(),
                Some(_) => "something else".to_string(),
                None => "none".to_string(),
            };
            return no(
                "v",
                format!("this is contract {ours}, and the ask says {theirs}"),
                "the same version on both sides",
            );
        }
        let name = fields.get("do").and_then(Value::as_str);
        let Some((name, shape)) = name.and_then(|name| self.asks.get_key_value(name)) else {
            return no("do", "there is no such ask", HELP);
        };
        all(&shape.envelope, ask)?;
        Ok((fields, name.as_str(), shape))
    }

    /// The whole ask against its part of the schema. Of several forms it takes the one that the fields point to.
    pub fn inside(&self, shape: &Shape, ask: &Value) -> Result<(), No> {
        let Ok(whole) = validator(&pick(&shape.whole, ask), &self.defs) else {
            return no("blueprint", "it broke here", "tell whoever runs Blueprint");
        };
        all(&whole, ask)
    }
}

fn validator(schema: &Value, defs: &Value) -> Result<Validator, String> {
    let mut schema = schema.clone();
    schema["$defs"] = defs.clone();
    jsonschema::validator_for(&schema).map_err(|e| e.to_string())
}

/// What every store can hold and give back exactly: at most 32 objects and lists inside one another,
/// and no whole number above 2^53.
fn fits(value: &Value, left: u32) -> Result<(), No> {
    const MOST: u64 = 1 << 53;
    fn inside<'a>(mut all: impl Iterator<Item = &'a Value>, left: u32) -> Result<(), No> {
        match left.checked_sub(1) {
            Some(left) => all.try_for_each(|one| fits(one, left)),
            None => no("ask", "more than 32 levels deep", "a flatter one"),
        }
    }
    let too_big = |n: &serde_json::Number| match (n.as_u64(), n.as_i64(), n.as_f64()) {
        (Some(whole), _, _) => whole > MOST,
        (_, Some(whole), _) => whole.unsigned_abs() > MOST,
        // Too big for 64 bits, or written with a point or an exponent.
        (_, _, Some(float)) => float.fract() == 0.0 && float.abs() > MOST as f64,
        _ => true,
    };
    match value {
        Value::Number(n) if too_big(n) => no(
            "ask",
            "a whole number too big to come back exactly",
            "write it as text",
        ),
        Value::Array(all) => inside(all.iter(), left),
        Value::Object(all) => inside(all.values(), left),
        _ => Ok(()),
    }
}

/// Where a schema has several forms, the one whose fields are there. So the refusal names a field of that form.
fn pick(schema: &Value, at: &Value) -> Value {
    let Some(have) = at.as_object() else {
        return schema.clone();
    };
    let mut best = schema;
    let mut score = None;
    for form in schema["oneOf"].as_array().into_iter().flatten() {
        let required = form["required"].as_array().into_iter().flatten();
        let missing = required
            .filter(|k| k.as_str().is_none_or(|k| !have.contains_key(k)))
            .count();
        let known = have
            .keys()
            .filter(|k| form["properties"].get(k.as_str()).is_some())
            .count();
        let this = (missing == 0, known, usize::MAX - missing);
        if score.is_none_or(|score| this > score) {
            (best, score) = (form, Some(this));
        }
    }
    let mut picked = best.clone();
    if let Some(properties) = picked.get_mut("properties").and_then(Value::as_object_mut) {
        for (name, inner) in properties {
            if let Some(value) = have.get(name) {
                *inner = pick(inner, value);
            }
        }
    }
    picked
}

/// All faults as one refusal. It names the fields and never repeats a value that somebody wrote.
/// Nor a key that is written wrong: it may be anything, so what is wrong under it isn't named.
fn all(validator: &Validator, ask: &Value) -> Result<(), No> {
    let errors: Vec<ValidationError> = validator.iter_errors(ask).collect();
    let bad_key = |error: &ValidationError| match error.kind() {
        ValidationErrorKind::PropertyNames { error: of_key } => {
            let key = of_key.instance().as_str()?;
            let key = key.replace('~', "~0").replace('/', "~1");
            Some(format!("{}/{key}", error.instance_path().as_str()))
        }
        _ => None,
    };
    let bad_keys: Vec<String> = errors.iter().filter_map(bad_key).collect();
    let under = |path: &str| {
        let rests = bad_keys.iter().filter_map(|key| path.strip_prefix(key));
        rests
            .into_iter()
            .any(|rest| rest.is_empty() || rest.starts_with('/'))
    };
    let named = errors
        .iter()
        .filter(|error| !under(error.instance_path().as_str()));
    together(named.flat_map(refusals).collect())
}

/// One for each field that is missing or that nobody knows, and else one for the place.
fn refusals(error: &ValidationError) -> Vec<No> {
    let path = error.instance_path().as_str().trim_start_matches('/');
    let path: String = path.chars().take(200).collect();
    let (names, says) = fault(error);
    let no = |field: String| No {
        field: if field.is_empty() {
            "ask".into()
        } else {
            field
        },
        says: says.clone(),
        instead: HELP.into(),
    };
    if names.is_empty() {
        return vec![no(path)];
    }
    let field = |name: &str| {
        let name: String = name.chars().take(64).collect();
        match path.is_empty() {
            true => name,
            false => format!("{path}/{name}"),
        }
    };
    names.into_iter().map(|name| no(field(name))).collect()
}
