//! `no_secret_is_repeated`, alone in its program, for the reason that way_in_trace.rs gives.

mod on_file;

use blueprint_checks::refusals;
use on_file::new;

#[tokio::test]
async fn no_secret_is_repeated() {
    refusals::no_secret_is_repeated(|name| new(&name.replace(' ', "-"))).await;
}
