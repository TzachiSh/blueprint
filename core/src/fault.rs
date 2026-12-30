//! What is wrong with something that doesn't fit a schema, without repeating what somebody wrote.

use crate::No;
use blueprint_contract::{
    code,
    errors::{Code, Details, Reader, texts},
};
use jsonschema::{
    ValidationError,
    error::{TypeKind, ValidationErrorKind},
};
use serde_json::json;

/// Whether it is written as the contract writes the name of a field. Anything else that somebody put in the place of one
/// may be a key or a password, so then only the place around it is named.
pub fn is_name(name: &str) -> bool {
    let is_letter = |one: u8| one.is_ascii_lowercase() || one == b'_';
    (1..=40).contains(&name.len()) && name.bytes().all(is_letter)
}

/// Whether it is written as the contract writes a key of a step, a decision or the like, or of a line of the contract,
/// which has two parts. Such a one is named, and none is too long to be named whole.
pub fn is_key(key: &str) -> bool {
    let fits = |one: u8| one.is_ascii_lowercase() || one.is_ascii_digit() || one == b'-';
    let is_part = |part: &str| (1..=64).contains(&part.len()) && part.bytes().all(fits);
    key.split('/').count() <= 2 && key.split('/').all(is_part)
}

/// A place for a refusal: up to the first part of it that has the form of no name and no key. Every place that somebody
/// can write goes through here.
pub fn place<'a>(parts: impl IntoIterator<Item = &'a str>) -> String {
    let parts = parts.into_iter();
    let named = parts.take_while(|part| is_name(part) || is_key(part));
    named.collect::<Vec<_>>().join("/")
}

/// One part of a JSON pointer, as it was written.
pub fn plain(part: &str) -> String {
    part.replace("~1", "/").replace("~0", "~")
}

/// One for each field that is missing or that nobody knows, and else one for the place. `at` is the place, part by part,
/// and has none for the whole. No key that somebody wrote wrong is in what comes out, only that there is one.
pub fn faults(error: &ValidationError, at: &[String]) -> Vec<No> {
    let at = place(at.iter().map(String::as_str));
    let one = |code: Code, details: Details| No {
        code,
        field: if at.is_empty() {
            "ask".into()
        } else {
            at.clone()
        },
        details,
        others: Vec::new(),
    };
    let each = |names: Vec<&str>, code: Code| {
        let field = |name: &str| match (at.is_empty(), is_name(name)) {
            (true, true) => name.into(),
            (true, false) => "ask".into(),
            (false, true) => format!("{at}/{name}"),
            (false, false) => at.clone(),
        };
        let all = names.into_iter().map(|name| No::new(code, field(name), []));
        all.collect::<Vec<_>>()
    };
    let (code, details) = match error.kind() {
        ValidationErrorKind::Required { property } => {
            let name = property.as_str().into_iter().collect();
            return each(name, code!("field_missing"));
        }
        ValidationErrorKind::AdditionalProperties { unexpected }
        | ValidationErrorKind::UnevaluatedProperties { unexpected } => {
            let names = unexpected.iter().map(String::as_str).collect();
            return each(names, code!("field_unknown"));
        }
        ValidationErrorKind::PropertyNames { .. } => (code!("wrong_key"), Vec::new()),
        // The library names only the first two or three. They are the contract's words, so all can be named.
        ValidationErrorKind::Enum { options } => {
            (code!("not_one_of"), vec![("allowed", json!(**options))])
        }
        ValidationErrorKind::Constant { expected_value } => (
            code!("not_one_of"),
            vec![("allowed", json!([**expected_value]))],
        ),
        ValidationErrorKind::Type { kind } => {
            let kinds: Vec<String> = match kind {
                TypeKind::Single(one) => vec![one.to_string()],
                TypeKind::Multiple(all) => all.iter().map(|one| one.to_string()).collect(),
            };
            (code!("wrong_type"), vec![("type", kinds.into())])
        }
        // Every text of the contract that has a least length has to have one character, and every list and map one entry.
        ValidationErrorKind::MinLength { .. }
        | ValidationErrorKind::MinItems { .. }
        | ValidationErrorKind::MinProperties { .. } => (code!("empty"), Vec::new()),
        ValidationErrorKind::Pattern { pattern } if pattern == "\\S" => {
            (code!("empty"), Vec::new())
        }
        ValidationErrorKind::Pattern { pattern } => {
            (code!("wrong_pattern"), vec![("pattern", json!(pattern))])
        }
        ValidationErrorKind::MaxLength { limit: most } => {
            (code!("too_long"), vec![("most", json!(most))])
        }
        ValidationErrorKind::Minimum { limit: least } => {
            (code!("too_small"), vec![("least", json!(least))])
        }
        ValidationErrorKind::Maximum { limit: most } => {
            (code!("too_big"), vec![("most", json!(most))])
        }
        _ => (code!("misfit"), Vec::new()),
    };
    vec![one(code, details)]
}

/// All that is wrong as one refusal, so that it takes one round to repair it and not one for each. Whoever finds
/// several faults gives each one by itself, and only this puts them together. `code` and `field` are of the first.
pub fn together(mut wrong: Vec<No>) -> Result<(), No> {
    if wrong.is_empty() {
        return Ok(());
    }
    let others = wrong.split_off(1);
    match wrong.pop() {
        Some(first) => Err(No { others, ..first }),
        None => Ok(()),
    }
}

/// So many faults one refusal names, so that an ask with thousands gets no answer of megabytes.
const MOST: usize = 20;

/// What it says and what to do, of all that is wrong. When that is on several fields, each field stands before what is
/// wrong with it.
pub fn says(no: &No, reader: Reader) -> (String, String) {
    let has_others = no.others.iter().any(|one| one.field != no.field);
    let all = std::iter::once(no).chain(&no.others);
    let mut says: Vec<(&str, String)> = Vec::new();
    let mut steps: Vec<String> = Vec::new();
    for one in all.take(MOST) {
        let (text, step) = texts(one.code, &one.details, reader);
        match says.last_mut() {
            Some((field, before)) if *field == one.field => *before = format!("{before}. {text}"),
            _ => says.push((&one.field, text)),
        }
        if !steps.contains(&step) {
            steps.push(step);
        }
    }
    let says = says.into_iter().map(|(field, says)| match has_others {
        true => format!("{field}: {says}"),
        false => says,
    });
    let mut says: Vec<String> = says.collect();
    let count = no.others.len() + 1;
    if count > MOST {
        says.push(format!("and {} more", count - MOST));
    }
    (says.join("; "), steps.join(". "))
}
