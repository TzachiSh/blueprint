//! Decides. A library: it runs nothing by itself, and knows neither Dolt nor NATS.
//! gateway -> features -> entities, and gateway -> ports. Never the other way.

mod clock;
mod entities;
mod fault;
mod features;
mod gateway;
mod mark;
mod parts;
pub mod ports;

pub use blueprint_contract::VERSION;
pub use gateway::Core;
pub use parts::Parts;

/// A refusal: the field, what is wrong with it, and what to do. Whatever refuses changed nothing.
#[derive(Clone, Debug, PartialEq, Eq)]
struct No {
    field: String,
    says: String,
    instead: String,
}

fn no<T>(field: &str, says: impl Into<String>, instead: &str) -> Result<T, No> {
    Err(No {
        field: field.into(),
        says: says.into(),
        instead: instead.into(),
    })
}
