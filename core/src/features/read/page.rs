//! One page of the list: which lines, in what order, and where the next one begins.

use crate::{
    No,
    entities::plan::Short,
    features::{Loaded, Who, gives, whole},
    mark::mark,
    no,
    ports::{After, Lined},
};
use blueprint_contract::{
    asks::{Capability, Line, ListGives, ListedUnreadable, ProjectsGives, Waits},
    code,
};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

/// So many lines when the ask doesn't say. The contract has the most.
const LINES: usize = 100;

/// The last line of a page. What waits comes first, and else it goes by project and plan.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
struct At {
    waits_not: bool,
    project: String,
    plan: String,
}

/// What an ask for a page wants. `of` is the mark of the ask, so that a token of another one is told.
pub struct Page {
    pub is_done: bool,
    size: usize,
    after: Option<At>,
    of: String,
}

impl Page {
    /// The args fit the schema by now.
    pub fn read(args: &Value, project: Option<&str>) -> Result<Self, No> {
        let is_done = args["done"] == true;
        let of = mark(&json!([project, is_done]));
        let after = match args["page_token"].as_str() {
            None => None,
            Some(token) => match untold(token) {
                Some((its, at)) if its == of => Some(at),
                _ => return no(code!("page_token_unknown"), "args/page_token", []),
            },
        };
        Ok(Self {
            is_done,
            size: whole(&args["page_size"]).map_or(LINES, |n| n as usize),
            after,
            of,
        })
    }

    /// Of the done ones the store gives only the page, and one more, by which it is known whether others follow.
    pub fn done_ones(&self) -> Option<(After, usize)> {
        let after = self.after.clone().map(|at| (at.project, at.plan));
        self.is_done.then_some((after, self.size + 1))
    }

    fn token(&self, last: &At) -> String {
        let text = json!([self.of, last]).to_string();
        text.bytes().map(|b| format!("{b:02x}")).collect()
    }
}

/// What stands in a token. Nothing when it isn't one.
fn untold(token: &str) -> Option<(String, At)> {
    let bytes = token.as_bytes().chunks(2).map(|two| {
        let two = std::str::from_utf8(two).ok()?;
        u8::from_str_radix(two, 16).ok()
    });
    let bytes: Option<Vec<u8>> = bytes.collect();
    serde_json::from_slice(&bytes?).ok()
}

/// A line with what waits there for whoever asks.
struct One {
    at: At,
    short: Option<Short>,
    waits: Option<Waits>,
}

pub fn list(got: &mut Loaded, args: &Value, who: &Who) -> Result<Map<String, Value>, No> {
    let page = Page::read(args, who.project)?;
    let (agents, parts) = (got.agents, got.parts.on);
    let lines = std::mem::take(&mut got.lines);
    let table = got.table()?;
    let read = |lines: Vec<Lined>| -> Vec<One> {
        let ones = lines.into_iter().map(|line| {
            let short = line.line.and_then(|line| Short::read(&line.short));
            let can = table.can(who.by.name, Some(&line.project));
            let waits = short.as_ref().and_then(|x| x.waits_for(can, parts.setup));
            let at = At {
                waits_not: waits.is_none(),
                project: line.project,
                plan: line.key,
            };
            One { at, short, waits }
        });
        ones.collect()
    };
    let open = read(lines.open);
    let waiting = open.iter().filter(|one| one.waits.is_some()).count() as u64;
    let mut ones = match page.is_done {
        // Nothing waits on them, and the store has them in this order.
        true => read(lines.done),
        false => open,
    };
    ones.sort_by(|a, b| a.at.cmp(&b.at));
    ones.retain(|one| page.after.as_ref().is_none_or(|after| one.at > *after));
    let more = ones.len() > page.size;
    ones.truncate(page.size);
    let last = ones.last().filter(|_| more);
    let next_page_token = last.map(|one| page.token(&one.at));
    let result = ones.into_iter().map(|one| {
        let At { project, plan, .. } = one.at;
        let named = who.project.is_none().then(|| project.clone());
        match one.short {
            Some(short) => {
                let agent = agents.is(&project, short.has());
                Line::from(short.listed(named, plan, agent, one.waits))
            }
            None => Line::from(ListedUnreadable {
                project: named,
                plan,
                unreadable: true,
            }),
        }
    });
    let result = result.collect();
    if who.project.is_some() {
        let mut can = who.can.to_vec();
        can.sort_by_key(|one: &Capability| one.to_string());
        return gives(ListGives {
            result,
            can,
            parts,
            waiting,
            next_page_token,
        });
    }
    let mut answer = gives(ProjectsGives {
        result,
        projects: Default::default(),
        parts,
        waiting,
        next_page_token,
    })?;
    // Also when there is none, so that the first page is known by it.
    if page.after.is_none() {
        let projects = table.projects(who.by.name);
        answer.insert("projects".into(), json!(projects));
    }
    Ok(answer)
}
