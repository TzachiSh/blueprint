//! How a step stands, on the smallest store.

mod on_file;

use blueprint_checks::reports;
use on_file::new;

#[tokio::test]
async fn step_is_reviewed_before_the_next() {
    reports::step_is_reviewed_before_the_next(&new("step_is_reviewed_before_the_next")).await;
}

#[tokio::test]
async fn a_step_that_came_back_says_why() {
    reports::a_step_that_came_back_says_why(&new("a_step_that_came_back_says_why")).await;
}

#[tokio::test]
async fn a_step_that_was_started() {
    reports::a_step_that_was_started(&new("a_step_that_was_started")).await;
}

#[tokio::test]
async fn stuck_and_an_answer() {
    reports::stuck_and_an_answer(&new("stuck_and_an_answer")).await;
}

#[tokio::test]
async fn an_answer_that_changes_the_plan() {
    reports::an_answer_that_changes_the_plan(&new("an_answer_that_changes_the_plan")).await;
}

#[tokio::test]
async fn only_an_answer_to_a_stuck_step_leaves_it_approved() {
    reports::only_an_answer_to_a_stuck_step_leaves_it_approved(|at| {
        new(&format!(
            "only_an_answer_to_a_stuck_step_leaves_it_approved_{at}"
        ))
    })
    .await;
}

#[tokio::test]
async fn an_answer_while_the_step_is_reported() {
    reports::an_answer_while_the_step_is_reported(|at| {
        new(&format!("an_answer_while_the_step_is_reported_{at}"))
    })
    .await;
}

#[tokio::test]
async fn late_report_is_refused() {
    reports::late_report_is_refused(&new("late_report_is_refused")).await;
}

#[tokio::test]
async fn the_build_waits_for_the_setup() {
    reports::the_build_waits_for_the_setup(&new("the_build_waits_for_the_setup")).await;
}

#[tokio::test]
async fn a_new_approval_keeps_what_is_accepted() {
    reports::a_new_approval_keeps_what_is_accepted(&new("a_new_approval_keeps_what_is_accepted"))
        .await;
}
