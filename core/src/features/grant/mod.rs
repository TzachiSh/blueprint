//! The owner gives capabilities and takes them back.
//! Its in, its out and the capability that it needs are in contract/asks.schema.json.
//! Check: checks/tests/way_in.rs

mod run;

use super::{Ask, Asks, Load};

pub const ASKS: Asks = &[
    Ask {
        name: "grant",
        loads: &[Load::ChangeAccess],
        news: None,
        limit: None,
        run: run::grant,
    },
    Ask {
        name: "revoke",
        loads: &[Load::ChangeAccess],
        news: None,
        limit: None,
        run: run::revoke,
    },
    Ask {
        name: "connections",
        loads: &[Load::Access],
        news: None,
        limit: None,
        run: run::connections,
    },
];
