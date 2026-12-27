//! What the agent and the owner type. It speaks only through the sdk.
//! In: words in a terminal. Out: JSON on standard output, and an exit code that isn't 0 for a refusal.
//! Check: scripts/up.sh

mod add;
mod asks;

pub use add::{Folder, add, at_a_terminal};

use anyhow::Context;
use asks::OneAsk;
use blueprint_sdk::{
    Client,
    contract::{HELLO, asks::Capability},
};
use clap::{ArgMatches, FromArgMatches, Subcommand};
use serde_json::{Map, Value, json};
use std::io::{Read, Write};
use tokio::time::{Duration, Instant};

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
pub async fn run(command: Command, client: &Client, project: Option<&str>) -> anyhow::Result<bool> {
    let answer = match command {
        Command::Fixed(Fixed::Health) => client.health().await?,
        Command::Fixed(Fixed::Ask { json }) => {
            let answer = client.ask(Value::Object(object(&json, "the ask")?)).await;
            // Here the id stands in the JSON, and there is no `--id`.
            let in_json = |id: &str| format!("put `\"id\":\"{id}\"` into its JSON");
            answer.map_err(|failed| anyhow::Error::msg(failed.says(in_json)))?
        }
        Command::One(one) => {
            let name = one.name.clone();
            let (ask, longest) = one.ask(project)?;
            let mut answer = match longest {
                Some(longest) => wait(client, &ask, longest).await?,
                None => client.ask(ask.clone()).await?,
            };
            if let (true, "guide", Some(text)) =
                (answer["ok"] == true, name.as_str(), answer["text"].as_str())
            {
                println!("{}\n", text.trim_end());
                println!(
                    "The commands are in `blueprint --help`, each with an example in its own. Give the JSON in the \
                     command, without indentation, in single quotes and with each ' in it as '\\''. A heredoc, a file, or \
                     a command over 10,000 characters needs the owner's permission: give a longer plan in parts, \
                     each with `blueprint write` and its places in order. To wait for the owner, run \
                     `blueprint todo --wait 3600` in the background if you can, and end your turn. When it comes back \
                     with nothing that you can do now, run it again with `--mark` and the `mark` that it gave."
                );
                return Ok(true);
            }
            if answer["ok"] == true && name == "send" {
                answer["page"] = json!(plan_on_the_page(client, &ask));
            }
            answer
        }
    };
    println!("{}", serde_json::to_string_pretty(&answer)?);
    if answer["why"]["instead"] == "the owner grants" {
        eprintln!("The owner lets the CLI in: `blueprint add`, in the folder of the project.");
    } else if answer["why"]["instead"] == "name the window" {
        eprintln!(
            "Only the window of an agent does this. Claude Code gives its name, as CLAUDE_CODE_SESSION_ID."
        );
    }
    Ok(answer["ok"] == true)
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

/// A plan is over that wasn't: nobody waits for the owner there any more.
fn is_over(answer: &Value, first: &Value) -> bool {
    let stages = answer["stages"].as_object().into_iter().flatten();
    let mut over = stages.filter(|(_, stage)| *stage == "done" || *stage == "dropped");
    over.any(|(plan, stage)| first["stages"][plan] != *stage)
}

/// Comes back as soon as there is work, also at once, when a plan is done or dropped, or when the time is over.
async fn wait(client: &Client, ask: &Value, longest: u64) -> anyhow::Result<Value> {
    let until = Instant::now() + Duration::from_secs(longest);
    let mut ask = ask.clone();
    ask["args"] = json!({});
    let mut first = None;
    loop {
        let answer = client.ask(ask.clone()).await?;
        // Rounded up, so that it doesn't end before its time.
        let left = until.saturating_duration_since(Instant::now());
        let left = left.as_millis().div_ceil(1000) as u64;
        let first = first.get_or_insert_with(|| answer.clone());
        if answer["ok"] != true || is_work(&answer) || is_over(&answer, first) || left == 0 {
            return Ok(answer);
        }
        ask["args"] = json!({ "wait": left, "mark": answer["mark"] });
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
