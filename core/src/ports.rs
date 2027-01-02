//! What the core needs from outside, and nothing on who gives it.
//! What a store has to pass is in docs/architecture.md, and checks/ tries it.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{fmt, future::Future};

/// Where a record stands. `kind` is `plan`, `project` or `access`.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Place {
    pub kind: &'static str,
    pub project: String,
    pub key: String,
}

/// One version of a record. `value` is empty when it is there and can't be read.
#[derive(Clone, Debug)]
pub struct Version {
    pub n: u64,
    pub value: Option<Value>,
}

/// What a save writes at a place, on top of the version `on`.
#[derive(Clone, Debug)]
pub struct Record {
    pub place: Place,
    pub on: u64,
    pub value: Value,
    /// Only a plan has one.
    pub line: Option<Line>,
}

impl From<(Place, u64, Value)> for Record {
    fn from((place, on, value): (Place, u64, Value)) -> Self {
        Self {
            place,
            on,
            value,
            line: None,
        }
    }
}

/// A plan in short, for the list. The core makes it, and a store only keeps it beside the plan.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Line {
    /// Whether it is in the list without `done`.
    pub is_open: bool,
    pub short: Value,
    /// Another one when a later Blueprint makes it otherwise.
    pub made_by: String,
}

/// The line of a plan.
#[derive(Clone, Debug, PartialEq)]
pub struct Lined {
    pub project: String,
    pub key: String,
    pub line: Line,
}

/// The project and the plan of the last line that somebody has already.
pub type After = Option<(String, String)>;

/// Which lines of these projects.
#[derive(Clone, Debug)]
pub enum Which {
    /// All that are open, in no order.
    Open,
    /// So many of the others at most, by project and plan.
    Done { after: After, most: usize },
}

/// An ask that was done, so that the same one again gets the same answer.
#[derive(Clone, Debug)]
pub struct Done {
    pub who: String,
    pub id: String,
    pub mark: String,
    pub answer: Value,
}

#[derive(Debug)]
pub enum Refused {
    /// Somebody saved before you. Load again.
    First,
    /// This id was done. Here it is.
    Known(Box<Done>),
    /// Busy, full or away. Nothing was saved.
    Busy(String),
    /// It may have been saved. It broke, and then the same id tells, or the answer of this id can't be read any more.
    Unknown(String),
}

/// For whoever runs Blueprint. An ask gets no more than that it is away.
impl fmt::Display for Refused {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            Self::First => f.write_str("somebody saved at the same time"),
            Self::Known(_) => f.write_str("it was done already"),
            Self::Busy(says) | Self::Unknown(says) => f.write_str(says),
        }
    }
}

pub trait Store: Send + Sync + 'static {
    /// All of them or none, each on top of the version that it names.
    fn add(
        &self,
        done: Done,
        records: Vec<Record>,
    ) -> impl Future<Output = Result<(), Refused>> + Send;
    /// The newest, or the one numbered `at`.
    fn get(
        &self,
        place: &Place,
        at: Option<u64>,
    ) -> impl Future<Output = Result<Option<Version>, Refused>> + Send;
    /// The newest of each record of one kind in one project.
    fn list(
        &self,
        kind: &'static str,
        project: &str,
    ) -> impl Future<Output = Result<Vec<(String, Version)>, Refused>> + Send;
    /// Only the number of each version that `list` gives, without reading a record.
    fn numbers(
        &self,
        kind: &'static str,
        project: &str,
    ) -> impl Future<Output = Result<Vec<(String, u64)>, Refused>> + Send;
    /// The lines of the plans in these projects, from one moment. Reads no plan. One without a line isn't given.
    fn lines(
        &self,
        projects: &[String],
        which: Which,
    ) -> impl Future<Output = Result<Vec<Lined>, Refused>> + Send;
    /// The next plans, of all projects by project and name, that have no line made by this or one that broke, and so many at most.
    fn unlined(
        &self,
        made_by: &str,
        after: After,
        most: usize,
    ) -> impl Future<Output = Result<Vec<(Place, Version)>, Refused>> + Send;
    /// Lines for plans that are there, each made from the version that it names: all of these or none. It makes no new
    /// version of a plan. One that has another version by now keeps its line, because that was saved with it. That holds
    /// among Blueprints with this code: one of before the lines saves a plan and leaves its line as it was.
    fn line(
        &self,
        lines: Vec<(Place, u64, Line)>,
    ) -> impl Future<Output = Result<(), Refused>> + Send;
    fn find(
        &self,
        who: &str,
        id: &str,
    ) -> impl Future<Output = Result<Option<Done>, Refused>> + Send;
}

pub trait Events: Send + Sync + 'static {
    /// "Look again". After the save. It may get lost, and never fails an ask.
    fn tell(&self, project: &str, plan: Option<&str>) -> impl Future<Output = ()> + Send;
}
