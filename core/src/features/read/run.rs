//! What it does: contract/messages.md, "The asks" and "Rules".

use crate::{
    No,
    entities::plan::Plan,
    features::{Loaded, Plans, Who, gives},
};
use blueprint_contract::{
    FORM,
    asks::{ListGives, ReadGives, TodoGives, TodoGivesResultItem, Unreadable},
};
use serde_json::{Map, Value, json};

type Out = Result<Map<String, Value>, No>;

/// The guide up to its notes for whoever changes it, and under it the form.
pub fn guide(got: &mut Loaded, _: &Value, _: &Who) -> Out {
    let guide = got.parts.guide.split("<!--").next().unwrap_or_default();
    let (guide, how, form) = (guide.trim_end(), FORM.trim_end(), got.form.text());
    let text = format!("{guide}\n\n{how}\n\n```\n{form}\n```\n");
    Ok(Map::from_iter([("text".into(), json!(text))]))
}

/// The plans of a project. Without one, the projects that this connection sees.
pub fn list(got: &mut Loaded, _: &Value, who: &Who) -> Out {
    if who.project.is_none() {
        let projects = got.table()?.projects(who.by.name);
        return Ok(Map::from_iter([("projects".into(), json!(projects))]));
    }
    let agents = got.agents;
    let there = |plan: &Plan| agents.is(who.project.unwrap_or_default(), plan.has());
    let mut can = who.can.to_vec();
    can.sort_by_key(|one| one.to_string());
    gives(ListGives {
        result: got
            .plans
            .all
            .iter()
            .map(|plan| plan.listed(there(plan)))
            .collect(),
        can,
        parts: got.parts.on,
        unreadable: unreadable(&got.plans),
    })
}

pub fn read(got: &mut Loaded, _: &Value, who: &Who) -> Out {
    let (form, waits, agents) = (got.form, got.parts.on.setup, got.agents);
    let plan = got.plan()?;
    let agent = agents.is(who.project.unwrap_or_default(), plan.has());
    let result = plan.screen(form, waits);
    gives(ReadGives { result, agent })
}

pub fn todo(got: &mut Loaded, _: &Value, who: &Who) -> Out {
    let plans = &got.plans;
    let open = plans.all.iter().map(|plan| TodoGivesResultItem {
        plan: plan.id().into(),
        what: plan.open_for(who.can, who.window, got.parts.on.setup),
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
