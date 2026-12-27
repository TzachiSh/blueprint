//! What is wrong with something that doesn't fit a schema, without repeating what somebody wrote.

use crate::No;
use jsonschema::{ValidationError, error::ValidationErrorKind};
use serde_json::Value;

/// The fields that are missing or that nobody knows, when it is about such, and the sentence.
/// `masked()` hides values, and not the names of fields. So where a name would stand in the text, the text is ours.
pub fn fault<'a>(error: &'a ValidationError) -> (Vec<&'a str>, String) {
    match error.kind() {
        ValidationErrorKind::Required { property } => (
            property.as_str().into_iter().collect(),
            "it is missing".into(),
        ),
        ValidationErrorKind::AdditionalProperties { unexpected }
        | ValidationErrorKind::UnevaluatedProperties { unexpected } => {
            let all = unexpected.iter().map(String::as_str).collect();
            (all, "nobody knows this field".into())
        }
        ValidationErrorKind::PropertyNames { .. } => {
            let says = "one of its keys isn't written as a key has to be";
            (Vec::new(), says.into())
        }
        // The library names only the first two or three. They are the contract's words, so all can be named.
        ValidationErrorKind::Enum { options } => {
            let all = options.as_array().into_iter().flatten();
            let all: Vec<String> = all.map(Value::to_string).collect();
            let says = match all.split_last() {
                Some((last, [])) => format!("value is not {last}"),
                Some((last, others)) => {
                    format!("value is not one of {} or {last}", others.join(", "))
                }
                None => "no value is allowed".into(),
            };
            (Vec::new(), says)
        }
        ValidationErrorKind::BacktrackLimitExceeded { .. } => {
            (Vec::new(), "it can't be checked".into())
        }
        _ => (
            Vec::new(),
            error.masked().to_string().chars().take(120).collect(),
        ),
    }
}

/// So many faults one refusal names, so that an ask with thousands gets no answer of megabytes.
const MOST: usize = 20;

/// All that is wrong as one refusal, so that it takes one round to repair it and not one for each. Whoever finds
/// several faults gives each one by itself, and only this puts them together.
/// `field` is of the first. When they are on several fields, each field stands before what is wrong with it.
pub fn together(wrong: Vec<No>) -> Result<(), No> {
    let Some(first) = wrong.first() else {
        return Ok(());
    };
    let has_others = wrong.iter().any(|no| no.field != first.field);
    let named = &wrong[..wrong.len().min(MOST)];
    let of_one_field = named.chunk_by(|a, b| a.field == b.field);
    let mut says: Vec<String> = of_one_field
        .map(|all| {
            let says: Vec<&str> = all.iter().map(|no| no.says.as_str()).collect();
            let says = says.join(". ");
            match has_others {
                true => format!("{}: {says}", all[0].field),
                false => says,
            }
        })
        .collect();
    if wrong.len() > MOST {
        says.push(format!("and {} more", wrong.len() - MOST));
    }
    let mut instead: Vec<&str> = Vec::new();
    for no in named {
        if !instead.contains(&no.instead.as_str()) {
            instead.push(&no.instead);
        }
    }
    Err(No {
        field: first.field.clone(),
        says: says.join("; "),
        instead: instead.join(". "),
    })
}
