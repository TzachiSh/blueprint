//! Whether the agent that has a plan is there, as `list` and `read` say it.

use crate::{
    passes::Harness,
    planning::{AGENT, ANOTHER, By, OWNER, Plan, full},
    way_in::{CLI, seal},
};
use blueprint_core::{
    VERSION,
    ports::{After, Done, Line, Lined, Place, Record, Refused, Store, Version, Which},
};
use serde_json::{Value, json};
use std::{
    future::Future,
    pin::pin,
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
    time::Duration,
};
use tokio::{sync::Notify, time::sleep};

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
        plan.waiting(AGENT, 1, plan.is("listening")).await;
        plan.is("listening").await;
    };
    plan.waiting(AGENT, 4, both).await;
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

/// What is saved and gives it nothing to do doesn't end its wait, so nobody sees a gap in it. What gives it something
/// does.
pub async fn it_waits_through_what_isnt_for_it<H: Harness>(h: &H) {
    let mut set = full();
    set.insert(
        "setup/mail".into(),
        json!({ "name": "n", "what": "An account" }),
    );
    let plan = Plan::new(h).await;
    plan.ok(AGENT, "write", json!({ "rev": 0, "set": set }))
        .await;
    plan.ok(AGENT, "send", json!({ "rev": 1 })).await;
    let core = &plan.world.core;
    let n = AtomicU64::new(0);
    let other = async |key: &str, window: &str, what: &str, args: Value| {
        let id = format!("other-{}", n.fetch_add(1, Ordering::SeqCst));
        let ask = json!({ "v": VERSION, "id": id, "do": what, "project": "p", "plan": "z", "args": args });
        let answer = core.ask(key, window, ask).await;
        assert_eq!(answer["ok"], true, "{answer}");
        // Right after it, as a page does that heard the bell. And once it had the time to end.
        for _ in 0..2 {
            assert_eq!(plan.agent().await["is"], "listening", "after {what}");
            sleep(Duration::from_millis(30)).await;
        }
    };
    let mine = async |what: &str, args: Value| {
        plan.ok(OWNER, what, args).await;
        for _ in 0..2 {
            assert_eq!(plan.agent().await["is"], "listening", "after {what}");
            sleep(Duration::from_millis(30)).await;
        }
    };
    let mark = plan.ok(AGENT, "todo", json!({})).await["mark"].clone();
    let over = AtomicBool::new(false);
    let wait = async {
        let answer = plan.ask(AGENT, "todo", json!({ "wait": 60, "mark": mark }));
        let answer = answer.await;
        over.store(true, Ordering::SeqCst);
        answer
    };
    let meanwhile = async {
        sleep(Duration::from_millis(200)).await;
        let (key, window) = ANOTHER;
        other(key, window, "write", json!({ "rev": 0, "set": full() })).await;
        other(key, window, "send", json!({ "rev": 1 })).await;
        for words in ["one", "two", "three"] {
            other(
                OWNER.0,
                OWNER.1,
                "say",
                json!({ "on": "plan", "words": words }),
            )
            .await;
        }
        other(OWNER.0, OWNER.1, "drop", json!({})).await;
        // On its own plan: looked at, approved while the setup is missing, and stopped.
        let see = plan.see().await;
        let seen = json!({ "on": "decisions/d", "seen": true, "saw": see["marks"]["decisions/d"] });
        mine("say", seen).await;
        let saw = plan.see().await["view"].clone();
        mine("approve", json!({ "saw": saw })).await;
        mine("say", json!({ "on": "plan", "stop": true })).await;
        assert!(!over.load(Ordering::SeqCst));
        plan.ok(OWNER, "say", json!({ "on": "plan", "words": "for you" }))
            .await;
    };
    let both = async { tokio::join!(wait, meanwhile).0 };
    let answer = tokio::time::timeout(Duration::from_secs(20), both).await;
    let answer = answer.expect("the words didn't end its wait");
    assert_eq!(
        answer["result"][0]["what"][0]["words"], "for you",
        "{answer}"
    );
    assert_eq!(answer["stages"]["z"], "dropped", "it has the newest");
    plan.is("seen").await;
    // The end of its plan is news too, also when there is nothing else to do.
    let handled =
        json!([{ "n": answer["result"][0]["what"][0]["line"], "did": "not", "how": "Not now" }]);
    let rev = plan.see().await["rev"].clone();
    plan.ok(AGENT, "send", json!({ "rev": rev, "handled": handled }))
        .await;
    assert_eq!(plan.ok(AGENT, "todo", json!({})).await["result"], json!([]));
    let drop = async { drop(plan.ok(OWNER, "drop", json!({})).await) };
    let mark = plan.ok(AGENT, "todo", json!({})).await["mark"].clone();
    let wait = plan.ask(AGENT, "todo", json!({ "wait": 60, "mark": mark }));
    let both = async {
        tokio::join!(wait, async {
            sleep(Duration::from_millis(200)).await;
            drop.await
        })
        .0
    };
    let answer = tokio::time::timeout(Duration::from_secs(20), both).await;
    assert_eq!(answer.expect("its plan is over")["stages"]["x"], "dropped");
}

