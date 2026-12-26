//! What there is, what waits for whom, and how a plan is written.
//! Its in, its out and the capability that it needs are in contract/asks.schema.json.
//! Check: checks/src/lib.rs

mod run;

use super::{Asks, Load};

pub const ASKS: Asks = &[
    ("guide", &[]),
    ("list", &[Load::Plans { waits: false }, Load::Project]),
    ("read", &[Load::Plan, Load::Project]),
    ("todo", &[Load::Plans { waits: true }, Load::Project]),
];
