//! What can be turned off or replaced alone, to compare with and without it. Everything is on at first, but `small_decisions`.
//! The table of docs/architecture.md, "Parts to try", says what each one does.

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Parts {
    /// Another agent reviews each step before the next one.
    pub review: bool,
    /// At the end an agent looks for what nobody agreed on.
    pub noticed: bool,
    /// The build waits until the owner set up what only they can.
    pub setup: bool,
    /// The owner stops a build with one press.
    pub stop: bool,
    /// The owner writes a line of the contract themselves.
    pub rewrite: bool,
    /// A step that came back is built again only with its cause.
    pub cause: bool,
    /// The page leads the owner through the small decisions too, and not only through the large and the lasting ones.
    pub small_decisions: bool,
    /// How an agent writes a plan and builds.
    pub guide: String,
}

impl Default for Parts {
    fn default() -> Self {
        Self {
            review: true,
            noticed: true,
            setup: true,
            stop: true,
            rewrite: true,
            cause: true,
            small_decisions: false,
            guide: blueprint_contract::GUIDE.into(),
        }
    }
}
