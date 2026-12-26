//! What is known about the project: what is there, what uses what, what is only planned, and the contract of each.
//! Its in, its out and the capability that it needs are in contract/asks.schema.json.
//! Check: checks/src/lib.rs

mod run;

use super::{Asks, Load};

pub const ASKS: Asks = &[("things", &[Load::Project])];
