//! The owner answers, or says something in their own words.
//! Its in, its out and the capability that it needs are in contract/asks.schema.json.
//! Check: checks/tests/answering.rs

mod run;

use super::{Ask, Asks, Load};

pub const ASKS: Asks = &[Ask {
    name: "say",
    loads: &[Load::ChangePlan { begins: false }],
    news: None,
    limit: None,
    run: run::say,
}];
