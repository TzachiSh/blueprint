//! What there is, what waits for whom, and how a plan is written.
//! Its in, its out and the capability that it needs are in contract/asks.schema.json.
//! Check: checks/tests/planning.rs

mod page;
mod run;

pub use page::Page;

use super::{Ask, Asks, Load};
use std::time::Duration;

pub const ASKS: Asks = &[
    Ask {
        name: "guide",
        loads: &[],
        news: None,
        limit: None,
        run: run::guide,
    },
    Ask {
        name: "list",
        loads: &[Load::Plans, Load::Lines],
        news: None,
        // The contract says 10 seconds, and the refusal has to be out by then.
        limit: Some(Duration::from_secs(9)),
        run: page::list,
    },
    Ask {
        name: "read",
        loads: &[Load::Plan],
        news: None,
        limit: None,
        run: run::read,
    },
    Ask {
        name: "todo",
        loads: &[Load::Plans],
        news: Some(run::news),
        limit: None,
        run: run::todo,
    },
];
