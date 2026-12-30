//! What there is, what waits for whom, and how a plan is written.
//! Its in, its out and the capability that it needs are in contract/asks.schema.json.
//! Check: checks/tests/planning.rs

mod run;

use super::{Ask, Asks, Load};

pub const ASKS: Asks = &[
    Ask {
        name: "guide",
        loads: &[],
        run: run::guide,
    },
    Ask {
        name: "list",
        loads: &[Load::Plans { waits: false }, Load::Access],
        run: run::list,
    },
    Ask {
        name: "read",
        loads: &[Load::Plan],
        run: run::read,
    },
    Ask {
        name: "todo",
        loads: &[Load::Plans { waits: true }, Load::Each],
        run: run::todo,
    },
];
