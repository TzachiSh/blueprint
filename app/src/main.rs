//! Starts Blueprint and puts its parts together. The only place where one part of the app meets another.

#[cfg(test)]
mod checks;
mod config;
mod events;
mod server;
mod store;
mod telemetry;

use clap::{Parser, Subcommand};
use std::{process::ExitCode, sync::Arc};

#[derive(Parser)]
#[command(name = "blueprint", version)]
struct Args {
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Start, and stay until Ctrl-C
    Up,
    #[command(flatten)]
    Client(blueprint_cli::Command),
}

#[tokio::main]
async fn main() -> anyhow::Result<ExitCode> {
    let args = Args::parse();
    let config = config::read()?;
    match args.command {
        Command::Up => {
            let parts = config.parts.load()?;
            telemetry::start(&config.telemetry, &parts)?;
            let store = store::Dolt::open(&config.store).await?;
            let events = events::Nats::open(&config.events).await?;
            let both = Arc::new((store, events));
            let up = move || {
                let both = both.clone();
                async move { (both.0.up().await, both.1.up().await) }
            };
            server::run(&config.address, &config.page, config.bell, up).await?;
        }
        Command::Client(command) => {
            let address = format!("http://{}", config.address);
            let client = blueprint_cli::client(&address, &config.key, &config.window)?;
            if !blueprint_cli::run(command, client).await? {
                return Ok(ExitCode::FAILURE);
            }
        }
    }
    Ok(ExitCode::SUCCESS)
}
