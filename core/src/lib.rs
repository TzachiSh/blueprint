//! Decides. A library: it runs nothing by itself, and knows neither Dolt nor NATS.
//! gateway -> features -> entities, and gateway -> ports. Never the other way.

mod agents;
mod clock;
mod entities;
mod fault;
mod features;
mod gateway;
mod mark;
mod parts;
pub mod ports;
mod turns;

use blueprint_contract::errors::{Code, Details};
pub use blueprint_contract::{VERSION, errors::Reader};
pub use entities::plan::moved;
pub use gateway::{Core, Id, LARGEST_MB};
pub use parts::Parts;
use serde_json::Value;

/// A refusal: which error it is, the field, and the details that its text names. Whatever refuses changed nothing.
/// What it says stands in contract/errors.json, and the gateway fills it in for whoever reads it.
#[derive(Clone, Debug, PartialEq, Eq)]
struct No {
    code: Code,
    field: String,
    details: Details,
    /// What else is wrong with the same ask.
    others: Vec<No>,
}

impl No {
    fn new<const N: usize>(
        code: Code,
        field: impl Into<String>,
        details: [(&'static str, Value); N],
    ) -> Self {
        Self {
            code,
            field: field.into(),
            details: details.into(),
            others: Vec::new(),
        }
    }
}

fn no<T, const N: usize>(
    code: Code,
    field: impl Into<String>,
    details: [(&'static str, Value); N],
) -> Result<T, No> {
    Err(No::new(code, field, details))
}
