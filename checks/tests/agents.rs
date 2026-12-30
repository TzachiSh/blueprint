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
