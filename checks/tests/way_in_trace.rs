//! `no_text_in_the_trace`, alone in its program. `tracing` remembers for each line whether anybody listens,
//! so a story that asked before this one listened would leave the trace empty.

mod on_file;

use blueprint_checks::way_in;
use on_file::new;

#[tokio::test]
async fn no_text_in_the_trace() {
    way_in::no_text_in_the_trace(&new("trace")).await;
}
