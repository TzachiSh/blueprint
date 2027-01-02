//! The agent writes, sends and takes a plan.
//! Its in, its out and the capability that it needs are in contract/asks.schema.json.
//! Check: checks/tests/planning.rs

mod run;

use super::{Ask, Asks, Load};

pub const ASKS: Asks = &[
    Ask {
        name: "write",
        loads: &[Load::ChangePlan { begins: true }],
        news: None,
        limit: None,
        run: run::write,
    },
    Ask {
        name: "send",
        loads: &[Load::ChangePlan { begins: false }],
        news: None,
        limit: None,
        run: run::send,
    },
    Ask {
        name: "take",
        loads: &[Load::ChangePlan { begins: false }],
        news: None,
        limit: None,
        run: run::take,
    },
];
