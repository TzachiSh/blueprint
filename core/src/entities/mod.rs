//! What the core knows. Each kind of record has one owner here.

pub mod access;
pub mod plan;
mod project;

use serde_json::Value;

/// The newest time in a record: every time that Blueprint keeps stands under `at`.
fn newest(record: &Value) -> u64 {
    let within = match record {
        Value::Object(all) => all.values().map(newest).max(),
        Value::Array(all) => all.iter().map(newest).max(),
        _ => None,
    };
    let own = record.get("at").and_then(Value::as_u64);
    own.max(within).unwrap_or_default()
}
