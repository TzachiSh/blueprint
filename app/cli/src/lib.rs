//! What the agent and the owner type. It speaks only through the sdk.
//! In: words in a terminal. Out: text for an agent, or with `--json` the answer as it is, on standard output, and an
//! exit code that isn't 0 for a refusal.
//! Check: scripts/up.sh

mod add;
mod asks;
mod text;

pub use add::{Folder, add, at_a_terminal};

use anyhow::Context;
use asks::OneAsk;
use blueprint_sdk::{
    Client, Failed, changes,
    contract::{HELLO, asks::Capability, code},
    knows_only_itself,
};
use clap::{ArgMatches, FromArgMatches, Subcommand};
use serde_json::{Map, Value, json};
use std::{
    collections::{BTreeMap, BTreeSet},
    io::{Read, Write},
};
use tokio::time::{Duration, Instant, sleep};

/// What the page and the CLI may do. Whoever writes doesn't decide.
const PAGE_MAY: &[Capability] = &[
    Capability::Read,
    Capability::Search,
    Capability::Answer,
    Capability::Approve,
];
const CLI_MAY: &[Capability] = &[Capability::Read, Capability::Search, Capability::Write];

pub enum Command {
    Fixed(Fixed),
    /// One of the contract.
    One(OneAsk),
}

#[derive(Subcommand)]
pub enum Fixed {
    /// Which parts are up
    Health,
    /// Send one ask, whole, as contract/messages.md has it
    Ask {
        /// The ask as JSON, or `-` to read it from standard input
        json: String,
    },
}

impl FromArgMatches for Command {
    fn from_arg_matches(said: &ArgMatches) -> Result<Self, clap::Error> {
        match said.subcommand() {
            Some((name, said)) if asks::is_one(name) => {
                Ok(Self::One(OneAsk::from_words(name, said)?))
            }
            _ => Fixed::from_arg_matches(said).map(Self::Fixed),
        }
    }

    fn update_from_arg_matches(&mut self, said: &ArgMatches) -> Result<(), clap::Error> {
        *self = Self::from_arg_matches(said)?;
        Ok(())
    }
}

impl Subcommand for Command {
    fn augment_subcommands(all: clap::Command) -> clap::Command {
        Fixed::augment_subcommands(all.subcommands(asks::commands()))
    }

    fn augment_subcommands_for_update(all: clap::Command) -> clap::Command {
        Self::augment_subcommands(all)
    }

    fn has_subcommand(name: &str) -> bool {
        asks::is_one(name) || Fixed::has_subcommand(name)
    }
}

impl Command {
    pub fn needs_key(&self) -> bool {
        !matches!(self, Self::Fixed(Fixed::Health))
    }
}

/// It needs no server. When nobody reads it any more, that is no fault.
pub fn hello() {
    let _ = std::io::stdout().write_all(HELLO.as_bytes());
}

pub fn client(address: &str, key: &str, window: &str) -> anyhow::Result<Client> {
    Ok(Client::new(address, key, window)?)
}

/// `project` is the one of the folder that somebody stands in. `true` when it went well.
/// `window` is the one that `client` names.
pub async fn run(
    command: Command,
    client: &Client,
    window: &str,
    project: Option<&str>,
) -> anyhow::Result<bool> {
    let (ask, answer, repeat): (Value, Value, Repeat) = match command {
        Command::Fixed(Fixed::Health) => (Value::Null, client.health().await?, as_flag),
        Command::Fixed(Fixed::Ask { json }) => {
            let ask = Value::Object(object(&json, "the ask")?);
            let answer = client.ask(ask.clone()).await;
            let answer = answer.map_err(|failed| anyhow::Error::msg(failed.says(in_json)))?;
            (ask, answer, in_json)
        }
        Command::One(one) => {
            let (name, json) = (one.name.clone(), one.json);
            let (ask, longest) = one.ask(project)?;
            let mut answer = match longest {
                Some(longest) => wait(client, &ask, longest).await?,
                None => client.ask(ask.clone()).await?,
            };
            if answer["ok"] == true && name == "send" {
                answer["page"] = json!(plan_on_the_page(client, &ask));
            }
            if !json {
                print!(
                    "{}",
                    in_text(client, window, &name, &ask, answer.clone()).await?
                );
                hint(&ask, &answer, as_flag);
                return Ok(answer["ok"] == true);
            }
            (ask, answer, as_flag)
        }
    };
    println!("{}", serde_json::to_string_pretty(&answer)?);
    hint(&ask, &answer, repeat);
    Ok(answer["ok"] == true)
}

