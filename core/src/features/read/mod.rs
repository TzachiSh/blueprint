//! What there is, what waits for whom, and how a plan is written.
//! Its in, its out and the capability that it needs are in contract/asks.schema.json.
//! Check: checks/tests/planning.rs

mod run;

use super::{Ask, Asks, Load};

pub const ASKS: Asks = &[
    Ask {
        name: "guide",
        loads: &[],
        news: None,
        run: run::guide,
    },
    Ask {
        name: "list",
        loads: &[Load::Plans, Load::Access],
        news: None,
        run: run::list,
    },
    Ask {
        name: "read",
        loads: &[Load::Plan],
        news: None,
        run: run::read,
    },
    Ask {
        name: "todo",
        loads: &[Load::Plans],
        news: Some(run::news),
        run: run::todo,
    },
];
