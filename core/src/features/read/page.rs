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

/// What stands in a token. `of` is the mark of the ask, so that a token of another one is told. `waits` is the mark of
/// which plans waited at the first page.
#[derive(Clone, Serialize, Deserialize)]
struct Token {
    of: String,
    waits: String,
    after: At,
}

/// What an ask for a page wants.
pub struct Page {
    pub is_done: bool,
    size: usize,
    of: String,
    from: Option<Token>,
}

impl Page {
    /// The args fit the schema by now.
    pub fn read(args: &Value, project: Option<&str>) -> Result<Self, No> {
        let is_done = args["done"] == true;
        let of = mark(&json!([project, is_done]));
        let from = match args["page_token"].as_str() {
            None => None,
            Some(token) => match untold(token) {
                Some(token) if token.of == of => Some(token),
                _ => return no(code!("page_token_unknown"), "args/page_token", []),
            },
        };
        Ok(Self {
            is_done,
            size: whole(&args["page_size"]).map_or(LINES, |n| n as usize),
            of,
            from,
        })
    }

    /// Of the done ones the store gives only the page, and one more, by which it is known whether others follow.
    pub fn done_ones(&self) -> Option<(After, usize)> {
        let after = self
            .from
            .clone()
            .map(|from| (from.after.project, from.after.plan));
        self.is_done.then_some((after, self.size + 1))
    }

    /// Whether other plans wait than at the first page. One that began to stands on a page that was given already, and
    /// how many wait doesn't tell it when another one stopped. Among the done ones nothing waits.
    fn starts_again(&self, waits: &str) -> bool {
        let from = self.from.as_ref().filter(|_| !self.is_done);
        from.is_some_and(|from| from.waits != waits)
    }

    fn token(&self, waits: &str, last: &At) -> String {
        let first = self.from.as_ref().map_or(waits, |from| &from.waits);
        let token = json!(Token {
            of: self.of.clone(),
            waits: first.into(),
            after: last.clone(),
        });
        let text = token.to_string();
        text.bytes().map(|b| format!("{b:02x}")).collect()
    }
}

/// What stands in a token. Nothing when it isn't one.
fn untold(token: &str) -> Option<Token> {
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
            let short = Short::read(&line.line.short);
            let can = table.can(who.by.name, Some(&line.project));
            let waits = short.as_ref().map(|x| x.waits_for(can, parts.setup));
            let waits = waits.and_then(|all| all.into_iter().next());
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
    let mut waiting: Vec<&At> = open.iter().map(|one| &one.at).collect();
    waiting.retain(|at| !at.waits_not);
    waiting.sort();
    let (waits, waiting) = (mark(&json!(waiting)), waiting.len() as u64);
    let mut ones = match page.is_done {
        // Nothing waits on them, and the store has them in this order.
        true => read(lines.done),
        false => open,
    };
    ones.sort_by(|a, b| a.at.cmp(&b.at));
    ones.retain(|one| page.from.as_ref().is_none_or(|from| one.at > from.after));
    let more = ones.len() > page.size;
    ones.truncate(page.size);
    let last = ones.last().filter(|_| more);
    let next_page_token = last.map(|one| page.token(&waits, &one.at));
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
    let start_again = page.starts_again(&waits).then_some(true);
    if who.project.is_some() {
        let mut can = who.can.to_vec();
        can.sort_by_key(|one: &Capability| one.to_string());
        return gives(ListGives {
            result,
            can,
            parts,
            waiting,
            start_again,
            next_page_token,
        });
    }
    let mut answer = gives(ProjectsGives {
        result,
        projects: Default::default(),
        parts,
        waiting,
        start_again,
        next_page_token,
    })?;
    // Also when there is none, so that the first page is known by it.
    if page.from.is_none() {
        let projects = table.projects(who.by.name);
        answer.insert("projects".into(), json!(projects));
    }
    Ok(answer)
}
