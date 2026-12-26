//! The owner answers, or says something in their own words.
//! Its in, its out and the capability that it needs are in contract/asks.schema.json.
//! Check: checks/src/lib.rs

mod run;

use super::{Asks, Load};

pub const ASKS: Asks = &[(
    "say",
    &[Load::ChangePlan { begins: false }, Load::ChangeProject],
)];
