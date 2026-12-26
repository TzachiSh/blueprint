//! The agent writes, sends and takes a plan.
//! Its in, its out and the capability that it needs are in contract/asks.schema.json.
//! Check: checks/src/lib.rs

mod run;

use super::{Asks, Load};

pub const ASKS: Asks = &[
    ("write", &[Load::ChangePlan { begins: true }]),
    ("send", &[Load::ChangePlan { begins: false }, Load::Project]),
    ("take", &[Load::ChangePlan { begins: false }]),
];