/// Counts how often the plans of a project are read whole, and how often only their numbers.
struct Counts<S>(S, Arc<Reads>);
#[derive(Default)]
struct Reads {
    whole: AtomicU64,
    numbers: AtomicU64,
    /// The next look at the numbers has them, and gives them only after `goes_on`.
    is_held: AtomicBool,
    goes_on: Notify,
    /// The next look at the numbers is refused.
    is_refused: AtomicBool,
}
impl<S: Store> Store for Counts<S> {
    async fn add(&self, done: Done, records: Vec<Record>) -> Result<(), Refused> {
        self.0.add(done, records).await
    }
    async fn get(&self, place: &Place, at: Option<u64>) -> Result<Option<Version>, Refused> {
        self.0.get(place, at).await
    }
    async fn list(
        &self,
        kind: &'static str,
        project: &str,
    ) -> Result<Vec<(String, Version)>, Refused> {
        self.1.whole.fetch_add(1, Ordering::SeqCst);
        self.0.list(kind, project).await
    }
    async fn numbers(
        &self,
        kind: &'static str,
        project: &str,
    ) -> Result<Vec<(String, u64)>, Refused> {
        let numbers = self.0.numbers(kind, project).await;
        self.1.numbers.fetch_add(1, Ordering::SeqCst);
        if self.1.is_held.swap(false, Ordering::SeqCst) {
            self.1.goes_on.notified().await;
        }
        match self.1.is_refused.swap(false, Ordering::SeqCst) {
            true => Err(Refused::Busy("it is away".into())),
            false => numbers,
        }
    }
    async fn lines(&self, projects: &[String], which: Which) -> Result<Vec<Lined>, Refused> {
        self.0.lines(projects, which).await
    }
    async fn unlined(
        &self,
        made_by: &str,
        after: After,
        most: usize,
    ) -> Result<Vec<(Place, Version)>, Refused> {
        self.0.unlined(made_by, after, most).await
    }
    async fn line(&self, lines: Vec<(Place, u64, Line)>) -> Result<(), Refused> {
        self.0.line(lines).await
    }
    async fn find(&self, who: &str, id: &str) -> Result<Option<Done>, Refused> {
        self.0.find(who, id).await
    }
}

struct Counting<'a, H>(&'a H, Arc<Reads>);
impl<H: Harness> Harness for Counting<'_, H> {
    type Store = Counts<H::Store>;
    async fn open(&self) -> Result<Self::Store, String> {
        Ok(Counts(self.0.open().await?, self.1.clone()))
    }
    async fn spoil(&self, place: &Place) -> Result<(), String> {
        self.0.spoil(place).await
    }
}

