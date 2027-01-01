//! Once, at the start: a plan that was saved without `wants` and `took` gets both. The next pull request takes this out.
//! In: the record of a plan. Out: how it is from now on, or nothing when it is so already.
//! Check: checks::the_plans_move in app/src/checks.rs

use super::{Form, Plan, Took};
use blueprint_contract::asks::SaidDid;
use serde_json::{Value, json};
use std::collections::BTreeMap;

/// One that couldn't be read before stays as it is, and is named as before. Nothing else of the record changes.
pub fn moved(record: &Value) -> Result<Option<Value>, String> {
    let form = Form::read()?;
    let Some(plan) = Plan::read(record, &form) else {
        return Ok(None);
    };
    // Where the record didn't say it, the last way that the agent did is the one that they took.
    let mut took = BTreeMap::new();
    let done = plan.lines.iter().filter(|x| x.chose.is_some());
    for line in done.filter(|x| x.said.did == Some(SaidDid::Done)) {
        let said = &line.said;
        let rev = said
            .handled_rev
            .ok_or_else(|| format!("line {} says `done` and no version", said.n))?;
        let way = Took {
            way: said.words.clone(),
            rev,
            ..Took::default()
        };
        took.insert(said.on.clone(), way);
    }
    took.extend(plan.took);
    let mut new = record.clone();
    new["wants"] = json!(plan.wants);
    new["took"] = json!(took);
    match new == *record {
        true => Ok(None),
        false if Plan::read(&new, &form).is_some() => Ok(Some(new)),
        false => Err("it can't be read afterwards".into()),
    }
}
