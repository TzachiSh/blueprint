//! The line that is saved beside each plan, on the smallest store.

mod on_file;

use blueprint_checks::list;
use on_file::new;

#[tokio::test]
async fn a_line_says_what_list_and_todo_say() {
    list::a_line_says_what_list_and_todo_say(&new("a_line_says_what_list_and_todo_say")).await;
}

#[tokio::test]
async fn a_start_makes_all_lines_or_none() {
    list::a_start_makes_all_lines_or_none(&new("a_start_makes_all_lines_or_none")).await;
}
