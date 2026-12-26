//! What the core can do. One folder each, and one line here turns it on.

mod answer;
mod approve;
mod grant;
mod read;
mod report;
mod search;
mod things;
mod write;

/// What an ask loads. The gateway reads this and knows no ask by name.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Load {
    /// This plan, to read.
    Plan,
    /// This plan, to change. `begins`: also one that isn't there yet.
    ChangePlan { begins: bool },
    /// All plans of the project. `waits`: until one of them changes.
    Plans { waits: bool },
    /// What is known about the project, to read.
    Project,
    /// What is known about the project, to change. It is saved together with the plan.
    ChangeProject,
    /// Who is connected, to read.
    Access,
    /// Who is connected, to change.
    ChangeAccess,
}

/// The name of an ask, as in the contract, and what it loads. `guide` loads nothing.
pub type Asks = &'static [(&'static str, &'static [Load])];

#[expect(dead_code, reason = "the gateway uses it in the first version")]
pub const ON: &[Asks] = &[
    read::ASKS,
    things::ASKS,
    search::ASKS,
    write::ASKS,
    answer::ASKS,
    approve::ASKS,
    report::ASKS,
    grant::ASKS,
];
