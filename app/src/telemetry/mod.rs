//! Writes each step to one file on this computer, a line of JSON for each. Never a text of a plan or an answer, and no key.
//! In: what the core and the app say through `tracing`. Out: the file. The core doesn't know where it goes.
//! Check: scripts/up.sh

use blueprint_core::{Parts, VERSION};
use std::{
    fs::{self, File},
    hash::{DefaultHasher, Hash, Hasher},
    path::Path,
};

pub fn start(path: &Path, parts: &Parts) -> anyhow::Result<()> {
    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder)?;
    }
    let file = File::options().create(true).append(true).open(path)?;
    tracing_subscriber::fmt().json().with_writer(file).init();
    // What ran, so that two runs can be compared. Of the guide only a hash, because it can be anybody's text.
    let mut guide = DefaultHasher::new();
    parts.guide.hash(&mut guide);
    tracing::info!(
        contract = VERSION,
        review = parts.review,
        noticed = parts.noticed,
        setup = parts.setup,
        stop = parts.stop,
        rewrite = parts.rewrite,
        small_decisions = parts.small_decisions,
        guide = format!("{:x}", guide.finish()),
        "start"
    );
    Ok(())
}
