//! The smallest store passes what every store has to pass.

use blueprint_checks::passes::{Harness, passes};
use blueprint_checks::store::{Small, spoil};
use blueprint_core::ports::Place;
use std::path::PathBuf;

struct OnFile(PathBuf);

impl Harness for OnFile {
    type Store = Small;
    async fn open(&self) -> Small {
        Small::open(&self.0).expect("the file of the store opens")
    }
    async fn spoil(&self, place: &Place) {
        spoil(&self.0, place).expect("the record is in the file");
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn the_smallest_store_passes() {
    let file = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join("the-smallest-store.jsonl");
    let _ = std::fs::remove_file(&file);
    if let Err(broke) = passes(&OnFile(file)).await {
        panic!("the store broke:\n{broke}");
    }
}
