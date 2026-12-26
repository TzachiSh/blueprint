//! What it does: contract/messages.md, "The asks" and "Rules".

use crate::{
    No,
    entities::plan::Plan,
    features::{Loaded, Who},
    no,
};
use serde_json::{Map, Value, json};

type Out = Result<Map<String, Value>, No>;

pub fn write(got: &mut Loaded, args: &Value, who: &Who) -> Out {
    let form = got.form;
    let plan = got.plan()?;
    plan.only_for(who.window)?;
    newest(plan, args)?;
    let set = args["set"].as_object().into_iter().flatten();
    let remove = args["remove"].as_array().into_iter().flatten();
    let mut places = 0;
    for (place, value) in set {
        plan.set(place, value, form)?;
        places += 1;
    }
    for place in remove.filter_map(Value::as_str) {
        plan.remove(place, form)?;
        places += 1;
    }
    if places == 0 {
        return no("args", "nothing to write", "set or remove");
    }
    let words = plan.written(form)?;
    Ok(Map::from_iter([
        ("rev".into(), json!(plan.rev)),
        ("words".into(), json!(words)),
    ]))
}

pub fn send(got: &mut Loaded, args: &Value, who: &Who) -> Out {
    let form = got.form;
    let plan = got.plan()?;
    plan.only_for(who.window)?;
    newest(plan, args)?;
    let new = plan.send(form)?;
    // The owner's lines come with `say`, so no number is open yet.
    if let Some(n) = args["handled"][0]["n"].as_u64() {
        return no("handled", format!("line {n} isn't open"), "todo");
    }
    let mut out = Map::from_iter([("stage".into(), json!(plan.stage()))]);
    if !new.is_empty() {
        out.insert("new".into(), json!(new));
    }
    Ok(out)
}

pub fn take(got: &mut Loaded, _: &Value, who: &Who) -> Out {
    got.plan()?.take(who.window);
    Ok(Map::new())
}

fn newest(plan: &Plan, args: &Value) -> Result<(), No> {
    if args["rev"].as_u64() == Some(plan.rev) {
        return Ok(());
    }
    let instead = match plan.rev {
        0 => "0, for a new plan",
        _ => "read it again",
    };
    no("rev", format!("the newest is {}", plan.rev), instead)
}
