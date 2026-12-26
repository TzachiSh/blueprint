//! The smallest store passes what every store has to pass.

use blueprint_checks::passes::{Harness, passes};
use blueprint_checks::store::{Small, spoil};
use blueprint_core::ports::Place;
use std::path::PathBuf;

struct OnFile(PathBuf);

impl Harness for OnFile {
    type Store = Small;
    async fn open(&self) -> Result<Small, String> {
        Small::open(&self.0).map_err(|e| e.to_string())
    }
    async fn spoil(&self, place: &Place) -> Result<(), String> {
        spoil(&self.0, place).map_err(|e| e.to_string())
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn the_smallest_store_passes() {
    // A file for this run alone, so two runs at once don't share it. It stays when the store broke.
    let name = format!("the-smallest-store-{}.jsonl", std::process::id());
    let file = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join(name);
    let _ = std::fs::remove_file(&file);
    if let Err(broke) = passes(&OnFile(file.clone())).await {
        panic!("the store broke:\n{broke}\nIts file: {}", file.display());
    }
    let _ = std::fs::remove_file(&file);
}
