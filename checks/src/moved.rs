//! The plans that the move of app/src/store/moves.rs has to bring over, as both sides make them by asks. The next pull
//! request takes this out with the move.

use crate::{
    answering::{decided, done, not},
    passes::Harness,
    planning::{AGENT, By, OWNER, full, line},
    way_in::World,
};
use blueprint_core::{VERSION, ports::Store};
use serde_json::{Value, json};
use std::{
    collections::BTreeMap,
    sync::atomic::{AtomicU64, Ordering},
    time::Duration,
};

const D: &str = "decisions/d";
const P: &str = "contract/new-one/p";

/// Project `p`, with one plan for each thing that can be on record.
pub struct Plans<S: Store> {
    world: World<S>,
    n: AtomicU64,
}

pub const ALL: [&str; 7] = [
    "approved", "back", "dropped", "own", "waits", "way", "words",
];

impl<S: Store> Plans<S> {
    pub async fn made<H: Harness<Store = S>>(h: &H) -> Self {
        let world = World::with_both(h).await;
        let n = AtomicU64::new(0);
        let all = Self { world, n };
        for plan in ALL {
            let write = json!({ "rev": 0, "set": full() });
            all.ask(AGENT, "write", plan, write).await;
            all.ask(AGENT, "send", plan, json!({ "rev": 1 })).await;
        }
        for plan in ["approved", "back", "dropped"] {
            let saw = all.see(plan).await["view"].clone();
            all.ask(OWNER, "approve", plan, json!({ "saw": saw })).await;
        }
        all.ask(OWNER, "drop", "dropped", json!({})).await;
        // The agent's own way, and another one that it did.
        all.choose("own", "a").await;
        let n = all.choose("way", "b").await;
        let set = json!({ D: decided("b", &["a"]), P: line("for b", "s2") });
        let rev = all.see("way").await["rev"].clone();
        let write = json!({ "rev": rev, "set": set });
        let rev = all.ask(AGENT, "write", "way", write).await["rev"].clone();
        let send = json!({ "rev": rev, "handled": [done(&n, "-")] });
        all.ask(AGENT, "send", "way", send).await;
        // They want back what they approved.
        let rev = all.see("back").await["rev"].clone();
        let write = json!({ "rev": rev, "set": { P: line("another", "s2") } });
        let rev = all.ask(AGENT, "write", "back", write).await["rev"].clone();
        all.ask(AGENT, "send", "back", json!({ "rev": rev })).await;
        let back = json!({ "on": P, "words": "Put it back", "back": true });
        all.ask(OWNER, "say", "back", back).await;
        // Words that were answered, and words that are open.
        let say = |words: &str| json!({ "on": P, "words": words });
        let n = all.ask(OWNER, "say", "words", say("shorter")).await["n"].clone();
        let send = json!({ "rev": 1, "handled": [not(&n, "it is short")] });
        all.ask(AGENT, "send", "words", send).await;
        all.ask(OWNER, "say", "words", say("and now?")).await;
        all
    }

    async fn ask(&self, (key, window): By, name: &str, plan: &str, args: Value) -> Value {
        let id = format!("moved-{}", self.n.fetch_add(1, Ordering::SeqCst));
        let ask = json!({ "v": VERSION, "id": id, "do": name, "project": "p", "plan": plan, "args": args });
        let answer = self.world.core.ask(key, window, ask).await;
        assert_eq!(answer["ok"], true, "{name} {plan}: {answer}");
        answer
    }

    async fn see(&self, plan: &str) -> Value {
        self.ask(OWNER, "read", plan, json!({})).await["result"].clone()
    }

    async fn choose(&self, plan: &str, way: &str) -> Value {
        let saw = self.see(plan).await["marks"][D].clone();
        let say = json!({ "on": D, "choose": way, "saw": saw });
        self.ask(OWNER, "say", plan, say).await["n"].clone()
    }

    /// What the owner reads of each plan.
    pub async fn reads(&self) -> BTreeMap<&'static str, Value> {
        let mut all = BTreeMap::new();
        for plan in ALL {
            all.insert(plan, self.see(plan).await);
        }
        all
    }

    /// Both sides go on with each plan that isn't dropped, and the agent sends a new one.
    pub async fn go_on(&self) {
        for plan in ALL.into_iter().filter(|plan| *plan != "dropped") {
            let say = json!({ "on": "plan", "words": "one more thing" });
            self.ask(OWNER, "say", plan, say).await;
            let rev = self.see(plan).await["rev"].clone();
            let write = json!({ "rev": rev, "set": { P: line("said anew", "s1") } });
            self.ask(AGENT, "write", plan, write).await;
        }
        let write = json!({ "rev": 0, "set": full() });
        self.ask(AGENT, "write", "late", write).await;
        self.ask(AGENT, "send", "late", json!({ "rev": 1 })).await;
    }

    async fn todo(&self, (key, window): By, args: &Value) -> Value {
        let id = format!("todo-{}", self.n.fetch_add(1, Ordering::SeqCst));
        let ask = json!({ "v": VERSION, "id": id, "do": "todo", "project": "p", "args": args });
        self.world.core.ask(key, window, ask).await
    }

    /// What the agent and the owner wait with.
    pub async fn marks(&self) -> [Value; 2] {
        let none = json!({});
        let agent = self.todo(AGENT, &none).await["mark"].clone();
        [agent, self.todo(OWNER, &none).await["mark"].clone()]
    }

    /// With the marks from before nobody gets an answer: for them nothing changed.
    pub async fn hears_nothing(&self, marks: &[Value; 2]) {
        for (by, mark) in [AGENT, OWNER].into_iter().zip(marks) {
            assert!(mark.is_string(), "{mark}");
            let args = json!({ "wait": 60, "mark": mark });
            let waits = tokio::time::timeout(Duration::from_secs(2), self.todo(by, &args));
            if let Ok(answer) = waits.await {
                panic!("{by:?} hears of the move: {answer}");
            }
        }
    }

    /// The plans that `list` names as unreadable.
    pub async fn unreadable(&self) -> Value {
        let ask = json!({ "v": VERSION, "id": "list", "do": "list", "project": "p" });
        let answer = self.world.core.ask(OWNER.0, OWNER.1, ask).await;
        answer["unreadable"].clone()
    }

    /// Another start on the same data, after something was done to it.
    pub async fn again<H: Harness<Store = S>>(self, h: &H, on: impl Future<Output = ()>) -> Self {
        let Self { world, n } = self;
        let world = world.again(h, on).await;
        Self { world, n }
    }
}
