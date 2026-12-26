//! `no_text_in_the_trace`, alone in its program. `tracing` remembers for each line whether anybody listens,
//! so a story that asked before this one listened would leave the trace empty.

use blueprint_checks::passes::Harness;
use blueprint_checks::store::{Small, spoil};
use blueprint_checks::way_in;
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

/// A store with nothing in it.
fn new(story: &str) -> OnFile {
    let file = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join(format!("way-in-{story}.jsonl"));
    let _ = std::fs::remove_file(&file);
    OnFile(file)
}

#[tokio::test]
async fn no_text_in_the_trace() {
    way_in::no_text_in_the_trace(&new("trace")).await;
}
