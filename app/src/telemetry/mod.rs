//! Writes each step to one file on this computer, a line of JSON for each. Never a text of a plan or an answer, and no key.
//! In: what the core and the app say through `tracing`. Out: the file. The core doesn't know where it goes.
//! Check: scripts/up.sh

mod slow;

use anyhow::Context;
use blueprint_core::{Parts, VERSION};
use std::{
    fs::{self, File, Permissions},
    hash::{DefaultHasher, Hash, Hasher},
    os::unix::fs::{OpenOptionsExt, PermissionsExt},
    path::Path,
};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

/// Only for the owner's account, like the keys, also when the file is an old one.
fn open(path: &Path) -> std::io::Result<File> {
    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder)?;
    }
    let mut file = File::options();
    let file = file.create(true).append(true).mode(0o600).open(path)?;
    let now = file.metadata()?;
    if now.is_file() && now.permissions().mode() & 0o077 != 0 {
        file.set_permissions(Permissions::from_mode(0o600))?;
    }
    Ok(file)
}

pub fn start(path: &Path, parts: &Parts) -> anyhow::Result<()> {
    let file = open(path)
        .with_context(|| format!("{}, which is `telemetry` in config.toml", path.display()))?;
    let slow = slow::Slow::start(file.try_clone()?)?;
    let lines = tracing_subscriber::fmt().json().with_writer(file);
    lines.finish().with(slow).init();
    // Of the guide only a hash, because it can be anybody's text.
    let mut hash = DefaultHasher::new();
    parts.guide.hash(&mut hash);
    // What ran, so that two runs can be compared.
    tracing::info!(
        contract = VERSION,
        parts = serde_json::to_string(&parts.on)?,
        guide = format!("{:x}", hash.finish()),
        "start"
    );
    Ok(())
}
