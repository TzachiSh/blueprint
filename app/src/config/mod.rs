//! Every setting, once. Nobody else reads the environment or the settings file.
//! In: one file for each person, ~/.blueprint/config.toml, and never one from the folder that somebody stands in.
//! Also the window's name from Claude Code. Out: the settings, which main hands to each part.
//! Check: scripts/rules.sh

use anyhow::Context;
use serde::Deserialize;
use std::{env, fs, net::SocketAddr, path::PathBuf};

#[derive(Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Config {
    /// Where the server listens. Only on this computer.
    pub address: SocketAddr,
    pub store: String,
    pub events: String,
    /// Where the page hears the bell.
    pub bell: String,
    /// The folder of the built page.
    pub page: PathBuf,
    /// One file on this computer. Nothing is sent anywhere.
    pub telemetry: PathBuf,
    pub key: String,
    /// What is tried with and without.
    pub parts: Parts,
    #[serde(skip)]
    pub window: String,
}

/// The table of docs/architecture.md, "Parts to try".
#[derive(Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Parts {
    pub review: bool,
    pub noticed: bool,
    pub setup: bool,
    pub stop: bool,
    pub rewrite: bool,
    pub small_decisions: bool,
    /// A file with another guide. Empty: the one of the contract.
    pub guide: PathBuf,
}

impl Default for Parts {
    fn default() -> Self {
        Self {
            review: true,
            noticed: true,
            setup: true,
            stop: true,
            rewrite: true,
            small_decisions: false,
            guide: PathBuf::new(),
        }
    }
}

/// The first digits of the ports. scripts/rules.sh holds it to the other files that say it.
const PORTS: u16 = 478;

impl Default for Config {
    fn default() -> Self {
        Self {
            address: ([127, 0, 0, 1], PORTS * 10).into(),
            store: String::new(),
            events: String::new(),
            bell: format!("ws://page:local@127.0.0.1:{PORTS}3"),
            page: "app/page/dist".into(),
            telemetry: PathBuf::new(),
            key: String::new(),
            parts: Parts::default(),
            window: String::new(),
        }
    }
}

impl Parts {
    pub fn load(self) -> anyhow::Result<blueprint_core::Parts> {
        let mut parts = blueprint_core::Parts {
            review: self.review,
            noticed: self.noticed,
            setup: self.setup,
            stop: self.stop,
            rewrite: self.rewrite,
            small_decisions: self.small_decisions,
            ..Default::default()
        };
        if !self.guide.as_os_str().is_empty() {
            parts.guide = fs::read_to_string(&self.guide)
                .with_context(|| format!("parts.guide: {}", self.guide.display()))?;
        }
        Ok(parts)
    }
}

pub fn read() -> anyhow::Result<Config> {
    let home = match env::var_os("BLUEPRINT_HOME") {
        Some(home) => home.into(),
        None => env::home_dir()
            .context("no home folder")?
            .join(".blueprint"),
    };
    let path = home.join("config.toml");
    let text = fs::read_to_string(&path)
        .with_context(|| format!("{} isn't there. Run scripts/setup.sh", path.display()))?;
    let mut config: Config =
        toml::from_str(&text).with_context(|| format!("{}", path.display()))?;
    anyhow::ensure!(
        config.address.ip().is_loopback(),
        "address: only this computer"
    );
    if config.telemetry.as_os_str().is_empty() {
        config.telemetry = home.join("telemetry.jsonl");
    }
    config.window = env::var("CLAUDE_CODE_SESSION_ID").unwrap_or_default();
    Ok(config)
}
