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

/// The first of them in one text, and how many more there are.
pub fn listed(says: &[String], between: &str) -> String {
    let more = says.len().saturating_sub(MOST);
    let mut named = says[..says.len() - more].to_vec();
    if more > 0 {
        named.push(format!("and {more} more"));
    }
    named.join(between)
}

/// All that is wrong as one refusal, so that it takes one round to repair it and not one for each.
/// `field` is of the first. One alone stays as it is, and of several each one says its own field.
pub fn together(mut wrong: Vec<No>) -> Result<(), No> {
    if wrong.len() < 2 {
        return wrong.pop().map_or(Ok(()), Err);
    }
    let says = wrong.iter().map(|no| format!("{}: {}", no.field, no.says));
    let says: Vec<String> = says.collect();
    let mut instead: Vec<&str> = Vec::new();
    for no in wrong.iter().take(MOST) {
        if !instead.contains(&no.instead.as_str()) {
            instead.push(&no.instead);
        }
    }
    Err(No {
        field: wrong[0].field.clone(),
        says: listed(&says, "; "),
        instead: instead.join("; "),
    })
}
