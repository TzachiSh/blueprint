//! What the agent and the owner type. It speaks only through the sdk.
//! In: words in a terminal. Out: JSON on standard output, and an exit code that isn't 0 for a refusal.
//! Check: scripts/up.sh

use blueprint_sdk::Client;
use clap::Subcommand;

#[derive(Subcommand)]
pub enum Command {
    /// Which parts are up
    Health,
    /// Send one ask, as JSON
    Ask { json: String },
}

pub fn client(address: &str, key: &str, window: &str) -> anyhow::Result<Client> {
    Ok(Client::new(address, key, window)?)
}

/// `true` when it went well.
pub async fn run(command: Command, client: Client) -> anyhow::Result<bool> {
    let answer = match command {
        Command::Health => client.health().await?,
        Command::Ask { json } => client.ask(serde_json::from_str(&json)?).await?,
    };
    println!("{}", serde_json::to_string_pretty(&answer)?);
    Ok(answer["ok"] == true)
}