/// While somebody saves in another project, an agent and the page that wait look, and read no plan whole. What is for
/// them still ends their wait, also when it is saved during a look, and so does another right, which changes no plan.
/// When the store can't say whether something changed, they hear that.
pub async fn it_reads_no_plan_for_another_project<H: Harness>(h: &H) {
    let reads = Arc::new(Reads::default());
    let plan = Plan::sent(&Counting(h, reads.clone())).await;
    let world = &plan.world;
    let both = json!({ "to": "cli", "can": ["read", "write"] });
    world.own("grant", Some("q"), both).await;
    let whole = || reads.whole.load(Ordering::SeqCst);
    let looks = || reads.numbers.load(Ordering::SeqCst);
    let until = async |what: &str, is: &dyn Fn() -> bool| {
        let is_so = async {
            while !is() {
                sleep(Duration::from_millis(5)).await;
            }
        };
        let is_so = tokio::time::timeout(Duration::from_secs(20), is_so).await;
        is_so.unwrap_or_else(|_| panic!("{what}: {} whole, {} numbers", whole(), looks()));
    };
    let over = AtomicU64::new(0);
    // It reads them whole twice: for its mark, and as its wait begins.
    let waits = async |by: By| {
        let mark = plan.ok(by, "todo", json!({})).await["mark"].clone();
        let args = json!({ "wait": 60, "mark": mark });
        let answer = plan.ok(by, "todo", args).await;
        over.fetch_add(1, Ordering::SeqCst);
        answer
    };
    let save = async |project: &str, name: &str| {
        let ask = json!({ "v": VERSION, "id": name, "do": "write", "project": project,
            "plan": name, "args": { "rev": 0, "set": full() } });
        let answer = world.core.ask(ANOTHER.0, ANOTHER.1, ask).await;
        assert_eq!(answer["ok"], true, "{answer}");
    };
    let first = whole();
    // The page begins once the agent has gone on waiting through a plan of another window in its own project.
    let page = async {
        until("the agent waits", &|| whole() == first + 2).await;
        save("p", "z").await;
        until("the agent saw it", &|| whole() == first + 3).await;
        waits(OWNER).await
    };
    let meanwhile = async {
        until("the page waits", &|| whole() == first + 5).await;
        let before = whole();
        for n in 0..5 {
            let looked = looks();
            save("q", &format!("q{n}")).await;
            until("both look at the numbers", &|| looks() >= looked + 2).await;
        }
        assert_eq!(whole(), before, "plans were read whole for another project");
        assert_eq!(over.load(Ordering::SeqCst), 0);
        plan.ok(OWNER, "say", json!({ "on": "plan", "words": "for you" }))
            .await;
    };
    let all = async { tokio::join!(waits(AGENT), page, meanwhile) };
    let all = tokio::time::timeout(Duration::from_secs(20), all).await;
    let (agent, page, ()) = all.expect("the words didn't end both waits");
    let words = &agent["result"][0]["what"][0]["words"];
    assert_eq!(words, "for you", "{agent}");
    assert_eq!(agent["mark"], page["mark"], "both have the newest");
    // Without `write` the same plans are other news.
    let handled =
        json!([{ "n": agent["result"][0]["what"][0]["line"], "did": "not", "how": "Not now" }]);
    let rev = plan.see().await["rev"].clone();
    plan.ok(AGENT, "send", json!({ "rev": rev, "handled": handled }))
        .await;
    let mark = plan.ok(AGENT, "todo", json!({})).await["mark"].clone();
    // Once it begins to look, whatever is saved ends its wait. So nothing here has to pause.
    let wait = async |mark: &Value, meanwhile: &mut (dyn Future<Output = ()> + Unpin)| {
        let args = json!({ "wait": 60, "mark": mark });
        let before = whole();
        let meanwhile = async {
            until("the agent waits again", &|| whole() == before + 1).await;
            meanwhile.await;
        };
        let both = async { tokio::join!(plan.ask(AGENT, "todo", args), meanwhile).0 };
        tokio::time::timeout(Duration::from_secs(20), both).await
    };
    let mut taken = pin!(async {
        let write = json!({ "from": "cli", "can": ["write"] });
        world.own("revoke", Some("p"), write).await;
    });
    let answer = wait(&mark, &mut taken).await;
    let answer = answer.expect("the right that was taken didn't end its wait");
    assert_eq!(answer["mark"], mark, "no plan changed");
    let write = json!({ "to": "cli", "can": ["write"] });
    world.own("grant", Some("p"), write).await;

    // The words come after it has read the numbers, and before it sleeps again.
    let mut between = pin!(async {
        let looked = looks();
        reads.is_held.store(true, Ordering::SeqCst);
        save("q", "held").await;
        until("it has the numbers", &|| looks() == looked + 1).await;
        plan.ok(OWNER, "say", json!({ "on": "plan", "words": "just now" }))
            .await;
        reads.goes_on.notify_one();
    });
    let answer = wait(&mark, &mut between).await;
    let answer = answer.expect("it slept through what was saved during its look");
    let words = &answer["result"][0]["what"][0]["words"];
    assert_eq!(words, "just now", "{answer}");

    let mark = answer["mark"].clone();
    let mut refused = pin!(async {
        reads.is_refused.store(true, Ordering::SeqCst);
        save("q", "refused").await;
    });
    let answer = wait(&mark, &mut refused).await;
    let answer = answer.expect("it slept on, though the store didn't answer");
    assert_eq!(answer["why"]["code"], "store_busy", "{answer}");
}