/// What the answer says to an agent.
async fn in_text(
    client: &Client,
    window: &str,
    name: &str,
    ask: &Value,
    answer: Value,
) -> anyhow::Result<String> {
    if answer["ok"] != true {
        return Ok(text::other(&answer));
    }
    Ok(match name {
        "guide" => {
            let guide = answer["text"].as_str().unwrap_or_default();
            format!("{}\n\n{}", guide.trim_end(), asks::all_forms())
        }
        // Only a whole plan comes like this.
        _ if answer["result"]["plan"].is_object() => text::plan(&answer["result"]),
        "list" if answer["result"].is_array() => {
            let more = match answer["next_page_token"].is_string() {
                true => rest(client, ask, &answer).await?,
                false => Vec::new(),
            };
            if let Some(no) = more.iter().find(|one| one["ok"] != true) {
                return Ok(text::other(no));
            }
            let more = more.iter().filter_map(|page| page["result"].as_array());
            text::list(&answer, more.map(Vec::len).sum())
        }
        "todo" => todo_in_text(client, window, &ask["project"], answer).await?,
        _ => text::other(&answer),
    })
}

/// The pages of the list after this one, as long as there are any.
async fn rest(client: &Client, ask: &Value, page: &Value) -> anyhow::Result<Vec<Value>> {
    let mut ask = json!({ "do": "list", "project": ask["project"], "args": ask["args"] });
    if ask["args"].is_null() {
        ask["args"] = json!({});
    }
    ask["args"]["page_size"] = json!(500);
    let mut token = page["next_page_token"].clone();
    let mut all = Vec::new();
    while token.is_string() {
        ask["args"]["page_token"] = token;
        let next = client.ask(ask.clone()).await?;
        token = next["next_page_token"].clone();
        all.push(next);
    }
    Ok(all)
}

/// `todo` with what its work takes, which `read` has, and with the plans of this window that are over, which `list`
/// has. When a plan of this window changed while it asked for them, it begins again: what it says is of one moment. What
/// other windows do meanwhile doesn't matter to it.
async fn todo_in_text(
    client: &Client,
    window: &str,
    project: &Value,
    mut answer: Value,
) -> anyhow::Result<String> {
    for _ in 0..ROUNDS {
        let mut asked = Vec::new();
        for one in answer["result"].as_array().into_iter().flatten() {
            if !is_elsewhere(one) {
                let read = json!({ "do": "read", "project": project, "plan": one["plan"] });
                asked.push(client.ask(read).await?);
            }
        }
        let stages = answer["stages"].as_object().into_iter().flatten();
        let ended = stages.filter(|(_, stage)| is_over(stage));
        let mut ended: BTreeSet<&str> = ended.map(|(plan, _)| plan.as_str()).collect();
        // One that is done stands with the others as long as something waits on it.
        for args in [json!({ "done": true }), json!({})] {
            if ended.is_empty() {
                break;
            }
            let list = json!({ "do": "list", "project": project, "args": args });
            let first = client.ask(list.clone()).await?;
            let more = rest(client, &list, &first).await?;
            for page in [first].into_iter().chain(more) {
                for one in page["result"].as_array().into_iter().flatten() {
                    ended.remove(one["plan"].as_str().unwrap_or_default());
                }
                asked.push(page);
            }
        }
        if !asked.is_empty() {
            let again = json!({ "do": "todo", "project": project });
            let again = client.ask(again).await?;
            let is_same = what_it_needs(&again) == what_it_needs(&answer);
            asked.push(again.clone());
            if let Some(no) = asked.iter().find(|one| one["ok"] != true) {
                return Ok(text::other(no));
            }
            answer = again;
            if !is_same {
                continue;
            }
        }
        let mut screens = BTreeMap::new();
        let mut over = Vec::new();
        for one in &asked {
            if let Some(id) = one["result"]["plan"]["id"].as_str() {
                screens.insert(id.to_owned(), one["result"].clone());
            }
            let listed = one["result"].as_array().into_iter().flatten();
            let ended = listed.filter(|one| one["has"] == window && is_over(&one["stage"]));
            over.extend(ended.filter_map(|one| one["plan"].as_str()));
        }
        return Ok(text::todo(&answer, &screens, &over, is_work(&answer)));
    }
    Ok(text::restless())
}

