//! The stories of the way in, on the smallest store. `no_text_in_the_trace` is in way_in_trace.rs.

mod on_file;

use blueprint_checks::way_in;
use on_file::new;

#[tokio::test]
async fn another_version() {
    way_in::another_version(&new("version")).await;
}

#[tokio::test]
async fn depth_and_numbers() {
    way_in::depth_and_numbers(&new("depth")).await;
}

#[tokio::test]
async fn the_other_limits() {
    way_in::the_other_limits(&new("limits")).await;
}

#[tokio::test]
async fn a_refusal_names_the_field_and_not_what_was_written() {
    way_in::a_refusal_names_the_field_and_not_what_was_written(&new("field")).await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn two_first_starts() {
    for round in 0..6 {
        way_in::two_first_starts(&new(&format!("starts-{round}"))).await;
    }
}

#[tokio::test]
async fn table_that_cant_be_read() {
    way_in::table_that_cant_be_read(&new("table")).await;
}

#[tokio::test]
async fn grants() {
    let on = new("grants");
    let keys = way_in::grants(&on).await;
    // No key is ever in the store: only its hash.
    let kept = std::fs::read_to_string(&on.0).unwrap();
    assert!(kept.contains("sha256:") && keys.len() == 4);
    for key in keys {
        assert!(!kept.contains(&key), "a key is in the store");
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn asks_at_once() {
    way_in::asks_at_once(&new("at-once")).await;
}

// The clock of these three goes on only when everybody waits. So nobody waits for real, and a slow computer is no reason
// to be red.

#[tokio::test(start_paused = true)]
async fn the_later_ask_counts() {
    way_in::the_later_ask_counts(|name| new(&format!("later-{name}"))).await;
}

#[tokio::test(start_paused = true)]
async fn what_is_taken_back_counts_in_line() {
    way_in::what_is_taken_back_counts_in_line(|name| new(&format!("back-{name}"))).await;
}

#[tokio::test(start_paused = true)]
async fn nobody_waits_for_ever() {
    way_in::nobody_waits_for_ever(&new("waits")).await;
}

#[tokio::test]
async fn a_busy_store() {
    way_in::a_busy_store(&new("busy")).await;
}

#[tokio::test]
async fn a_start_without_the_store() {
    way_in::a_start_without_the_store(&new("a_start_without_the_store")).await;
}

#[tokio::test]
async fn each_fault_of_a_key_has_its_code() {
    way_in::each_fault_of_a_key_has_its_code(&new("codes")).await;
}
