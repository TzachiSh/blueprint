//! `todo` without a project, on the smallest store.

mod on_file;

use blueprint_checks::each;
use on_file::new;

#[tokio::test]
async fn the_same_as_each_alone() {
    each::the_same_as_each_alone(&new("the_same_as_each_alone")).await;
}

#[tokio::test]
async fn one_of_eighty_hangs() {
    each::one_of_eighty_hangs(&new("one_of_eighty_hangs")).await;
}

#[tokio::test]
async fn ten_hang_and_come_first() {
    each::ten_hang_and_come_first(&new("ten_hang_and_come_first")).await;
}

#[tokio::test]
async fn all_are_slow_or_hang() {
    each::all_are_slow_or_hang(&new("all_are_slow_or_hang")).await;
}

#[tokio::test]
async fn a_plan_that_cant_be_read() {
    each::a_plan_that_cant_be_read(&new("a_plan_that_cant_be_read")).await;
}