/// How often the text of `todo` begins again. Somebody who writes without a pause doesn't hold it for longer.
const ROUNDS: usize = 10;

/// What this window can do, and which plans are over. By that `todo_in_text` knows what to read.
fn what_it_needs(answer: &Value) -> (Vec<&Value>, Vec<&String>) {
    let plans = answer["result"].as_array().into_iter().flatten();
    let stages = answer["stages"].as_object().into_iter().flatten();
    let over = stages.filter(|(_, stage)| is_over(stage));
    (
        plans.filter(|one| !is_elsewhere(one)).collect(),
        over.map(|(plan, _)| plan).collect(),
    )
}

/// How somebody gives the id when they ask again.
type Repeat = fn(&str) -> String;

fn as_flag(id: &str) -> String {
    format!("add `--id {id}`")
}

/// For `ask`: there the id stands in the JSON, and there is no `--id`.
fn in_json(id: &str) -> String {
    format!("put `\"id\":\"{id}\"` into its JSON")
}

/// The id of an ask that may have been saved, and how to begin to say so. An id that somebody gives is that of an ask
/// that they sent before. A refusal that couldn't look it up says nothing about that one.
fn in_doubt<'a>(ask: &'a Value, answer: &'a Value) -> Option<(&'a str, &'static str)> {
    let given = ask["id"].as_str().filter(|_| knows_only_itself(answer));
    let (id, begin) = match given {
        Some(id) => (
            id,
            "What was sent with this id before may have been saved. Repeat",
        ),
        None if code!("maybe_saved").is_in(answer) => (answer["id"].as_str()?, "Repeat"),
        None => return None,
    };
    changes(ask.get("do")).then_some((id, begin))
}

/// How to get what a refusal says is missing, or to repeat the ask.
fn hint(ask: &Value, answer: &Value, repeat: Repeat) {
    if code!("nobody_in").is_in(answer) || code!("key_unknown").is_in(answer) {
        eprintln!("The owner lets the CLI in: `blueprint add`, in the folder of the project.");
    } else if let Some((id, begin)) = in_doubt(ask, answer) {
        eprintln!(
            "{begin} it exactly as it was, with the old `rev`, and {}: that gives its answer, and does nothing twice.",
            repeat(id)
        );
    } else if code!("window_missing").is_in(answer) {
        eprintln!(
            "Only the window of an agent does this. Claude Code gives its name, as CLAUDE_CODE_SESSION_ID."
        );
    }
}

/// What somebody typed, or with `-` what comes on standard input.
fn object(typed: &str, what: &str) -> anyhow::Result<Map<String, Value>> {
    let mut text = typed.to_owned();
    if typed == "-" {
        text.clear();
        std::io::stdin().read_to_string(&mut text)?;
    }
    let read: Value = serde_json::from_str(&text).with_context(|| format!("{what}: no JSON"))?;
    match read {
        Value::Object(object) => Ok(object),
        _ => anyhow::bail!("{what}: an object, such as {{ \"rev\": 1 }}"),
    }
}

