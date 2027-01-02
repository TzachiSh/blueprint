//! Whether the agent that has a plan is there, on the smallest store.

mod on_file;

use blueprint_checks::agents;
use on_file::new;

#[tokio::test]
async fn listening_seen_or_not_heard() {
    agents::listening_seen_or_not_heard(&new("listening_seen_or_not_heard")).await;
}

#[tokio::test]
async fn an_approval_while_it_waits() {
    agents::an_approval_while_it_waits(&new("an_approval_while_it_waits")).await;
}

#[tokio::test]
async fn nobody_else_counts() {
    agents::nobody_else_counts(&new("nobody_else_counts")).await;
}

#[tokio::test]
async fn whoever_is_gone_doesnt_wait() {
    agents::whoever_is_gone_doesnt_wait(&new("whoever_is_gone_doesnt_wait")).await;
}

#[tokio::test]
async fn it_waits_through_what_isnt_for_it() {
    agents::it_waits_through_what_isnt_for_it(&new("it_waits_through_what_isnt_for_it")).await;
}

#[tokio::test]
async fn it_hears_that_it_can_no_longer_build() {
    agents::it_hears_that_it_can_no_longer_build(|at| new(&format!("no_longer_{at}"))).await;
}

#[tokio::test]
async fn it_reads_no_plan_for_another_project() {
    let on = new("it_reads_no_plan_for_another_project");
    agents::it_reads_no_plan_for_another_project(&on).await;
}
