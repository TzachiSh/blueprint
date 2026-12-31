//! What the core needs from outside, and nothing on who gives it.
//! What a store has to pass is in docs/architecture.md, and checks/ tries it.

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
        records: Vec<(Place, u64, Value)>,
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
