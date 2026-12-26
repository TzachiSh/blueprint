//! Decides. A library: it runs nothing by itself, and knows neither Dolt nor NATS.
//! gateway -> features -> entities, and gateway -> ports. Never the other way.

mod entities;
mod features;
mod gateway;
mod parts;
pub mod ports;

pub use blueprint_contract::VERSION;
pub use gateway::Core;
pub use parts::Parts;