/// What stands in an item of `todo` and is no work for this window: it waits for somebody else, or is there to know.
const NO_WORK: &[&str] = &[
    "rev",
    "accepted",
    "waits for the owner",
    "waits for the setup",
    "with another window",
];

fn is_work(answer: &Value) -> bool {
    let plans = answer["result"].as_array().into_iter().flatten();
    let items = plans.flat_map(|plan| plan["what"].as_array().into_iter().flatten());
    let mut names = items.flat_map(|item| item.as_object().into_iter().flat_map(Map::keys));
    names.any(|name| !NO_WORK.contains(&name.as_str()))
}

/// Whether another window has this plan of `todo`.
fn is_elsewhere(plan: &Value) -> bool {
    let mut items = plan["what"].as_array().into_iter().flatten();
    items.any(|item| !item["with another window"].is_null())
}

fn is_over(stage: &Value) -> bool {
    text::is_done(stage.as_str().unwrap_or_default())
}

/// Whether a plan of this window is over that wasn't in the answer before: nobody waits for the owner there any more.
fn has_ended(answer: &Value, before: &Value) -> bool {
    let others = before["result"].as_array().into_iter().flatten();
    let others: Vec<&Value> = others.filter(|one| is_elsewhere(one)).collect();
    let mut stages = before["stages"].as_object().into_iter().flatten();
    stages.any(|(plan, stage)| {
        !is_over(stage)
            && is_over(&answer["stages"][plan])
            && !others.iter().any(|one| one["plan"] == plan.as_str())
    })
}

/// How often it looks whether Blueprint is there again.
const LOOK: Duration = Duration::from_secs(1);

/// Comes back as soon as there is work, also at once, when a plan of this window ends, or when the time is over. One
/// that ended before is no reason: whoever just asks again would ask in a circle.
async fn wait(client: &Client, ask: &Value, longest: u64) -> anyhow::Result<Value> {
    let until = Instant::now() + Duration::from_secs(longest);
    let mut ask = ask.clone();
    ask["args"] = json!({});
    let mut before = None;
    loop {
        let answer = client.ask(ask.clone()).await;
        // Rounded up, so that it doesn't end before its time.
        let left = until.saturating_duration_since(Instant::now());
        let seconds = left.as_millis().div_ceil(1000) as u64;
        let answer = match answer {
            // Asking again hides no fault here: it is the wait itself. `todo` saves nothing, and what it waits for can
            // come only once Blueprint is there again. When it isn't by the end of the time, that is what is said.
            Err(Failed::Away(_) | Failed::Lost(_)) if before.is_some() && seconds > 0 => {
                sleep(LOOK.min(left)).await;
                ask["args"] = match ask["args"]["mark"].clone() {
                    Value::Null => json!({}),
                    mark => json!({ "wait": seconds, "mark": mark }),
                };
                continue;
            }
            answer => answer?,
        };
        let ended = before.is_some_and(|before| has_ended(&answer, &before));
        if answer["ok"] != true || is_work(&answer) || ended || seconds == 0 {
            return Ok(answer);
        }
        ask["args"] = json!({ "wait": seconds, "mark": answer["mark"] });
        before = Some(answer);
    }
}

/// Where the owner sees it.
fn plan_on_the_page(client: &Client, ask: &Value) -> String {
    let part = |name: &str| -> String {
        let text = ask[name].as_str().unwrap_or_default();
        let escaped = |byte: u8| match byte {
            b'a'..=b'z' | b'A'..=b'Z' | b'0'..=b'9' | b'-' | b'_' | b'.' => {
                char::from(byte).to_string()
            }
            _ => format!("%{byte:02X}"),
        };
        text.bytes().map(escaped).collect()
    };
    format!(
        "{}/#/{}/{}",
        client.address(),
        part("project"),
        part("plan")
    )
}
