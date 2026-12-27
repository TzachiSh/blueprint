//! What a refusal says, on the smallest store.

use blueprint_checks::passes::Harness;
use blueprint_checks::refusals;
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

/// A store with nothing in it.
fn new(story: &str) -> OnFile {
    let file = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join(format!("refusals-{story}.jsonl"));
    let _ = std::fs::remove_file(&file);
    OnFile(file)
}

#[tokio::test]
async fn send_names_the_plan_and_the_lines_at_once() {
    refusals::send_names_the_plan_and_the_lines_at_once(&new(
        "send_names_the_plan_and_the_lines_at_once",
    ))
    .await;
}

#[tokio::test]
async fn every_wrong_place_of_the_shape_is_named() {
    refusals::every_wrong_place_of_the_shape_is_named(&new(
        "every_wrong_place_of_the_shape_is_named",
    ))
    .await;
}

#[tokio::test]
async fn all_allowed_values_are_named() {
    refusals::all_allowed_values_are_named(&new("all_allowed_values_are_named")).await;
}

#[tokio::test]
async fn write_names_all_its_faults_at_once() {
    refusals::write_names_all_its_faults_at_once(&new("write_names_all_its_faults_at_once")).await;
}

#[tokio::test]
async fn thousands_of_faults_give_a_short_answer() {
    refusals::thousands_of_faults_give_a_short_answer(&new(
        "thousands_of_faults_give_a_short_answer",
    ))
    .await;
}

#[tokio::test]
async fn many_bad_keys_are_refused_at_once() {
    refusals::many_bad_keys_are_refused_at_once(&new("many_bad_keys_are_refused_at_once")).await;
}
