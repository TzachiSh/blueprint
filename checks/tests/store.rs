//! The smallest store passes what every store has to pass.

mod on_file;

use blueprint_checks::passes::passes;
use on_file::new;

#[tokio::test(flavor = "multi_thread")]
async fn the_smallest_store_passes() {
    // A file for this run alone, so two runs at once don't share it. It stays when the store broke.
    let store = new(&std::process::id().to_string());
    if let Err(broke) = passes(&store).await {
        panic!("the store broke:\n{broke}\nIts file: {}", store.0.display());
    }
    let _ = std::fs::remove_file(&store.0);
}
