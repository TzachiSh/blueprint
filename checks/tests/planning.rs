//! The stories of planning, on the smallest store. `bell_and_trace_that_break` is in planning_trace.rs.

use blueprint_checks::passes::Harness;
use blueprint_checks::planning;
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
    let file = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join(format!("planning-{story}.jsonl"));
    let _ = std::fs::remove_file(&file);
    OnFile(file)
}

#[tokio::test]
async fn guide() {
    planning::guide(&new("guide")).await;
}

#[tokio::test]
async fn plans_that_dont_hold_together() {
    planning::plans_that_dont_hold_together(&new("plans_that_dont_hold_together")).await;
}

#[tokio::test]
async fn the_plan_hangs_together() {
    planning::the_plan_hangs_together(&new("the_plan_hangs_together")).await;
}

#[tokio::test]
async fn a_line_has_an_example() {
    planning::a_line_has_an_example(&new("a_line_has_an_example")).await;
}

#[tokio::test]
async fn too_much_or_no_text() {
    planning::too_much_or_no_text(&new("too_much_or_no_text")).await;
}

#[tokio::test]
async fn ids() {
    planning::ids(&new("ids")).await;
}

#[tokio::test]
async fn malformed() {
    planning::malformed(&new("malformed")).await;
}

#[tokio::test]
async fn grants_on_a_plan() {
    planning::grants_on_a_plan(&new("grants_on_a_plan")).await;
}

#[tokio::test]
async fn wait_hears_a_quick_change() {
    planning::wait_hears_a_quick_change(&new("wait_hears_a_quick_change")).await;
}

#[tokio::test]
async fn key_replaced_in_a_wait() {
    planning::key_replaced_in_a_wait(&new("key_replaced_in_a_wait")).await;
}

#[tokio::test]
async fn only_the_window_that_has_it() {
    planning::only_the_window_that_has_it(&new("only_the_window_that_has_it")).await;
}

#[tokio::test]
async fn an_old_rev_is_refused() {
    planning::an_old_rev_is_refused(&new("an_old_rev_is_refused")).await;
}
