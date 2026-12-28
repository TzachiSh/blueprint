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
    Client, Failed,
    contract::{HELLO, asks::Capability},
};
use clap::{ArgMatches, FromArgMatches, Subcommand};
use serde_json::{Map, Value, json};
use std::{
    collections::BTreeMap,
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
/// `window` is the one that asks.
pub async fn run(
    command: Command,
    client: &Client,
    window: &str,
    project: Option<&str>,
) -> anyhow::Result<bool> {
    let answer = match command {
        Command::Fixed(Fixed::Health) => client.health().await?,
        Command::Fixed(Fixed::Ask { json }) => {
            let answer = client.ask(Value::Object(object(&json, "the ask")?)).await;
            // Here the id stands in the JSON, and there is no `--id`.
            let in_json = |id: &str| format!("put `\"id\":\"{id}\"` into its JSON");
            answer.map_err(|failed| anyhow::Error::msg(failed.says(in_json)))?
        }
        Command::One(one) => {
            let (name, json) = (one.name.clone(), one.json);
            let (ask, longest) = one.ask(project)?;
            let (mut answer, over) = match longest {
                Some(longest) => wait(client, window, &ask, longest).await?,
                None => (client.ask(ask.clone()).await?, Vec::new()),
            };
            if answer["ok"] == true && name == "send" {
                answer["page"] = json!(plan_on_the_page(client, &ask));
            }
            if !json {
                print!(
                    "{}",
                    in_text(client, window, &name, &ask, &answer, over).await?
                );
                hint(&answer);
                return Ok(answer["ok"] == true);
            }
            answer
        }
    };
    println!("{}", serde_json::to_string_pretty(&answer)?);
    hint(&answer);
    Ok(answer["ok"] == true)
}

/// What the answer says to an agent. `todo` says it with what that takes, which `read` has.
async fn in_text(
    client: &Client,
    window: &str,
    name: &str,
    ask: &Value,
    answer: &Value,
    mut over: Vec<String>,
) -> anyhow::Result<String> {
    if answer["ok"] != true {
        return Ok(text::other(answer));
    }
    Ok(match name {
        "guide" => {
            let guide = answer["text"].as_str().unwrap_or_default();
            format!("{}\n\n{}", guide.trim_end(), asks::all_forms())
        }
        // Only a whole plan comes like this.
        _ if answer["result"]["plan"].is_object() => text::plan(&answer["result"]),
        "list" if answer["result"].is_array() => text::list(answer),
        "todo" => {
            let mut screens = BTreeMap::new();
            for one in answer["result"].as_array().into_iter().flatten() {
                let mut items = one["what"].as_array().into_iter().flatten();
                if items.any(|item| !item["with another window"].is_null()) {
                    continue;
                }
                let read = json!({ "do": "read", "project": ask["project"], "plan": one["plan"] });
                let read = client.ask(read).await?;
                if read["ok"] != true {
                    return Ok(text::other(&read));
                }
                let id = one["plan"].as_str().unwrap_or_default();
                screens.insert(id.to_owned(), read["result"].clone());
            }
            over.extend(ended(client, window, &ask["project"], answer).await?);
            let over = over.into_iter().collect();
            text::todo(answer, &screens, &over, is_work(answer))
        }
        _ => text::other(answer),
    })
}

/// How to get what a refusal says is missing.
fn hint(answer: &Value) {
    if answer["why"]["instead"] == "the owner grants" {
        eprintln!("The owner lets the CLI in: `blueprint add`, in the folder of the project.");
    } else if answer["why"]["instead"] == "name the window" {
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

/// The plans that are over and weren't: nobody waits for the owner there any more.
fn over(answer: &Value, first: &Value) -> Vec<String> {
    let stages = answer["stages"].as_object().into_iter().flatten();
    let over = stages.filter(|(plan, stage)| {
        text::is_done(stage.as_str().unwrap_or_default()) && first["stages"][plan] != **stage
    });
    over.map(|(plan, _)| plan.clone()).collect()
}

/// The plans of this window that are over. `todo` gives only their stage, and `list` whose they are.
async fn ended(
    client: &Client,
    window: &str,
    project: &Value,
    answer: &Value,
) -> anyhow::Result<Vec<String>> {
    if over(answer, &Value::Null).is_empty() {
        return Ok(Vec::new());
    }
    let list = json!({ "do": "list", "project": project });
    let list = client.ask(list).await?;
    anyhow::ensure!(list["ok"] == true, "{}", text::other(&list));
    let all = list["result"].as_array().into_iter().flatten();
    let mine = all.filter(|one| {
        one["has"] == window && text::is_done(one["stage"].as_str().unwrap_or_default())
    });
    let names = mine.filter_map(|one| one["plan"].as_str().map(str::to_owned));
    Ok(names.collect())
}

/// Whether this window has a plan that isn't over.
fn has_open(answer: &Value) -> bool {
    let plans = answer["result"].as_array().into_iter().flatten();
    let elsewhere = plans.filter(|plan| !plan["what"][0]["with another window"].is_null());
    let elsewhere: Vec<&Value> = elsewhere.map(|plan| &plan["plan"]).collect();
    let mut stages = answer["stages"].as_object().into_iter().flatten();
    stages.any(|(plan, stage)| {
        !text::is_done(stage.as_str().unwrap_or_default())
            && !elsewhere.iter().any(|one| *one == plan)
    })
}

/// How often it looks whether Blueprint is there again.
const LOOK: Duration = Duration::from_secs(1);

/// Comes back as soon as there is work, also at once, when a plan is done or dropped, or when the time is over. With it
/// come the plans that are over since. When all plans of the window were over before, there is nothing to wait for.
async fn wait(
    client: &Client,
    window: &str,
    ask: &Value,
    longest: u64,
) -> anyhow::Result<(Value, Vec<String>)> {
    let until = Instant::now() + Duration::from_secs(longest);
    let mut ask = ask.clone();
    ask["args"] = json!({});
    let mut first = None;
    loop {
        let answer = client.ask(ask.clone()).await;
        // Rounded up, so that it doesn't end before its time.
        let left = until.saturating_duration_since(Instant::now());
        let seconds = left.as_millis().div_ceil(1000) as u64;
        let answer = match answer {
            // Asking again hides no fault here: it is the wait itself. `todo` saves nothing, and what it waits for can
            // come only once Blueprint is there again. When it isn't by the end of the time, that is what is said.
            Err(Failed::Away(_) | Failed::Lost(_)) if first.is_some() && seconds > 0 => {
                sleep(LOOK.min(left)).await;
                ask["args"] = match ask["args"]["mark"].clone() {
                    Value::Null => json!({}),
                    mark => json!({ "wait": seconds, "mark": mark }),
                };
                continue;
            }
            answer => answer?,
        };
        if first.is_none()
            && answer["ok"] == true
            && !has_open(&answer)
            && !ended(client, window, &ask["project"], &answer)
                .await?
                .is_empty()
        {
            return Ok((answer, Vec::new()));
        }
        let first = first.get_or_insert_with(|| answer.clone());
        let over = over(&answer, first);
        if answer["ok"] != true || is_work(&answer) || !over.is_empty() || seconds == 0 {
            return Ok((answer, over));
        }
        ask["args"] = json!({ "wait": seconds, "mark": answer["mark"] });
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
