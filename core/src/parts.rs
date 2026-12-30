//! What can be turned off or replaced alone, to compare with and without it. Everything is on at first, but `small_decisions`.
//! The table of docs/architecture.md, "Parts to try", says what each one does.

use blueprint_contract::asks;

#[derive(Clone, Debug)]
pub struct Parts {
    /// Those that are on or off, as the contract names them and `list` gives them.
    pub on: asks::Parts,
    /// How an agent writes a plan and builds.
    pub guide: String,
}

impl Default for Parts {
    fn default() -> Self {
        Self {
            on: asks::Parts {
                review: true,
                noticed: true,
                setup: true,
                stop: true,
                rewrite: true,
                cause: true,
                stuck: true,
                small_decisions: false,
            },
            guide: blueprint_contract::GUIDE.into(),
        }
    }
}
