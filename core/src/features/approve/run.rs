//! What it does: contract/messages.md, "The asks" and "Rules".

use crate::{
    No,
    features::{Loaded, Who},
};
use serde_json::{Map, Value, json};

type Out = Result<Map<String, Value>, No>;

pub fn approve(got: &mut Loaded, args: &Value, who: &Who) -> Out {
    let plan = got.plan()?;
    plan.approve(args["saw"].as_str().unwrap_or_default(), &who.press())?;
    Ok(Map::from_iter([("rev".into(), json!(plan.rev))]))
}

pub fn drop(got: &mut Loaded, _: &Value, who: &Who) -> Out {
    got.plan()?.drop(&who.press());
    Ok(Map::new())
}
