//! The stories of the way in, on the smallest store. `no_text_in_the_trace` is in way_in_trace.rs.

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
async fn another_version() {
    way_in::another_version(&new("version")).await;
}

#[tokio::test]
async fn depth_and_numbers() {
    way_in::depth_and_numbers(&new("depth")).await;
}

#[tokio::test]
async fn the_other_limits() {
    way_in::the_other_limits(&new("limits")).await;
}

#[tokio::test]
async fn a_refusal_names_the_field_and_not_what_was_written() {
    way_in::a_refusal_names_the_field_and_not_what_was_written(&new("field")).await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn two_first_starts() {
    for round in 0..6 {
        way_in::two_first_starts(&new(&format!("starts-{round}"))).await;
    }
}

#[tokio::test]
async fn table_that_cant_be_read() {
    way_in::table_that_cant_be_read(&new("table")).await;
}

#[tokio::test]
async fn grants() {
    let on = new("grants");
    let keys = way_in::grants(&on).await;
    // No key is ever in the store: only its hash.
    let kept = std::fs::read_to_string(&on.0).unwrap();
    assert!(kept.contains("sha256:") && keys.len() == 4);
    for key in keys {
        assert!(!kept.contains(&key), "a key is in the store");
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn asks_at_once() {
    way_in::asks_at_once(&new("at-once")).await;
}

#[tokio::test]
async fn a_busy_store() {
    way_in::a_busy_store(&new("busy")).await;
}
