//! The checks that need Docker. scripts/up.sh runs them, on a Dolt of its own.
//! The store is the one in the settings of `BLUEPRINT_HOME`, and it has to be empty.

use crate::{config, store::Dolt};
use blueprint_checks::passes::{Harness, passes};
use blueprint_core::ports::{Done, Place, Store};
use serde_json::json;
use sqlx::Connection;

struct OnDolt(String);

fn dolt() -> OnDolt {
    OnDolt(config::read().expect("the settings of the check").store)
}

impl Harness for OnDolt {
    type Store = Dolt;
    async fn open(&self) -> Result<Dolt, String> {
        Dolt::open(&self.0).await.map_err(|e| e.to_string())
    }
    async fn spoil(&self, place: &Place) -> Result<(), String> {
        let said = |e: sqlx::Error| e.to_string();
        let mut dolt = sqlx::MySqlConnection::connect(&self.0)
            .await
            .map_err(said)?;
        let spoil = sqlx::query(
            "update records set value = '{broken' where kind = ? and project = ? and name = ?
             order by n desc limit 1",
        );
        let spoil = spoil
            .bind(place.kind.as_bytes())
            .bind(place.project.as_bytes())
            .bind(place.key.as_bytes());
        let spoiled = spoil.execute(&mut dolt).await.map_err(said)?;
        (spoiled.rows_affected() == 1)
            .then_some(())
            .ok_or_else(|| "no such record".into())
    }
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs Docker: scripts/up.sh"]
async fn dolt_passes() {
    if let Err(broke) = passes(&dolt()).await {
        panic!("the store on Dolt broke:\n{broke}");
    }
}

fn kept() -> (Place, Done) {
    let place = Place {
        kind: "plan",
        project: "restart".into(),
        key: "a".into(),
    };
    let done = Done {
        who: "w".into(),
        id: "before-the-restart".into(),
        mark: "its mark".into(),
        answer: json!({"ok": true, "says": "kept"}),
    };
    (place, done)
}

/// scripts/up.sh restarts the container between this one and the next.
#[tokio::test]
#[ignore = "needs Docker: scripts/up.sh"]
async fn before_a_restart_of_dolt() {
    let store = dolt().open().await.expect("Dolt opens");
    let (place, done) = kept();
    let first = store.add(done.clone(), vec![(place.clone(), 0, json!("first"))]);
    first.await.expect("the first save gets in");
    let second = Done {
        id: "the second".into(),
        ..done
    };
    let second = store.add(second, vec![(place, 1, json!("second"))]);
    second.await.expect("the second save gets in");
}

#[tokio::test]
#[ignore = "needs Docker: scripts/up.sh"]
async fn after_a_restart_of_dolt() {
    let store = dolt().open().await.expect("Dolt opens");
    let (place, done) = kept();
    let newest = store.get(&place, None).await.expect("get");
    let old = store.get(&place, Some(1)).await.expect("get");
    let said = |v: Option<blueprint_core::ports::Version>| v.map(|v| (v.n, v.value));
    assert_eq!(said(newest), Some((2, Some(json!("second")))));
    assert_eq!(said(old), Some((1, Some(json!("first")))));
    let found = store.find(&done.who, &done.id).await.expect("find");
    assert_eq!(
        found.map(|d| (d.mark, d.answer)),
        Some((done.mark, done.answer))
    );
}
