//! What it does: contract/messages.md, "The asks" and "Rules".

use crate::{
    No,
    features::{Loaded, Plans, Who, gives},
};
use blueprint_contract::asks::{
    ListGives, Parts, ReadGives, TodoGives, TodoGivesResultItem, Unreadable,
};
use serde_json::{Map, Value, json};

type Out = Result<Map<String, Value>, No>;

const FORM: &str = "\
## The form
`write` takes `rev`, 0 for a new plan and else the newest, and `set`: one object with any of these places. \
A place that you name is written whole, and the others stay. `remove` is a list of places. \
The id of a new plan and every key are yours to choose, of a-z, 0-9 and `-`. With `?` only when it is needed. \
`step` and `depends_on` name the key of a step, and `uses` the keys of other things. \
`settles` names the lines of the contract that say what you decided.";

/// The guide up to its notes for whoever changes it, and under it the form.
pub fn guide(got: &mut Loaded, _: &Value, _: &Who) -> Out {
    let guide = got.parts.guide.split("<!--").next().unwrap_or_default();
    let (guide, form) = (guide.trim_end(), got.form.text());
    let text = format!("{guide}\n\n{FORM}\n\n```\n{form}\n```\n");
    Ok(Map::from_iter([("text".into(), json!(text))]))
}

/// The plans of a project. Without one, the projects that this connection sees.
pub fn list(got: &mut Loaded, _: &Value, who: &Who) -> Out {
    if who.project.is_none() {
        let projects = got.table()?.projects(who.name);
        return Ok(Map::from_iter([("projects".into(), json!(projects))]));
    }
    let mut can = who.can.to_vec();
    can.sort_by_key(|one| one.to_string());
    gives(ListGives {
        result: got.plans.all.iter().map(|plan| plan.listed()).collect(),
        can,
        parts: Parts {
            review: got.parts.review,
            noticed: got.parts.noticed,
            setup: got.parts.setup,
            stop: got.parts.stop,
            rewrite: got.parts.rewrite,
            small_decisions: got.parts.small_decisions,
        },
        unreadable: unreadable(&got.plans),
    })
}

pub fn read(got: &mut Loaded, _: &Value, _: &Who) -> Out {
    let result = got.plan()?.screen();
    gives(ReadGives { result })
}

pub fn todo(got: &mut Loaded, _: &Value, who: &Who) -> Out {
    let plans = &got.plans;
    let open = plans.all.iter().map(|plan| TodoGivesResultItem {
        plan: plan.id().into(),
        what: plan.open_for(who.can, who.window),
    });
    let stages = plans.all.iter();
    gives(TodoGives {
        result: open.filter(|one| !one.what.is_empty()).collect(),
        stages: stages.map(|p| (p.id().into(), p.stage())).collect(),
        mark: plans.mark.clone(),
        unreadable: unreadable(plans),
    })
}

fn unreadable(plans: &Plans) -> Option<Unreadable> {
    let names = &plans.unreadable;
    (!names.is_empty()).then(|| Unreadable(names.clone()))
}
