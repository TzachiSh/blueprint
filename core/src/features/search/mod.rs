//! The places that hold some words.
//! Its in, its out and the capability that it needs are in contract/asks.schema.json.
//! Check: checks/src/lib.rs

mod run;

use super::{Asks, Load};

pub const ASKS: Asks = &[("search", &[Load::Plans { waits: false }, Load::Project])];
