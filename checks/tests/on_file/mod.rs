//! The smallest store in a file of its own, for each story. Every program of checks/tests takes it from here.

use blueprint_checks::passes::Harness;
use blueprint_checks::store::{Small, spoil};
use blueprint_core::ports::Place;
use std::path::PathBuf;

pub struct OnFile(pub PathBuf);

impl Harness for OnFile {
    type Store = Small;
    async fn open(&self) -> Result<Small, String> {
        Small::open(&self.0).map_err(|e| e.to_string())
    }
    async fn spoil(&self, place: &Place) -> Result<(), String> {
        spoil(&self.0, place).map_err(|e| e.to_string())
    }
}

/// A store with nothing in it. Its file is named after the program and the story.
pub fn new(story: &str) -> OnFile {
    let name = format!("{}-{story}.jsonl", env!("CARGO_CRATE_NAME"));
    let file = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join(name);
    let _ = std::fs::remove_file(&file);
    OnFile(file)
}
