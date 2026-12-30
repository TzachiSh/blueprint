//! Whether the agent that has a plan is there, as `list` and `read` say it.

use crate::{
    passes::Harness,
    planning::{AGENT, ANOTHER, By, OWNER, Plan},
    way_in::{CLI, seal},
};
use blueprint_core::{VERSION, ports::Store};
use serde_json::{Value, json};
use std::{future::Future, time::Duration};
use tokio::time::sleep;

impl<S: Store> Plan<S> {
    /// What the page hears. `read` and `list` say the same.
    async fn agent(&self) -> Value {
        let read = self.ok(OWNER, "read", json!({})).await["agent"].clone();
        let list = self.ok(OWNER, "list", json!({})).await;
        assert_eq!(list["result"][0]["agent"], read);
        let time = if read["is"] == "not heard" {
            "since"
        } else {
            "at"
        };
        assert!(read[time].is_u64(), "{read}");
        read
    }

    async fn is(&self, is: &str) {
        assert_eq!(self.agent().await["is"], is);
    }

    /// Waits as this one, as long as `meanwhile` runs, and then for its end.
    async fn waiting(&self, by: By, wait: u64, meanwhile: impl Future<Output = ()>) {
        let mark = self.ok(by, "todo", json!({})).await["mark"].clone();
        let args = json!({ "wait": wait, "mark": mark });
        let later = async {
            sleep(Duration::from_millis(200)).await;
            meanwhile.await;
        };
        tokio::join!(self.ask(by, "todo", args), later);
    }
}

pub async fn listening_seen_or_not_heard<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let before = plan.agent().await;
    assert_eq!(before["is"], "seen");
    plan.waiting(AGENT, 1, plan.is("listening")).await;
    let after = plan.agent().await;
    assert_eq!(after["is"], "seen");
    assert!(after["at"].as_u64() > before["at"].as_u64(), "{after}");
    // Two of its asks wait, and one of them ends.
    let both = async {
        plan.waiting(AGENT, 0, async {}).await;
        plan.is("listening").await;
    };
    plan.waiting(AGENT, 2, both).await;
    plan.is("seen").await;
    // The window that takes the plan is the one that counts.
    plan.ok(ANOTHER, "take", json!({})).await;
    plan.waiting(AGENT, 1, plan.is("seen")).await;
    plan.waiting(ANOTHER, 1, plan.is("listening")).await;
}

/// The news ends the wait of the agent, so it is only `seen`. By the time the page can tell that the approval was there for it.
pub async fn an_approval_while_it_waits<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let has_it = async || {
        let read = plan.ok(OWNER, "read", json!({})).await;
        let (agent, approved) = (&read["agent"], &read["result"]["approved"]);
        assert_eq!(agent["is"], "seen");
        agent["at"].as_u64().unwrap() >= approved["at"].as_u64().unwrap()
    };
    let approve = async || {
        let saw = plan.see().await["view"].clone();
        plan.ok(OWNER, "approve", json!({ "saw": saw })).await;
    };
    plan.waiting(AGENT, 30, approve()).await;
    assert!(has_it().await);
    // Opened again, and approved while nobody waits.
    plan.ok(OWNER, "say", json!({ "on": "plan", "stop": true }))
        .await;
    sleep(Duration::from_millis(20)).await;
    approve().await;
    assert!(!has_it().await);
    plan.ok(AGENT, "todo", json!({})).await;
    assert!(has_it().await);
}

/// After a new start: only its own window, in this project, and only when it may write.
pub async fn nobody_else_counts<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let Plan { world, n } = plan;
    let world = world.again(h, async {}).await;
    let plan = Plan { world, n };
    let start = plan.agent().await;
    assert_eq!(start["is"], "not heard");
    // The owner, also with the name of its window, and also when they wait.
    let owner: By = (OWNER.0, AGENT.1);
    plan.waiting(owner, 1, plan.is("not heard")).await;
    // Another window of the agent.
    plan.waiting(ANOTHER, 1, plan.is("not heard")).await;
    // The same window in another project, and in none.
    let grant = json!({ "to": "cli", "can": ["read", "search", "write"], "key": seal(CLI) });
    plan.world.own("grant", Some("q"), grant).await;
    let ask = |id: &str, more: Value| {
        let mut ask = json!({ "v": VERSION, "id": id, "do": "list" });
        ask.as_object_mut()
            .unwrap()
            .extend(more.as_object().cloned().unwrap());
        ask
    };
    let core = &plan.world.core;
    for (id, more) in [("a", json!({ "project": "q" })), ("b", json!({}))] {
        assert_eq!(core.ask(CLI, AGENT.1, ask(id, more)).await["ok"], true);
    }
    assert_eq!(plan.agent().await, start);
    // A key that nobody has.
    core.ask("nobody", AGENT.1, ask("c", json!({ "project": "p" })))
        .await;
    assert_eq!(plan.agent().await, start);
    plan.ok(AGENT, "list", json!({})).await;
    plan.is("seen").await;
}

pub async fn whoever_is_gone_doesnt_wait<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let mark = plan.ok(AGENT, "todo", json!({})).await["mark"].clone();
    let ask = json!({ "v": VERSION, "id": "w", "do": "todo", "project": "p", "args": { "wait": 60, "mark": mark } });
    let gone = async {
        sleep(Duration::from_millis(400)).await;
    };
    let core = &plan.world.core;
    let id = core.id(CLI, &ask);
    let waits = core.ask_as(&id, CLI, AGENT.1, ask, gone);
    let during = async {
        sleep(Duration::from_millis(200)).await;
        plan.is("listening").await;
    };
    let ended = tokio::time::timeout(Duration::from_secs(5), async {
        tokio::join!(waits, during)
    });
    ended.await.expect("it goes on waiting for nobody");
    plan.is("seen").await;
}
