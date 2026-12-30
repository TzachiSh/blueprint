//! What it does: contract/messages.md, "Reports" and "Rules".

use crate::{
    No,
    entities::plan::{Report, Rules},
    features::{Loaded, Who, broken, whole},
    no,
};
use blueprint_contract::code;
use serde_json::{Map, Value};

/// One of several forms. What was tried and noticed at the end, and bugs, come with #10.
pub fn report(got: &mut Loaded, args: &Value, who: &Who) -> Result<Map<String, Value>, No> {
    let text = |field: &str| args[field].as_str();
    let Some(step) = text("step") else {
        return no(code!("not_built_yet"), "do", []);
    };
    let Ok(state) = serde_json::from_value(args["state"].clone()) else {
        return broken();
    };
    let handled = args["handled"].as_array().into_iter().flatten();
    let one = Report {
        rev: whole(&args["rev"]),
        step,
        state,
        text: text("text").unwrap_or_default(),
        cause: text("cause"),
        change: text("change"),
        handled: handled.filter_map(whole).collect(),
    };
    let on = &got.parts.on;
    let rules = Rules {
        setup: on.setup,
        cause: on.cause,
    };
    let plan = got.plan()?;
    plan.only_for(who.window)?;
    plan.report(one, &rules, who.window, &who.by)?;
    Ok(Map::new())
}
