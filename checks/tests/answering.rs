//! The stories of the owner's half, on the smallest store.

use blueprint_checks::answering;
use blueprint_checks::passes::Harness;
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
    let file = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join(format!("answering-{story}.jsonl"));
    let _ = std::fs::remove_file(&file);
    OnFile(file)
}

#[tokio::test]
async fn a_decision_written_anew_wasnt_looked_at() {
    answering::a_decision_written_anew_wasnt_looked_at(&new(
        "a_decision_written_anew_wasnt_looked_at",
    ))
    .await;
}

#[tokio::test]
async fn answer_of_the_agent_is_announced() {
    answering::answer_of_the_agent_is_announced(&new("answer_of_the_agent_is_announced")).await;
}

#[tokio::test]
async fn answer_that_came_after_the_screen() {
    answering::answer_that_came_after_the_screen(&new("answer_that_came_after_the_screen")).await;
}

#[tokio::test]
async fn extensions() {
    answering::extensions(&new("extensions")).await;
}

#[tokio::test]
async fn looking_doesnt_open_it_again() {
    answering::looking_doesnt_open_it_again(&new("looking_doesnt_open_it_again")).await;
}

#[tokio::test]
async fn looking_leaves_the_choice() {
    answering::looking_leaves_the_choice(|part| new(&format!("looking_leaves_the_choice-{part}")))
        .await;
}

#[tokio::test]
async fn the_agents_own_way() {
    answering::the_agents_own_way(|part| new(&format!("the_agents_own_way-{part}"))).await;
}

#[tokio::test]
async fn misclick() {
    answering::misclick(&new("misclick")).await;
}

#[tokio::test]
async fn old_screen_choice() {
    answering::old_screen_choice(&new("old_screen_choice")).await;
}

#[tokio::test]
async fn one_plan_that_cant_be_read() {
    answering::one_plan_that_cant_be_read(&new("one_plan_that_cant_be_read")).await;
}

#[tokio::test]
async fn one_press_approves_the_whole() {
    answering::one_press_approves_the_whole(&new("one_press_approves_the_whole")).await;
}

#[tokio::test]
async fn order_of_fields_doesnt_matter() {
    answering::order_of_fields_doesnt_matter(&new("order_of_fields_doesnt_matter")).await;
}

#[tokio::test]
async fn settings() {
    answering::settings(&new("settings")).await;
}

#[tokio::test]
async fn taken_out_line_shows() {
    answering::taken_out_line_shows(&new("taken_out_line_shows")).await;
}

#[tokio::test]
async fn what_was_taken_out_shows_until_the_approval() {
    answering::what_was_taken_out_shows_until_the_approval(&new(
        "what_was_taken_out_shows_until_the_approval",
    ))
    .await;
}

#[tokio::test]
async fn words_on_what_was_taken_out() {
    answering::words_on_what_was_taken_out(&new("words_on_what_was_taken_out")).await;
}

#[tokio::test]
async fn ready_stop_and_drop() {
    answering::ready_stop_and_drop(&new("ready_stop_and_drop")).await;
}

#[tokio::test]
async fn another_way_and_back() {
    answering::another_way_and_back(|part| new(&format!("another_way_and_back-{part}"))).await;
}

#[tokio::test]
async fn done_only_when_the_contract_changed() {
    answering::done_only_when_the_contract_changed(|part| {
        new(&format!("done_only_when_the_contract_changed-{part}"))
    })
    .await;
}

#[tokio::test]
async fn saved_and_then_it_broke() {
    answering::saved_and_then_it_broke(|part| new(&format!("saved_and_then_it_broke-{part}")))
        .await;
}

#[tokio::test]
async fn the_owner_rewrites_a_line() {
    answering::the_owner_rewrites_a_line(|part| new(&format!("the_owner_rewrites_a_line-{part}")))
        .await;
}

#[tokio::test]
async fn read_gives_what_it_knows() {
    answering::read_gives_what_it_knows(|part| new(&format!("read_gives_what_it_knows-{part}")))
        .await;
}

#[tokio::test]
async fn a_sentence_without_its_mark() {
    answering::a_sentence_without_its_mark(&new("a_sentence_without_its_mark")).await;
}

#[tokio::test]
async fn times_go_on_after_a_restart() {
    answering::times_go_on_after_a_restart(&new("times_go_on_after_a_restart")).await;
}

#[tokio::test]
async fn records_without_their_time() {
    answering::records_without_their_time(&new("records_without_their_time")).await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn times_go_up_at_once() {
    answering::times_go_up_at_once(&new("times_go_up_at_once")).await;
}
