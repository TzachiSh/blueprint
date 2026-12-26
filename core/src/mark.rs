//! A short hash. Another one means that something changed. The order of fields changes nothing.

use serde_json::{Value, json};
use sha2::{Digest, Sha256};

pub fn mark(of: &Value) -> String {
    fn sorted(value: &Value) -> Value {
        match value {
            Value::Object(all) => {
                let mut all: Vec<_> = all.iter().map(|(k, v)| json!([k, sorted(v)])).collect();
                all.sort_by_key(|pair| pair[0].as_str().map(str::to_string));
                json!({ "object": all })
            }
            Value::Array(all) => all.iter().map(sorted).collect(),
            other => other.clone(),
        }
    }
    let hash = Sha256::digest(sorted(of).to_string().as_bytes());
    hash.iter()
        .take(8)
        .map(|byte| format!("{byte:02x}"))
        .collect()
}
