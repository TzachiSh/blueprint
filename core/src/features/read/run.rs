//! What it does: contract/messages.md, "The asks" and "Rules".

use crate::{
    No,
    entities::plan::Plan,
    features::{Loaded, Plans, Who, gives},
};
use blueprint_contract::{
    FORM,
    asks::{
        Capability, ListGives, PartGives, ReadGives, TodoGives, TodoGivesResultItem, Unreadable,
    },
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

/// The whole plan, or with `part` that one.
pub fn read(got: &mut Loaded, args: &Value, who: &Who) -> Out {
    let (form, waits, agents) = (got.form, got.parts.on.setup, got.agents);
    let plan = got.plan()?;
    let agent = agents.is(who.project.unwrap_or_default(), plan.has());
    if let Some(part) = args["part"].as_str() {
        let result = plan.part(who.project.unwrap_or_default(), part, form)?;
        return gives(PartGives { result, agent });
    }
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

/// For an agent only what its window can do, and which of its plans are over. A wait that ended for anything else would
/// begin again at once, and whoever looked in between would see that nobody waits. For everybody else each change.
pub fn news(got: &Loaded, who: &Who) -> Value {
    if !who.can.contains(&Capability::Write) {
        return json!(got.plans.mark);
    }
    let mine = got.plans.all.iter().filter(|plan| plan.has() == who.window);
    let news = mine.map(|plan| {
        let work = plan.work_for(who.can, who.window, got.parts.on.setup);
        (plan.id(), plan.is_over(), work)
    });
    let news = news.filter(|(_, is_over, work)| *is_over || !work.is_empty());
    json!(news.collect::<Vec<_>>())
}

fn unreadable(plans: &Plans) -> Option<Unreadable> {
    let names = &plans.unreadable;
    (!names.is_empty()).then(|| Unreadable(names.clone()))
}
