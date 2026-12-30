//! The list of the plans, on the smallest store.

mod on_file;

use blueprint_checks::list;
use on_file::new;

#[tokio::test]
async fn a_line_says_what_todo_says() {
    list::a_line_says_what_todo_says(&new("a_line_says_what_todo_says")).await;
}

#[tokio::test]
async fn what_waits_comes_first() {
    list::what_waits_comes_first(&new("what_waits_comes_first")).await;
}

#[tokio::test]
async fn done_ones_and_tokens() {
    list::done_ones_and_tokens(&new("done_ones_and_tokens")).await;
}

#[tokio::test]
async fn it_reads_no_whole_plan_and_ends() {
    list::it_reads_no_whole_plan_and_ends(&new("it_reads_no_whole_plan_and_ends")).await;
}

#[tokio::test]
async fn after_another_blueprint() {
    list::after_another_blueprint(&new("after_another_blueprint")).await;
}

#[tokio::test]
async fn beside_another_blueprint() {
    list::beside_another_blueprint(&new("beside_another_blueprint")).await;
}

#[tokio::test]
async fn a_start_goes_on_with_the_lines() {
    list::a_start_goes_on_with_the_lines(&new("a_start_goes_on_with_the_lines")).await;
}
