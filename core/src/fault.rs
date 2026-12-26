//! What is wrong with something that doesn't fit a schema, without repeating what somebody wrote.

use jsonschema::{ValidationError, error::ValidationErrorKind};

/// The field that is missing or that nobody knows, when it is about one, and the sentence.
/// `masked()` hides values, and not the names of fields. So where a name would stand in the text, the text is ours.
pub fn fault<'a>(error: &'a ValidationError) -> (Option<&'a str>, String) {
    match error.kind() {
        ValidationErrorKind::Required { property } => (property.as_str(), "it is missing".into()),
        ValidationErrorKind::AdditionalProperties { unexpected }
        | ValidationErrorKind::UnevaluatedProperties { unexpected } => {
            let first = unexpected.first().map(String::as_str);
            (first, "nobody knows this field".into())
        }
        ValidationErrorKind::PropertyNames { .. } => {
            let says = "one of its keys isn't written as a key has to be";
            (None, says.into())
        }
        ValidationErrorKind::BacktrackLimitExceeded { .. } => (None, "it can't be checked".into()),
        _ => (None, error.masked().to_string().chars().take(120).collect()),
    }
}
