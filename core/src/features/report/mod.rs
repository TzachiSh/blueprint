//! The agent says what is built and which lines of the contract are kept.
//! Its in, its out and the capability that it needs are in contract/asks.schema.json.
//! Check: checks/src/lib.rs

mod run;

use super::{Asks, Load};

pub const ASKS: Asks = &[(
    "report",
    &[Load::ChangePlan { begins: false }, Load::ChangeProject],
)];
