//! What can be turned off or replaced alone, to compare with and without it. Everything is on at first.
//! The table of docs/architecture.md, "Parts to try", says what each one does.

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Parts {
    /// Another agent reviews each step before the next one.
    pub review: bool,
    /// At the end an agent looks for what nobody agreed on.
    pub noticed: bool,
    /// The owner takes what the agent settled alone with one press.
    pub small: bool,
    /// How an agent writes a plan and builds.
    pub guide: String,
}

impl Default for Parts {
    fn default() -> Self {
        Self {
            review: true,
            noticed: true,
            small: true,
            guide: blueprint_contract::GUIDE.into(),
        }
    }
}