/// Its helpers build while it waits. When the owner opens the plan, it hears at once that nobody may build now.
pub async fn it_hears_that_it_can_no_longer_build<H: Harness>(on: impl Fn(&str) -> H) {
    for what in ["stop", "sentence"] {
        let plan = Plan::sent(&on(what)).await;
        let saw = plan.see().await["view"].clone();
        plan.ok(OWNER, "approve", json!({ "saw": saw })).await;
        let before = plan.ok(AGENT, "todo", json!({})).await;
        assert_eq!(before["result"][0]["what"][0]["build"], json!(["s1"]));
        let place = "contract/new-one/p";
        let say = match what {
            "stop" => json!({ "on": "plan", "stop": true }),
            _ => {
                let saw = plan.see().await["marks"][place].clone();
                json!({ "on": place, "says": "Kept for ever", "saw": saw })
            }
        };
        let args = json!({ "wait": 60, "mark": before["mark"] });
        let waits = plan.ask(AGENT, "todo", args);
        let speaks = async {
            sleep(Duration::from_millis(200)).await;
            plan.is("listening").await;
            plan.ok(OWNER, "say", say).await;
        };
        let both = async { tokio::join!(waits, speaks).0 };
        let answer = tokio::time::timeout(Duration::from_secs(5), both).await;
        let answer = answer.unwrap_or_else(|_| panic!("it didn't hear the {what}"));
        // Nothing to build any more, and why.
        match what {
            "stop" => {
                assert_eq!(answer["result"], json!([]), "{answer}");
                assert_eq!(answer["stages"]["x"], "with the owner", "{answer}");
                let see = plan.see().await;
                assert!(see["stopped"].is_object(), "{see}");
            }
            _ => {
                let what = &answer["result"][0]["what"];
                assert_eq!(what[0]["words"], "Kept for ever", "{answer}");
                assert!(
                    what.as_array()
                        .unwrap()
                        .iter()
                        .all(|x| x["build"].is_null())
                );
            }
        }
    }
}

/// After a new start: only its own window, in this project, and only when it may write.
pub async fn nobody_else_counts<H: Harness>(h: &H) {
    let plan = Plan::sent(h).await;
    let Plan { world, name, n } = plan;
    let world = world.again(h, async {}).await;
    let plan = Plan { world, name, n };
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
