//! Everything that Blueprint answers with when it can't do something: errors.json, by its codes.
//! Whoever refuses names a code, a field and the details. What somebody reads stands only in errors.json.

use serde::Deserialize;
use serde_json::{Map, Value, json};
use std::{collections::HashMap, sync::LazyLock};

const ERRORS: &str = include_str!("../errors.json");

/// The name of an error in errors.json. `code!` makes it, and a name that isn't there doesn't build.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Code(&'static str);

impl Code {
    /// For `code!`: only while it is built.
    pub const fn of(name: &'static str) -> Self {
        assert!(
            is_there(name),
            "no error has this code in contract/errors.json"
        );
        Self(name)
    }

    pub fn name(self) -> &'static str {
        self.0
    }

    fn texts(self) -> Option<&'static Texts> {
        ALL.as_ref().ok()?.get(self.0)
    }

    /// Whether an answer is this error.
    pub fn is_in(self, answer: &Value) -> bool {
        answer["why"]["code"] == self.0
    }
}

#[macro_export]
macro_rules! code {
    ($name:literal) => {
        const { $crate::errors::Code::of($name) }
    };
}

/// Whether errors.json has this name: a line that begins with it.
const fn is_there(name: &str) -> bool {
    let (all, name) = (ERRORS.as_bytes(), name.as_bytes());
    let mut at = 0;
    while at + 4 + name.len() < all.len() {
        // Each code stands in a line of its own, after two spaces.
        if all[at] == b'\n' && all[at + 1] == b' ' && all[at + 2] == b' ' && all[at + 3] == b'"' {
            let mut same = 0;
            while same < name.len() && all[at + 4 + same] == name[same] {
                same += 1;
            }
            if same == name.len() && all[at + 4 + same] == b'"' {
                return true;
            }
        }
        at += 1;
    }
    false
}

#[derive(Deserialize)]
struct Texts {
    says: String,
    instead: String,
    /// What goes out as `details`, and what each one is.
    #[serde(default)]
    details: HashMap<String, String>,
    /// Where the owner reads something else.
    #[serde(default)]
    owner: Owner,
}

#[derive(Default, Deserialize)]
struct Owner {
    says: Option<String>,
    instead: Option<String>,
    /// They can't mend it alone, so the page has a button that copies it for their agent.
    #[serde(default)]
    copy: bool,
}

static ALL: LazyLock<Result<HashMap<String, Texts>, String>> =
    LazyLock::new(|| serde_json::from_str(ERRORS).map_err(|e| format!("errors.json: {e}")));

/// Whether errors.json can be read, for the start.
pub fn read() -> Result<(), String> {
    ALL.as_ref().map(|_| ()).map_err(String::clone)
}

/// Who reads it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Reader {
    /// An agent, or another program.
    Program,
    Owner,
}

/// The facts of an error, by their names. They fill the `{name}` in its text. Only those that errors.json names under
/// `details` go out with it: whatever repeats a refused ask isn't one of them.
pub type Details = Vec<(&'static str, Value)>;

/// What it says and what to do.
pub fn texts(code: Code, details: &Details, reader: Reader) -> (String, String) {
    let Some(texts) = code.texts() else {
        return (code.0.into(), String::new());
    };
    let (says, instead) = match reader {
        Reader::Program => (None, None),
        Reader::Owner => (texts.owner.says.as_ref(), texts.owner.instead.as_ref()),
    };
    (
        filled(says.unwrap_or(&texts.says), details),
        filled(instead.unwrap_or(&texts.instead), details),
    )
}

/// In one pass, so that a detail with a `{` in it stays as somebody wrote it.
fn filled(text: &str, details: &Details) -> String {
    let mut out = String::new();
    let mut left = text;
    while let Some((before, after)) = left.split_once('{') {
        out.push_str(before);
        let Some((name, rest)) = after.split_once('}') else {
            break;
        };
        let (name, of_each) = match name.split_once('.') {
            Some((name, of_each)) => (name, Some(of_each)),
            None => (name, None),
        };
        let detail = details.iter().find(|(known, _)| *known == name);
        out.push_str(&detail.map_or("?".into(), |(_, detail)| shown(detail, of_each)));
        left = rest;
    }
    out.push_str(left);
    out
}

/// So many texts of others a sentence names.
const NAMED: usize = 3;

/// A detail in a sentence. `{open.line}` is the `line` of each one in `open`: the numbers, or the first texts in quotes.
fn shown(detail: &Value, of_each: Option<&str>) -> String {
    let Some(all) = detail.as_array() else {
        return detail.as_str().map_or(detail.to_string(), String::from);
    };
    if let Some(name) = of_each {
        let all: Vec<Value> = all.iter().map(|one| one[name].clone()).collect();
        if all.iter().all(Value::is_number) {
            return shown(&all.into(), None);
        }
        let texts = all.iter().filter_map(Value::as_str);
        let mut named: Vec<String> = texts.take(NAMED).map(|x| format!("\"{x}\"")).collect();
        if all.len() > NAMED {
            named.push(format!("{} more", all.len() - NAMED));
        }
        return joined(&named, " and ");
    }
    let each: Vec<String> = all.iter().map(Value::to_string).collect();
    match all.iter().all(Value::is_number) {
        true => each.join(", "),
        false => joined(&each, " or "),
    }
}

fn joined(all: &[String], last: &str) -> String {
    match all.split_last() {
        Some((one, others)) if !others.is_empty() => format!("{}{last}{one}", others.join(", ")),
        _ => all.concat(),
    }
}

/// A refusal as it goes out, with what `texts` gave, or the gateway put together of several.
pub fn refusal(
    id: &str,
    code: Code,
    field: &str,
    (says, instead): (String, String),
    details: &Details,
    reader: Reader,
) -> Value {
    let known = |name: &str| code.texts().is_some_and(|x| x.details.contains_key(name));
    let details = details.iter().filter(|(name, _)| known(name));
    let details: Map<String, Value> = details
        .map(|(x, one)| (x.to_string(), one.clone()))
        .collect();
    let mut why = json!({ "code": code.0, "field": field, "says": says, "instead": instead });
    if !details.is_empty() {
        why["details"] = details.into();
    }
    if reader == Reader::Owner && code.texts().is_some_and(|x| x.owner.copy) {
        why["copy"] = true.into();
    }
    json!({ "id": id, "ok": false, "why": why })
}
