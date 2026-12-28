//! The core on the smallest store, for contract/trial/both.py: it plays the same games here and on the trial.
//! In: the folder of the store, and on each line `{key, session, ask}`. Out: `{owner}`, and then an answer for each line.

use blueprint_checks::store::Small;
use blueprint_core::{Core, Parts, ports::Events};
use serde_json::{Value, json};
use std::{error::Error, io, path::PathBuf};

/// Nobody listens.
struct Quiet;
impl Events for Quiet {
    async fn tell(&self, _: &str, _: Option<&str>) {}
}

#[tokio::main(flavor = "current_thread")]
async fn main() -> Result<(), Box<dyn Error>> {
    let folder = std::env::args().next_back().unwrap_or_default();
    let store = Small::open(&PathBuf::from(folder).join("store.jsonl"))?;
    let (core, key) = Core::open(store, Quiet, Parts::default()).await?;
    println!("{}", json!({ "owner": key }));
    for line in io::stdin().lines() {
        let mut said: Value = serde_json::from_str(&line?)?;
        let ask = said["ask"].take();
        let text = |field: &str| said[field].as_str().unwrap_or_default();
        println!("{}", core.ask(text("key"), text("session"), ask).await);
    }
    Ok(())
}
