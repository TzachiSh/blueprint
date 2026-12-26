//! The owner gives capabilities and takes them back.
//! Its in, its out and the capability that it needs are in contract/asks.schema.json.
//! Check: checks/src/lib.rs

mod run;

use super::{Asks, Load};

pub const ASKS: Asks = &[
    ("grant", &[Load::ChangeAccess]),
    ("revoke", &[Load::ChangeAccess]),
    ("connections", &[Load::Access]),
];
