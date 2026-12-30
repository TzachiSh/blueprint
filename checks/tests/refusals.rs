//! What a refusal says, on the smallest store.

mod on_file;

use blueprint_checks::refusals;
use on_file::new;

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

#[tokio::test]
async fn the_owner_reads_what_is_open_in_words() {
    refusals::the_owner_reads_what_is_open_in_words(&new("the_owner_reads_what_is_open_in_words"))
        .await;
}

#[tokio::test]
async fn the_facts_repeat_nothing_of_the_ask() {
    refusals::the_facts_repeat_nothing_of_the_ask(&new("the_facts_repeat_nothing_of_the_ask"))
        .await;
}
