//! What it does: contract/messages.md, "The asks" and "Rules".

use crate::{
    No,
    entities::plan::Plan,
    features::{Loaded, Plans, Who, gives},
};
use blueprint_contract::{
    FORM,
    asks::{Capability, ListGives, ReadGives, TodoGives, TodoGivesResultItem, Unreadable},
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
    let project = who.project.unwrap_or_default();
    gives(lines(got, project, who.can, &got.plans))
}

fn lines(got: &Loaded, project: &str, can: &[Capability], plans: &Plans) -> ListGives {
    let there = |plan: &Plan| got.agents.is(project, plan.has());
    let mut can = can.to_vec();
    can.sort_by_key(|one| one.to_string());
    let all = plans.all.iter();
    ListGives {
        result: all.map(|plan| plan.listed(there(plan))).collect(),
        can,
        parts: got.parts.on,
        unreadable: unreadable(plans),
    }
}

pub fn read(got: &mut Loaded, _: &Value, who: &Who) -> Out {
    let (form, waits, agents) = (got.form, got.parts.on.setup, got.agents);
    let plan = got.plan()?;
    let agent = agents.is(who.project.unwrap_or_default(), plan.has());
    let result = plan.screen(form, waits);
    gives(ReadGives { result, agent })
}

/// What waits for this window in a project. Without one, that and the plans of each project, from the same moment.
pub fn todo(got: &mut Loaded, _: &Value, who: &Who) -> Out {
    if who.project.is_some() {
        return gives(turns(got, who.window, who.can, &got.plans));
    }
    let each = got.each.iter().map(|one| {
        let gives = match &one.plans {
            Ok(plans) => json!({
                "list": lines(got, &one.project, &one.can, plans),
                "todo": turns(got, who.window, &one.can, plans),
            }),
            Err(why) => json!({ "why": why }),
        };
        (one.project.clone(), gives)
    });
    let each: Map<String, Value> = each.collect();
    Ok(Map::from_iter([("projects".into(), each.into())]))
}

fn turns(got: &Loaded, window: &str, can: &[Capability], plans: &Plans) -> TodoGives {
    let open = plans.all.iter().map(|plan| TodoGivesResultItem {
        plan: plan.id().into(),
        what: plan.open_for(can, window, got.parts.on.setup),
    });
    let stages = plans.all.iter();
    TodoGives {
        result: open.filter(|one| !one.what.is_empty()).collect(),
        stages: stages.map(|p| (p.id().into(), p.stage())).collect(),
        mark: plans.mark.clone(),
        unreadable: unreadable(plans),
    }
}

fn unreadable(plans: &Plans) -> Option<Unreadable> {
    let names = &plans.unreadable;
    (!names.is_empty()).then(|| Unreadable(names.clone()))
}
