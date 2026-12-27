//! What it does: contract/messages.md, "Who may do what" and "The asks".

use crate::{
    No,
    entities::access::Changed,
    features::{Loaded, Who},
    no,
};
use blueprint_contract::asks::{Capability, Press};
use serde_json::{Map, Value, json};

type Out = Result<Map<String, Value>, No>;

pub fn grant(got: &mut Loaded, args: &Value, who: &Who) -> Out {
    let (table, project) = (got.table()?, project(who)?);
    let to = args["to"].as_str().unwrap_or_default();
    let can = list(&args["can"])?.unwrap_or_default();
    let now = table.give(project, to, &can, args["key"].as_str(), when(who))?;
    Ok(Map::from_iter([("can".into(), json!(now))]))
}

pub fn revoke(got: &mut Loaded, args: &Value, who: &Who) -> Out {
    let (table, project) = (got.table()?, project(who)?);
    let from = args["from"].as_str().unwrap_or_default();
    let can = list(&args["can"])?;
    let now = table.take_back(project, from, can.as_deref(), when(who))?;
    Ok(Map::from_iter([("can".into(), json!(now))]))
}

pub fn connections(got: &mut Loaded, _: &Value, _: &Who) -> Out {
    let all = got.table()?.connections();
    Ok(Map::from_iter([("result".into(), json!(all))]))
}

fn when(who: &Who) -> Changed {
    let Press { by, at } = who.by.press();
    Changed { by, at }
}

/// The schema asks for a project where this is used.
fn project<'a>(who: &Who<'a>) -> Result<&'a str, No> {
    match who.project {
        Some(project) => Ok(project),
        None => no("project", "which project", "list, without a project"),
    }
}

/// The capabilities that the args name, when they name any.
fn list(can: &Value) -> Result<Option<Vec<Capability>>, No> {
    if can.is_null() {
        return Ok(None);
    }
    match serde_json::from_value(can.clone()) {
        Ok(can) => Ok(Some(can)),
        Err(_) => no("can", "nobody knows one of these", "connections"),
    }
}
