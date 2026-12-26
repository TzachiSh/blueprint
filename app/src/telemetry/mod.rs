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
    // What ran, so that two runs can be compared. A part that is new and forgotten here doesn't compile.
    let Parts {
        review,
        noticed,
        setup,
        stop,
        rewrite,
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
        small_decisions,
        guide = format!("{:x}", hash.finish()),
        "start"
    );
    Ok(())
}
