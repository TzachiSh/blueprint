//! Writes each step to one file on this computer, a line of JSON for each. Never a text of a plan or an answer, and no key.
//! In: what the core and the app say through `tracing`. Out: the file. The core doesn't know where it goes.
//! Check: scripts/up.sh

use anyhow::Context;
use blueprint_core::{Parts, VERSION};
use std::{
    fs::{self, File, Permissions},
    hash::{DefaultHasher, Hash, Hasher},
    os::unix::fs::{OpenOptionsExt, PermissionsExt},
    path::Path,
};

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
    tracing_subscriber::fmt().json().with_writer(file).init();
    // What ran, so that two runs can be compared. A part that is new and forgotten here doesn't compile.
    let Parts {
        review,
        noticed,
        setup,
        stop,
        rewrite,
        cause,
        small_decisions,
        guide,
    } = parts;
    // Of the guide only a hash, because it can be anybody's text.
    let mut hash = DefaultHasher::new();
    guide.hash(&mut hash);
    tracing::info!(
        contract = VERSION,
        review,
        noticed,
        setup,
        stop,
        rewrite,
        cause,
        small_decisions,
        guide = format!("{:x}", hash.finish()),
        "start"
    );
    Ok(())
}
