//! The agent reports how a step of the approved plan stands.
//! Its in, its out and the capability that it needs are in contract/asks.schema.json.
//! Check: checks/tests/reports.rs

mod run;

use super::{Ask, Asks, Load};

pub const ASKS: Asks = &[Ask {
    name: "report",
    loads: &[Load::ChangePlan { begins: false }],
    news: None,
    run: run::report,
}];
