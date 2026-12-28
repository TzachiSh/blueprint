//! What it does: contract/messages.md, "The asks" and "Rules".

use crate::{
    No,
    entities::plan::{Handled, Plan},
    features::{Loaded, Who, whole},
    no,
};
use blueprint_contract::asks::SaidDid;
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
    let mut wrong = Vec::new();
    for (place, value) in set {
        wrong.extend(plan.set(place, value, form).err());
        places += 1;
    }
    for place in remove.filter_map(Value::as_str) {
        wrong.extend(plan.remove(place, form).err());
        places += 1;
    }
    if places == 0 {
        return no("args", "nothing to write", "set or remove");
    }
    let words = plan.written(wrong, form)?;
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
    let handled = args["handled"].as_array().into_iter().flatten();
    let handled = handled.map(|one| {
        let (Some(n), Some(how)) = (whole(&one["n"]), one["how"].as_str()) else {
            return no("handled", "one of them has no number", "todo");
        };
        let done = one["did"] == json!(SaidDid::Done);
        Ok(Handled { n, done, how })
    });
    let handled: Vec<Handled> = handled.collect::<Result<_, No>>()?;
    let before = plan.rev;
    let new = plan.send(&handled, form, &who.by)?;
    let mut out = Map::from_iter([("stage".into(), json!(plan.stage()))]);
    if plan.rev != before {
        out.insert("rev".into(), json!(plan.rev));
    }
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
    if whole(&args["rev"]) == Some(plan.rev) {
        return Ok(());
    }
    let instead = match plan.rev {
        0 => "0, for a new plan",
        _ => "read it again",
    };
    no("rev", format!("the newest is {}", plan.rev), instead)
}
