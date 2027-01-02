//! What the core can do. One folder each, and one line here turns it on.

mod answer;
mod approve;
mod grant;
mod read;
pub use read::Page;
mod write;
// report, search and things come with their tasks, #10 to #12: each adds its folder and its `mod` here,
// a function for each of its asks, and its line in `ON`. Until then the gateway refuses their asks.

use crate::{
    No, Parts,
    agents::Agents,
    clock::By,
    entities::{
        access::Table,
        plan::{Form, Plan},
    },
    no,
    ports::Lined,
};
use blueprint_contract::{asks::Capability, code};
use serde::Serialize;
use serde_json::{Map, Value};
use std::time::Duration;

/// What an ask loads. The gateway reads this and knows no ask by name.
#[expect(dead_code, reason = "the features that load a project name them")]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Load {
    /// This plan, to read.
    Plan,
    /// This plan, to change. `begins`: also one that isn't there yet.
    ChangePlan { begins: bool },
    /// All plans of the project.
    Plans,
    /// The lines of the list: of the project, or of all that this connection may read.
    Lines,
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
pub struct Loaded<'a> {
    pub form: &'a Form,
    pub parts: &'a Parts,
    /// Who of the agents is there.
    pub agents: &'a Agents,
    /// The table of connections, when the ask loads it.
    pub access: Option<Table>,
    /// The plan that the ask names, when the ask loads it.
    pub plan: Option<Plan>,
    /// All plans of the project, when the ask loads them.
    pub plans: Plans,
    /// The lines of the list, when the ask loads them.
    pub lines: Lines,
}

#[derive(Default)]
pub struct Lines {
    pub open: Vec<Lined>,
    /// Only for an ask for the done ones.
    pub done: Vec<Lined>,
}

/// The plans of a project, by their id.
#[derive(Default)]
pub struct Plans {
    pub all: Vec<Plan>,
    /// Those that are there and can't be read.
    pub unreadable: Vec<String>,
    /// Another one after every change of any of them.
    pub mark: String,
}

impl Loaded<'_> {
    /// The gateway loads the table for an ask that names it.
    pub fn table(&mut self) -> Result<&mut Table, No> {
        self.access.as_mut().map_or_else(broken, Ok)
    }

    /// The gateway loads the plan for an ask that names it.
    pub fn plan(&mut self) -> Result<&mut Plan, No> {
        self.plan.as_mut().map_or_else(broken, Ok)
    }
}

/// Who asks: the connection, its window, the project, and what it may do there.
pub struct Who<'a> {
    pub by: By<'a>,
    pub window: &'a str,
    pub can: &'a [Capability],
    pub project: Option<&'a str>,
}

/// What ends a wait, once it is another one than when the wait began.
pub type News = fn(&Loaded, &Who) -> Value;

/// Gets the records and the args, which fit the schema. Gives what stands beside `ok` in the answer.
pub type Run = fn(&mut Loaded, &Value, &Who) -> Result<Map<String, Value>, No>;

/// An ask by its name in the contract, what it loads, and the function that gets it. `guide` loads nothing.
pub struct Ask {
    pub name: &'static str,
    pub loads: &'static [Load],
    /// For an ask that waits.
    pub news: Option<News>,
    /// So long it may take in all. Then it is refused. Only for one that changes nothing.
    pub limit: Option<Duration>,
    pub run: Run,
}

pub type Asks = &'static [Ask];

pub const ON: &[Asks] = &[
    answer::ASKS,
    approve::ASKS,
    grant::ASKS,
    read::ASKS,
    write::ASKS,
];

/// A whole number, also one that is written as `1.0`. For the schema both are the same.
pub fn whole(number: &Value) -> Option<u64> {
    let float = number.as_f64().filter(|n| n.fract() == 0.0 && *n >= 0.0);
    number.as_u64().or_else(|| float.map(|n| n as u64))
}

/// An answer by its type in the contract.
fn gives(answer: impl Serialize) -> Result<Map<String, Value>, No> {
    match serde_json::to_value(answer) {
        Ok(Value::Object(answer)) => Ok(answer),
        _ => broken(),
    }
}

fn broken<T>() -> Result<T, No> {
    no(code!("broke"), "blueprint", [])
}
