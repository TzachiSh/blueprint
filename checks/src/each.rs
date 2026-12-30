//! `todo` without a project: what it gives for each, and that one which hangs holds up no other.
//! Rule: contract/messages.md, "All projects in one ask".

use crate::{
    passes::Harness,
    planning::full,
    way_in::{CLI, PAGE, Quiet, open, seal},
};
use blueprint_core::{
    Core, Parts, VERSION,
    ports::{Done, Place, Refused, Store, Version},
};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, BTreeSet},
    future::pending,
    sync::{
        Arc, Mutex,
        atomic::{AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};

/// What happens to whoever reads the plans of a project.
#[derive(Clone, Copy, PartialEq)]
enum Way {
    Hangs,
    Fails,
    Takes(Duration),
}

type Ways = Arc<Mutex<BTreeMap<String, Way>>>;

/// A store in which some projects can't be read. A read of several stands still when one of them does, as in Dolt.
struct Trips<S>(S, Ways);

impl<S> Trips<S> {
    async fn at(&self, projects: &[&str]) -> Result<(), Refused> {
        let ways = self.1.lock().unwrap().clone();
        for way in projects.iter().filter_map(|one| ways.get(*one)) {
            match way {
                Way::Hangs => pending().await,
                Way::Fails => return Err(Refused::Busy("a page of the disk is gone".into())),
                Way::Takes(long) => tokio::time::sleep(*long).await,
            }
        }
        Ok(())
    }
}

impl<S: Store> Store for Trips<S> {
    async fn add(&self, done: Done, records: Vec<(Place, u64, Value)>) -> Result<(), Refused> {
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
        self.at(&[project]).await?;
        self.0.list(kind, project).await
    }
    async fn lists(
        &self,
        kind: &'static str,
        projects: &[&str],
    ) -> Result<Vec<(Place, Version)>, Refused> {
        self.at(projects).await?;
        self.0.lists(kind, projects).await
    }
    async fn find(&self, who: &str, id: &str) -> Result<Option<Done>, Refused> {
        self.0.find(who, id).await
    }
}

struct Many<S: Store> {
    core: Core<Trips<S>, Quiet>,
    owner: String,
    ways: Ways,
    n: AtomicU64,
}

/// The name of project `n`, in the order in which they are read.
fn name(n: usize) -> String {
    format!("p{n:02}")
}

impl<S: Store> Many<S> {
    /// So many projects, each with a plan that is with the owner.
    async fn new<H: Harness<Store = S>>(h: &H, projects: usize) -> Self {
        let ways = Ways::default();
        let store = Trips(open(h).await, ways.clone());
        let start = Core::open(store, Quiet, Parts::default()).await;
        let (core, key) = start.expect("it starts");
        let many = Self {
            core,
            owner: key.expect("the first start gives the owner's key"),
            ways,
            n: AtomicU64::new(0),
        };
        for project in (0..projects).map(name) {
            many.lets("page", PAGE, &project, &["read", "answer", "approve"])
                .await;
            many.lets("cli", CLI, &project, &["read", "write"]).await;
            many.sends(&project).await;
        }
        many
    }

    async fn ask(&self, (key, window): (&str, &str), ask: Value) -> Value {
        let mut ask = ask;
        ask["v"] = json!(VERSION);
        ask["id"] = json!(self.n.fetch_add(1, Ordering::SeqCst).to_string());
        self.core.ask(key, window, ask).await
    }

    async fn ok(&self, by: (&str, &str), ask: Value) -> Value {
        let mut answer = self.ask(by, ask).await;
        assert_eq!(answer["ok"], true, "{answer}");
        let fields = answer.as_object_mut().unwrap();
        fields.retain(|field, _| !["id", "ok"].contains(&field.as_str()));
        answer
    }

    async fn lets(&self, to: &str, key: &str, project: &str, can: &[&str]) {
        let args = json!({ "to": to, "can": can, "key": seal(key) });
        let grant = json!({ "do": "grant", "project": project, "args": args });
        self.ok((&self.owner, ""), grant).await;
    }

    async fn sends(&self, project: &str) {
        for (name, args) in [
            ("write", json!({ "rev": 0, "set": full() })),
            ("send", json!({ "rev": 1 })),
        ] {
            let ask = json!({ "do": name, "project": project, "plan": "x", "args": args });
            self.ok((CLI, "w1"), ask).await;
        }
    }

    /// From now on this happens to whoever reads these.
    fn trips(&self, projects: impl IntoIterator<Item = usize>, way: Way) {
        let projects = projects.into_iter().map(|n| (name(n), way));
        *self.ways.lock().unwrap() = projects.collect();
    }

    async fn all(&self, by: (&str, &str)) -> Value {
        self.ok(by, json!({ "do": "todo" })).await["projects"].clone()
    }

    /// What the page gets, and how long that took.
    async fn timed(&self) -> (Value, Duration) {
        let began = Instant::now();
        (self.all((PAGE, "")).await, began.elapsed())
    }

    /// The two asks that an older page sends for each project.
    async fn alone(&self, by: (&str, &str), project: &str) -> Value {
        let ask = |name: &str| json!({ "do": name, "project": project });
        json!({ "list": self.ok(by, ask("list")).await, "todo": self.ok(by, ask("todo")).await })
    }
}

/// The projects that were left out. Each has its reason and nothing else.
fn left_out(all: &Value) -> BTreeSet<String> {
    let all = all.as_object().unwrap().iter();
    let left = all.filter(|(_, one)| one.get("why").is_some());
    left.map(|(name, one)| {
        assert_eq!(one.as_object().unwrap().len(), 1, "{name}: {one}");
        assert_eq!(one["why"]["code"], "project_not_read", "{name}: {one}");
        name.clone()
    })
    .collect()
}

/// It says of each project what `list` and `todo` say of it alone.
pub async fn the_same_as_each_alone<H: Harness>(h: &H) {
    let many = Many::new(h, 3).await;
    // One without a plan, one that this page may only search, and one that is none of its business.
    many.lets("page", PAGE, "empty", &["read"]).await;
    many.lets("page", PAGE, "searched", &["search"]).await;
    many.lets("other", "key of other", "theirs", &["read"])
        .await;
    let page = (PAGE, "");
    let all = many.all(page).await;
    let names: Vec<&String> = all.as_object().unwrap().keys().collect();
    assert_eq!(names, ["empty", "p00", "p01", "p02"]);
    for (name, one) in all.as_object().unwrap() {
        assert_eq!(*one, many.alone(page, name).await, "{name}");
    }
    // Whoever writes has other work, and only as a window.
    let agent = many.all((CLI, "w2")).await;
    assert_eq!(agent["p01"], many.alone((CLI, "w2"), "p01").await);
    let nameless = many.all((CLI, "")).await;
    assert_eq!(nameless["p01"]["why"]["code"], "window_missing");
    // It is about no project, so nobody is heard there by it.
    let agent = &many.all(page).await["p01"]["list"]["result"][0]["agent"];
    many.all((CLI, "w1")).await;
    let after = &many.all(page).await["p01"]["list"]["result"][0]["agent"];
    assert_eq!(after, agent);
    // A wait is for one project. The owner's own key reads none.
    for args in [json!({ "wait": 1 }), json!({ "mark": "m" })] {
        let why = many.ask(page, json!({ "do": "todo", "args": args })).await["why"].clone();
        assert_eq!(
            (&why["code"], &why["field"]),
            (&json!("field_missing"), &json!("project"))
        );
    }
    assert_eq!(many.all((&many.owner, "")).await, json!({}));
}

/// The others come in time, with what is new in them, and the one that hangs is named.
pub async fn one_of_eighty_hangs<H: Harness>(h: &H) {
    let many = Many::new(h, 80).await;
    let (before, _) = many.timed().await;
    assert_eq!(left_out(&before), BTreeSet::new());
    for way in [Way::Hangs, Way::Fails] {
        many.trips([40], way);
        let approve = json!({ "saw": many.see("p07").await });
        let ask = json!({ "do": "approve", "project": "p07", "plan": "x", "args": approve });
        many.ask((PAGE, ""), ask).await;
        let (all, took) = many.timed().await;
        assert_eq!(left_out(&all), BTreeSet::from([name(40)]));
        assert_eq!(all["p07"], many.alone((PAGE, ""), "p07").await);
        assert_eq!(all["p07"]["todo"]["stages"]["x"], "approved");
        assert_eq!(all["p79"], before["p79"]);
        assert!(took < Duration::from_secs(5), "{took:?}");
    }
    many.trips([], Way::Hangs);
    let (all, took) = many.timed().await;
    assert_eq!(left_out(&all), BTreeSet::new());
    assert!(took < Duration::from_secs(1), "{took:?}");
}

impl<S: Store> Many<S> {
    async fn see(&self, project: &str) -> Value {
        let ask = json!({ "do": "read", "project": project, "plan": "x" });
        self.ok((PAGE, ""), ask).await["result"]["view"].clone()
    }
}

/// Ten that hang come first, and hold up none of those behind them. One that is only slow comes too.
pub async fn ten_hang_and_come_first<H: Harness>(h: &H) {
    let many = Many::new(h, 80).await;
    many.trips(0..10, Way::Hangs);
    let slow = Way::Takes(Duration::from_millis(600));
    many.ways.lock().unwrap().insert("aa-slow".into(), slow);
    many.lets("page", PAGE, "aa-slow", &["read"]).await;
    let (all, took) = many.timed().await;
    assert_eq!(left_out(&all), (0..10).map(name).collect());
    assert_eq!(all.as_object().unwrap().len(), 81);
    assert!(took < Duration::from_secs(6), "{took:?}");
}

/// When all of it is slow, that is no failure. When nothing comes, the whole ask is refused, before the page gives up on it.
pub async fn all_are_slow_or_hang<H: Harness>(h: &H) {
    let many = Many::new(h, 4).await;
    many.trips(0..4, Way::Takes(Duration::from_millis(700)));
    let (all, _) = many.timed().await;
    assert_eq!(left_out(&all), BTreeSet::new());
    many.trips(0..4, Way::Hangs);
    let began = Instant::now();
    let answer = many.ask((PAGE, ""), json!({ "do": "todo" })).await;
    assert_eq!(answer["why"]["code"], "store_busy", "{answer}");
    let took = began.elapsed();
    assert!(took < Duration::from_secs(10), "{took:?}");
}

/// A plan that can't be read is named in its project, and hides nothing.
pub async fn a_plan_that_cant_be_read<H: Harness>(h: &H) {
    let many = Many::new(h, 3).await;
    let before = many.all((PAGE, "")).await;
    let Many { core, n, owner, .. } = many;
    drop(core);
    let place = Place {
        kind: "plan",
        project: name(1),
        key: "x".into(),
    };
    h.spoil(&place).await.expect("the plan is there");
    let ways = Ways::default();
    let start = Core::open(Trips(open(h).await, ways.clone()), Quiet, Parts::default()).await;
    let core = start.expect("it starts").0;
    let many = Many {
        core,
        owner,
        ways,
        n,
    };
    let all = many.all((PAGE, "")).await;
    assert_eq!(all["p01"]["list"]["unreadable"], json!(["x"]));
    assert_eq!(all["p01"]["todo"]["unreadable"], json!(["x"]));
    assert_eq!(all["p00"]["todo"], before["p00"]["todo"]);
    assert_eq!(all["p02"]["todo"], before["p02"]["todo"]);
}
