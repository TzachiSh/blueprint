//! What the core can do. One folder each, and one line here turns it on.

mod grant;
// answer, approve, read, report, search, things and write come with their tasks: each adds its `mod` here,
// a function for each of its asks, and its line in `ON`. Until then the gateway refuses their asks.

use crate::{No, entities::access::Table};
use serde_json::{Map, Value};

/// What an ask loads. The gateway reads this and knows no ask by name.
#[expect(
    dead_code,
    reason = "the features that load a plan or a project name them"
)]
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

/// What the gateway loaded for one ask. The function changes a record here, and the gateway saves it.
pub struct Loaded {
    /// The table of connections, when the ask loads it.
    pub access: Option<Table>,
}

/// Who asks: the connection, the project, and the time of this ask.
pub struct Who<'a> {
    pub name: &'a str,
    pub project: Option<&'a str>,
    pub at: u64,
}

/// Gets the records and the args, which fit the schema. Gives what stands beside `ok` in the answer.
pub type Run = fn(&mut Loaded, &Value, &Who) -> Result<Map<String, Value>, No>;

/// An ask by its name in the contract, what it loads, and the function that gets it. `guide` loads nothing.
pub struct Ask {
    pub name: &'static str,
    pub loads: &'static [Load],
    pub run: Run,
}

pub type Asks = &'static [Ask];

pub const ON: &[Asks] = &[grant::ASKS];
