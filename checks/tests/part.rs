//! One part of a plan, on the smallest store.

mod on_file;

use blueprint_checks::part;
use on_file::new;

#[tokio::test]
async fn one_part_of_a_plan() {
    part::one_part_of_a_plan(&new("one_part_of_a_plan")).await;
}

#[tokio::test]
async fn a_part_that_was_taken_out() {
    part::a_part_that_was_taken_out(&new("a_part_that_was_taken_out")).await;
}
