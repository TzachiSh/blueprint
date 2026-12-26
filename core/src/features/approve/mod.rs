//! The owner approves exactly what is on the screen, or drops the plan.
//! Its in, its out and the capability that it needs are in contract/asks.schema.json.
//! Check: checks/src/lib.rs

mod run;

use super::{Asks, Load};

pub const ASKS: Asks = &[
    (
        "approve",
        &[Load::ChangePlan { begins: false }, Load::ChangeProject],
    ),
    (
        "drop",
        &[Load::ChangePlan { begins: false }, Load::ChangeProject],
    ),
];
