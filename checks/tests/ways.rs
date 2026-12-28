//! The way that the owner chose last, on the smallest store.

mod on_file;

use blueprint_checks::ways::{self, Seen};
use on_file::new;

#[tokio::test]
async fn the_contract_is_for_another_way() {
    ways::the_contract_is_for_another_way(|part| new(&format!("another_way-{part}"))).await;
}

#[tokio::test]
async fn there_is_nothing_to_do() {
    ways::there_is_nothing_to_do(|part| new(&format!("nothing_to_do-{part}"))).await;
}

#[tokio::test]
async fn an_older_plan() {
    ways::an_older_plan(|part| new(&format!("older-{part}"))).await;
}

/// A short sample. A long one with new seeds: `WAYS=1000-9000 cargo test --test ways random_orders`
#[tokio::test]
async fn random_orders() {
    let seeds = std::env::var("WAYS").unwrap_or("0-20".into());
    let (from, to) = seeds.split_once('-').unwrap();
    let mut all = Seen::default();
    for seed in from.parse().unwrap()..to.parse().unwrap() {
        let seen = ways::random_orders(&new(&format!("random_orders-{from}")), seed).await;
        all.told += seen.told;
        all.quiet += seen.quiet;
        all.approved += seen.approved;
    }
    println!("{all:?}");
    assert!(all.told > 0 && all.quiet > 0 && all.approved > 0, "{all:?}");
}
