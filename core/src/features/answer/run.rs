//! What it does: contract/messages.md, "The asks" and "Rules".

use crate::{
    No,
    features::{Loaded, Who},
    no,
};
use blueprint_contract::code;
use serde_json::{Map, Value, json};

/// One of eight forms. The schema lets only one of them through, so the field that is there says which.
pub fn say(got: &mut Loaded, args: &Value, who: &Who) -> Result<Map<String, Value>, No> {
    let parts = &got.parts.on;
    let plan = got.plan()?;
    let text = |field: &str| args[field].as_str();
    let on = text("on").unwrap_or_default();
    if let Some(saw) = text("saw") {
        plan.saw(on, saw)?;
    }
    let mut new = Map::new();
    if let Some(words) = text("words") {
        let n = match args["back"] == true {
            true => plan.want_back(on, words, &who.by)?,
            false => plan.words(on, words, &who.by),
        };
        new.insert("n".into(), json!(n));
    } else if let Some(sentence) = text("says") {
        on_only("says", parts.rewrite)?;
        new.insert("n".into(), json!(plan.rewrite(on, sentence, &who.by)?));
        new.insert("rev".into(), json!(plan.rev));
    } else if let Some(ready) = args["ready"].as_bool() {
        on_only("ready", parts.setup)?;
        plan.set_up(on, ready, text("saw").unwrap_or_default(), &who.by);
    } else if args["stop"] == true {
        on_only("stop", parts.stop)?;
        plan.stop(&who.by)?;
    } else if args["taken"] == true {
        plan.taken(on)?;
    } else {
        // They looked at a decision, and may have chosen a way.
        plan.looked(on, text("saw").unwrap_or_default(), &who.by);
        if let Some(way) = text("choose")
            && let Some(n) = plan.choose(on, way, &who.by)?
        {
            new.insert("n".into(), json!(n));
        }
    }
    Ok(new)
}

fn on_only(field: &str, on: bool) -> Result<(), No> {
    match on {
        true => Ok(()),
        false => no(code!("turned_off"), field, []),
    }
}
