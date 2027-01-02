//! The list of the plans, on the smallest store.

mod on_file;

use blueprint_checks::list;
use on_file::new;

#[tokio::test]
async fn a_line_says_what_read_and_todo_say() {
    list::a_line_says_what_read_and_todo_say(&new("a_line_says_what_read_and_todo_say")).await;
}

#[tokio::test]
async fn each_gets_what_it_may_do() {
    list::each_gets_what_it_may_do(&new("each_gets_what_it_may_do")).await;
}

#[tokio::test]
async fn each_project_has_its_own_rights() {
    list::each_project_has_its_own_rights(&new("each_project_has_its_own_rights")).await;
}

#[tokio::test]
async fn a_later_page_says_start_again() {
    list::a_later_page_says_start_again(&new("a_later_page_says_start_again")).await;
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
async fn a_broken_plan_touches_no_other_project() {
    list::a_broken_plan_touches_no_other_project(&new("a_broken_plan_touches_no_other_project"))
        .await;
}

#[tokio::test]
async fn a_start_makes_all_lines_or_none() {
    list::a_start_makes_all_lines_or_none(&new("a_start_makes_all_lines_or_none")).await;
}
