//! Starts Blueprint and puts its parts together. The only place where one part of the app meets another.

#[cfg(test)]
mod checks;
mod config;
mod events;
mod keys;
mod server;
mod store;
mod telemetry;

use blueprint_contract::code;
use blueprint_core::Core;
use clap::{Parser, Subcommand};
use config::Config;
use keys::{Keys, Whose};
use serde_json::json;
use std::{cell::Cell, fs, io::ErrorKind, process::ExitCode, sync::Arc, time::Instant};
use tokio::net::TcpListener;

/// A start that takes longer says how far it is, each time that so many seconds are over.
const SAYS: u64 = 3;

#[derive(Parser)]
#[command(name = "blueprint", version)]
struct Args {
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Start, and stay until Ctrl-C
    Up {
        /// Open no browser. The file that opens the page is made all the same
        #[arg(long)]
        no_open: bool,
        /// Make a new key for the owner, when the old one is lost. The old one stops
        #[arg(long)]
        new_owner_key: bool,
    },
    /// Use Blueprint in this folder. It asks the owner, at a terminal
    Add,
    /// For the start of a session: in a project, the sentence that sends an agent to the guide. Elsewhere nothing
    Hello,
    #[command(flatten)]
    Client(blueprint_cli::Command),
}

#[tokio::main]
async fn main() -> anyhow::Result<ExitCode> {
    let args = Args::parse();
    if let Command::Hello = args.command {
        // It runs in every session, also where nobody uses Blueprint. So whatever is wrong, it says nothing and is well.
        let config = config::read().ok();
        if config.is_some_and(|config| config.project_here().is_some()) {
            blueprint_cli::hello();
        }
        return Ok(ExitCode::SUCCESS);
    }
    let config = config::read()?;
    let keys = Keys::new(&config.home);
    let address = format!("http://{}", config.address);
    let went_well = match args.command {
        Command::Up {
            no_open,
            new_owner_key,
        } => {
            up(config, &keys, !no_open, new_owner_key).await?;
            true
        }
        Command::Hello => true,
        Command::Add => {
            // Before anything else, and before a key is read.
            blueprint_cli::at_a_terminal(config.claude_code)?;
            let owner = blueprint_cli::client(&address, &keys.need(Whose::Owner)?, "")?;
            let here = blueprint_cli::Folder {
                path: &config.folder,
                project: config.project_of_folder().map(|p| p.name.as_str()),
                taken: config.project.iter().map(|p| p.name.as_str()).collect(),
                settings: &config.path(),
            };
            let page = keys.need(Whose::Page)?;
            let cli = keys.need(Whose::Cli)?;
            blueprint_cli::add(&owner, &here, &page, &cli, |name| config.add_project(name)).await?
        }
        Command::Client(command) => {
            let key = match command.needs_key() {
                true => keys.need(Whose::Cli)?,
                false => String::new(),
            };
            let client = blueprint_cli::client(&address, &key, &config.window)?;
            let project = config.project_here().map(|p| p.name.as_str());
            blueprint_cli::run(command, &client, &config.window, project).await?
        }
    };
    Ok(match went_well {
        true => ExitCode::SUCCESS,
        false => ExitCode::FAILURE,
    })
}

async fn up(config: Config, keys: &Keys, open: bool, new_owner_key: bool) -> anyhow::Result<()> {
    let address = format!("http://{}", config.address);
    // First of all: a second start touches nothing.
    let listener = match TcpListener::bind(config.address).await {
        Ok(listener) => listener,
        Err(e) if e.kind() == ErrorKind::AddrInUse => {
            let there = blueprint_cli::client(&address, "", "")?.health().await;
            match there {
                Ok(health) if health["contract"].is_string() => {
                    anyhow::bail!("Blueprint is running already: {address}")
                }
                _ => anyhow::bail!(
                    "Another program listens on {}. Stop it, or say another `address` in {}",
                    config.address,
                    config.path().display()
                ),
            }
        }
        Err(e) => anyhow::bail!("{}: {e}. It is `address` in config.toml", config.address),
    };
    let parts = config.parts.load()?;
    telemetry::start(&config.telemetry, &parts)?;
    // Only where: what a panic says can have a part of an ask in it.
    std::panic::set_hook(Box::new(|broke| {
        let at = broke.location().map(ToString::to_string);
        tracing::error!(at, "broke");
        eprintln!("Something broke at {}", at.unwrap_or_default());
    }));
    // Before the core makes the owner's key: it gives it once, so there has to be a place for it.
    keys.make()?;
    let store = store::Dolt::open(&config.store).await?;
    let events = events::Nats::open(&config.events).await?;
    let core = Core::open(store.clone(), events.clone(), parts).await;
    let (mut core, mut owner) = core.map_err(anyhow::Error::msg)?;
    if new_owner_key && owner.is_none() {
        owner = Some(core.new_owner_key().await.map_err(anyhow::Error::msg)?);
    }
    if let Some(key) = owner {
        keys.write(Whose::Owner, &key)?;
    }
    // After the owner's key is kept: this can take long, and somebody may break it off.
    let (began, said) = (Instant::now(), Cell::new(0));
    let told = |made| {
        let now = began.elapsed().as_secs() / SAYS;
        if now > said.replace(now) {
            println!("Blueprint prepares its list of plans, once after an update: {made} so far");
        }
    };
    core.make_lines(told).await.map_err(anyhow::Error::msg)?;
    let owner = keys.read(Whose::Owner)?.unwrap_or_default();
    core.knows(&keys.need(Whose::Page)?, &keys.need(Whose::Cli)?, &owner);
    let code = keys::random()?;
    let passwords = [&config.store, &config.events];
    core.hides(passwords.into_iter().flat_map(|at| config::passwords(at)));
    core.hides([code.clone()]);
    let known = json!({ "v": blueprint_contract::VERSION, "id": "start", "do": "list" });
    let known = core.ask(&owner, "", known).await;
    if code!("key_missing").is_in(&known) || code!("key_unknown").is_in(&known) {
        println!(
            "The owner's key isn't in {}, or belongs to another store. `blueprint add` needs it: \
             start with `blueprint up --new-owner-key`",
            config.home.join("keys").display()
        );
    }
    if !events.up().await {
        println!(
            "The events are away: NATS isn't started, or refuses the password in `events`. \
             Everything works, but the page hears of a change only when it asks by itself"
        );
    }
    let enter = server::Enter {
        code,
        key: keys.need(Whose::Page)?,
    };
    let door = keys.door(&address, &enter.code)?;
    if !config.page.join("index.html").exists() {
        println!(
            "Blueprint is up on {address}, without a page. Build it: pnpm --filter page build"
        );
    } else {
        println!("Blueprint is up: {address}");
        if open {
            keys::open(&door);
            println!(
                "The page opens in your browser. If it doesn't, open {} in the first minute",
                door.display()
            );
        }
    }
    let old = door.clone();
    tokio::spawn(async move {
        tokio::time::sleep(server::CODE).await;
        let _ = fs::remove_file(old);
    });
    let up = move || {
        let (store, events) = (store.clone(), events.clone());
        async move { (store.up().await, events.up().await) }
    };
    let ran = server::run(
        listener,
        &config.page,
        config.bell,
        enter,
        Arc::new(core),
        up,
    )
    .await;
    let _ = fs::remove_file(door);
    ran
}
