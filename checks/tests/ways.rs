//! The way that the owner chose last, on the smallest store.

mod on_file;

use blueprint_checks::ways::{self, Agent, Seen};
use on_file::new;

#[tokio::test]
async fn the_last_choice_counts() {
    ways::the_last_choice_counts(|part| new(&format!("last_choice-{part}"))).await;
}

#[tokio::test]
async fn their_own_sentence() {
    ways::their_own_sentence(|part| new(&format!("their_own-{part}"))).await;
}

#[tokio::test]
async fn what_blueprint_doesnt_notice() {
    ways::what_blueprint_doesnt_notice(|part| new(&format!("doesnt_notice-{part}"))).await;
}

#[tokio::test]
async fn an_older_plan() {
    ways::an_older_plan(|part| new(&format!("older-{part}"))).await;
}

/// A short sample. A long one with new seeds: `WAYS=1000-9000 cargo test --test ways random_`
async fn random_orders(agent: Agent) -> Seen {
    let seeds = std::env::var("WAYS").unwrap_or("0-10".into());
    let (from, to) = seeds.split_once('-').unwrap();
    let mut all = Seen::default();
    for seed in from.parse().unwrap()..to.parse().unwrap() {
        let store = new(&format!("random_orders-{agent:?}-{from}"));
        let seen = ways::random_orders(&store, seed, agent).await;
        all.told += seen.told;
        all.quiet += seen.quiet;
        all.same += seen.same;
        all.refused += seen.refused;
        all.late += seen.late;
        all.approved += seen.approved;
        all.parted += seen.parted;
        all.theirs += seen.theirs;
        all.idle += seen.idle;
    }
    println!("{agent:?}: {all:?}");
    assert!(all.told > 0 && all.quiet > 0 && all.same > 0, "{all:?}");
    assert!(all.approved > 0 && all.theirs > 0, "{all:?}");
    all
}

#[tokio::test]
async fn random_orders_of_a_careful_agent() {
    assert_eq!(random_orders(Agent::Careful).await.parted, 0);
}

#[tokio::test]
async fn random_orders_of_a_careless_agent() {
    random_orders(Agent::Careless).await;
}

#[tokio::test]
async fn random_orders_of_a_slow_agent() {
    let seen = random_orders(Agent::Slow).await;
    assert_eq!(seen.parted, 0);
    assert!(seen.refused > 0 && seen.late > 0, "{seen:?}");
}
