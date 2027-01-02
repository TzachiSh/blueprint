//! The owner approves exactly what is on the screen, or drops the plan.
//! Its in, its out and the capability that it needs are in contract/asks.schema.json.
//! Check: checks/tests/answering.rs

mod run;

use super::{Ask, Asks, Load};

pub const ASKS: Asks = &[
    Ask {
        name: "approve",
        loads: &[Load::ChangePlan { begins: false }],
        news: None,
        limit: None,
        run: run::approve,
    },
    Ask {
        name: "drop",
        loads: &[Load::ChangePlan { begins: false }],
        news: None,
        limit: None,
        run: run::drop,
    },
];
