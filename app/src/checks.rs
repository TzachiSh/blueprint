//! The checks that need Docker. scripts/up.sh runs them, on a Dolt of its own.
//! The store is the one in the settings of `BLUEPRINT_HOME`, and it has to be empty.

use crate::{config, store::Dolt};
use blueprint_checks::{
    moved::Plans,
    passes::{Harness, passes},
};
use blueprint_core::ports::{Done, Place, Refused, Store, Version};
use serde_json::{Value, json};
use sqlx::{Connection, MySqlConnection, Row, mysql::MySqlRow};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs::{self, File},
    io::Write,
    time::Duration,
};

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
            "update plans set value = '{broken' where kind = ? and project = ? and name = ?",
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
    assert_eq!(said(newest), Some((2, Some(json!("second")))));
    assert_eq!(said(old), Some((1, Some(json!("first")))));
    let found = store.find(&done.who, &done.id).await.expect("find");
    assert_eq!(
        found.map(|d| (d.mark, d.answer)),
        Some((done.mark, done.answer))
    );
}

fn said(version: Option<Version>) -> Option<(u64, Option<Value>)> {
    version.map(|version| (version.n, version.value))
}

fn place(kind: &'static str, project: &str, key: &str) -> Place {
    Place {
        kind,
        project: project.into(),
        key: key.into(),
    }
}

fn ask(who: &str, id: &str, answer: Value) -> Done {
    Done {
        who: who.into(),
        id: id.into(),
        mark: "its mark".into(),
        answer,
    }
}

/// Behind the store's back.
async fn beside(address: &str) -> MySqlConnection {
    MySqlConnection::connect(address).await.expect("Dolt")
}

async fn texts(dolt: &mut MySqlConnection, query: &'static str) -> Vec<String> {
    let rows = sqlx::raw_sql(query).fetch_all(dolt).await.expect(query);
    // A name is bytes, and here it is read as the text that it is.
    let text = |row: &MySqlRow| row.get_unchecked(0);
    rows.iter().map(text).collect()
}

/// Another database on the same Dolt.
async fn database(name: &'static str, make: &'static str) -> OnDolt {
    let OnDolt(address) = dolt();
    let mut dolt = beside(&address).await;
    let made = sqlx::raw_sql(make).execute(&mut dolt);
    made.await.expect("a database of its own");
    let (server, _) = address.rsplit_once('/').expect("an address");
    OnDolt(format!("{server}/{name}"))
}

/// The connection and the id are in the commit. No text is, no key and no answer: only a plan and a project may be pushed.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs Docker: scripts/up.sh"]
async fn each_save_is_one_commit() {
    let on = database("commits", "create database commits").await;
    let store = on.open().await.expect("Dolt opens");
    const SECRET: &str = "a sentence of the owner";
    let (plan, project) = (place("plan", "p", "a"), place("project", "p", ""));
    let access = place("access", "", "");
    let id = "two\nlines";
    let saves = [
        ("page/", "one", vec![(plan.clone(), 0, json!(SECRET))]),
        (
            "cli/w1",
            id,
            vec![
                (plan.clone(), 1, json!([SECRET])),
                (project, 0, json!(SECRET)),
            ],
        ),
        ("owner/", "keys", vec![(access.clone(), 0, json!(SECRET))]),
        ("owner/", "more", vec![(access.clone(), 1, json!([SECRET]))]),
    ];
    for (who, id, records) in saves {
        let save = store.add(ask(who, id, json!(SECRET)), records);
        save.await.expect("a save");
    }
    // What is refused leaves no commit.
    let late = store.add(ask("page/", "late", json!(0)), vec![(plan, 1, json!(0))]);
    assert!(matches!(late.await, Err(Refused::First)));

    let mut dolt = beside(&on.0).await;
    let log = "select concat(committer, ': ', message) from dolt_log order by commit_order desc";
    let log = texts(&mut dolt, log).await;
    let should = [
        r#"owner: ask "more" of "owner/"
access "" "", version 2"#,
        r#"owner: ask "keys" of "owner/"
access "" "", version 1"#,
        r#"cli: ask "two\nlines" of "cli/w1"
plan "p" "a", version 2
project "p" "", version 1"#,
        r#"page: ask "one" of "page/"
plan "p" "a", version 1"#,
    ];
    assert_eq!(log[..4], should);
    // Before them: the tables, and the beginning of the database.
    assert_eq!(log.len(), 6, "{log:?}");
    let tables = texts(&mut dolt, "select distinct table_name from dolt_diff").await;
    let tables: BTreeSet<&str> = tables.iter().map(String::as_str).collect();
    assert_eq!(tables, BTreeSet::from(["dolt_ignore", "plans"]));
    let left = "select table_name from dolt_status";
    assert_eq!(texts(&mut dolt, left).await, Vec::<String>::new());
    // The versions of the connections are there, though no commit has them.
    let old = store.get(&access, Some(1)).await.expect("get");
    assert_eq!(said(old), Some((1, Some(json!(SECRET)))));
}

/// Two start at once on a database that is new, and on one where a start was cut off. Both open, and have the same plans.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs Docker: scripts/up.sh"]
async fn two_starts_at_once() {
    let new = database("from_nothing", "create database from_nothing").await;
    let cut = database("cut_off", "create database cut_off").await;
    let mut dolt = beside(&cut.0).await;
    for file in [
        include_str!("store/sql/tables/ignored.sql"),
        include_str!("store/sql/tables/plans.sql"),
    ] {
        sqlx::raw_sql(file).execute(&mut dolt).await.expect(file);
    }
    for on in [new, cut] {
        let (one, other) = tokio::join!(on.open(), on.open());
        let (one, other) = (one.expect("one opens"), other.expect("the other opens"));
        let a = place("plan", "p", "a");
        let first = one.add(ask("cli/w", "1", json!(0)), vec![(a.clone(), 0, json!(1))]);
        first.await.expect("a save of the one");
        let next = other.add(ask("cli/w", "2", json!(0)), vec![(a.clone(), 1, json!(2))]);
        next.await.expect("a save of the other on top of it");
        let newest = one.get(&a, None).await.expect("get");
        assert_eq!(said(newest), Some((2, Some(json!(2)))));
    }
}

/// The plans as the Blueprint before the move saved them, beside its empty tables. All of them get their new form or
/// none does, whenever the start is cut off, and nothing else of them changes.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs Docker: scripts/up.sh"]
async fn the_plans_move() {
    let on = database("moves", "create database moves").await;
    let plans = Plans::made(&on).await;
    let before = plans.reads().await;
    let number = "select concat(name, ' ', n) from plans where kind = 'plan' and project = 'p' order by name";
    let mut dolt = beside(&on.0).await;
    let broken = "insert into plans (kind, project, name, n, value, who, id) values ('plan', 'p', 'bad', 1, '{broken', 'cli/w', '1')";
    sqlx::raw_sql(broken)
        .execute(&mut dolt)
        .await
        .expect(broken);
    let new = records(&mut dolt).await;
    let numbers = texts(&mut dolt, number).await;
    let marks = plans.marks().await;
    assert_eq!(new["way"]["took"]["decisions/d"]["way"], "b");
    assert_eq!(new["own"]["took"]["decisions/d"]["way"], "a");
    assert_eq!(new["back"]["wants"]["contract/new-one/p"]["says"], "p");

    // What each plan had then: `wants` and `took` only with something in them, of a way that the agent did nothing, and of
    // a wish not whether the line stays.
    let mut old = new.clone();
    for (name, record) in &mut old {
        let record = record.as_object_mut().expect("a record");
        if name == "back" {
            let wish = record["wants"]["contract/new-one/p"].as_object_mut();
            assert!(wish.expect("their wish").remove("stays").is_some());
        } else {
            record.remove("wants");
        }
        if name != "own" {
            record.remove("took");
        }
    }
    let mut late = old.clone();
    let way = late.get_mut("way").expect("the plan `way`");
    let done = way["lines"][0]["said"].as_object_mut();
    assert!(done.expect("a line").remove("handled_rev").is_some());
    for file in [
        "create table records (kind varbinary(16), n bigint unsigned, value longtext)",
        "create table done (who varbinary(1024), id varbinary(800))",
        "insert ignore into dolt_ignore values ('records', true), ('done', true), ('dolt_schemas', true)",
        "create trigger done_closed before insert on done for each row begin \
         signal sqlstate '45000' set message_text = 'closed'; end",
        // No connection has anything in this project any more.
        "insert into plans (kind, project, name, n, value, who, id) select kind, 'left', name, n, value, who, id from plans where name = 'waits'",
    ] {
        sqlx::raw_sql(file).execute(&mut dolt).await.expect(file);
    }
    let left = old["waits"].clone();
    put(&mut dolt, "left", "waits", &left).await;

    // A table with rows, and a plan that can't be moved: Blueprint names it, doesn't open, and changes nothing.
    put_all(&mut dolt, &late).await;
    let row = "insert into records values ('plan', 1, 'x')";
    sqlx::raw_sql(row).execute(&mut dolt).await.expect(row);
    let no = on.open().await.err().expect("a table with rows");
    assert!(no.contains("`records`"), "{no}");
    assert_eq!(records(&mut dolt).await, late);
    let empty = "delete from records";
    sqlx::raw_sql(empty).execute(&mut dolt).await.expect(empty);
    let no = on.open().await.err().expect("a plan that can't be moved");
    assert!(no.contains("The plan \"way\" of \"p\""), "{no}");
    assert_eq!(records(&mut dolt).await, late);

    // Cut off after a longer time at each start, until one gets through.
    put_all(&mut dolt, &old).await;
    let mut cuts = 0;
    loop {
        let time = Duration::from_millis(2 * cuts);
        if let Ok(opened) = tokio::time::timeout(time, on.open()).await {
            opened.expect("it opens");
            break;
        }
        cuts += 1;
        let now = records(&mut dolt).await;
        assert!(now == old || now == new, "by half, after {time:?}: {now:?}");
    }
    assert!(cuts > 5, "only {cuts} were cut off");
    assert_eq!(records(&mut dolt).await, new);

    let plans = plans.again(&on, async {}).await;
    assert_eq!(plans.reads().await, before);
    assert_eq!(texts(&mut dolt, number).await, numbers);
    // Whoever waits with what they had before the move hears nothing.
    plans.hears_nothing(&marks).await;
    assert_eq!(plans.unreadable().await, json!(["bad"]));
    let bad = "select value from plans where name = 'bad'";
    assert_eq!(texts(&mut dolt, bad).await, ["{broken"]);
    let of_left = "select value from plans where project = 'left'";
    let of_left: Value = serde_json::from_str(&texts(&mut dolt, of_left).await[0]).expect("JSON");
    assert_eq!(of_left, new["waits"]);
    // Nothing of the old tables is left, and one save moved all of it.
    for (query, should) in [
        ("show tables", vec!["asks", "connections", "plans"]),
        (
            "select trigger_name from information_schema.triggers where trigger_schema = database()",
            vec![],
        ),
        (
            "select pattern from dolt_ignore order by 1",
            vec!["asks", "connections"],
        ),
        ("select table_name from dolt_status", vec![]),
        (
            "select message from dolt_log where message = 'the plans in their new form'",
            vec!["the plans in their new form"],
        ),
    ] {
        let got = texts(&mut dolt, query).await;
        assert_eq!(got, should, "{query}");
    }

    // The next version needs both fields in every plan. So each save writes them, also when nothing is in them.
    plans.go_on().await;
    let now = records(&mut dolt).await;
    assert_eq!(now.len(), before.len() + 1);
    for (name, record) in &now {
        assert!(name == "dropped" || new.get(name) != Some(record), "{name}");
        for field in ["wants", "took"] {
            assert!(record[field].is_object(), "`{field}` of {name}");
        }
    }
}

/// The record of each plan of project `p` that can be read.
async fn records(dolt: &mut MySqlConnection) -> BTreeMap<String, Value> {
    let all = "select value from plans where project = 'p' and kind = 'plan' order by name";
    let all = texts(dolt, all).await;
    let all = all
        .iter()
        .filter_map(|x| serde_json::from_str::<Value>(x).ok());
    let id = |x: &Value| x["plan"]["id"].as_str().expect("its id").to_owned();
    all.map(|record| (id(&record), record)).collect()
}

async fn put_all(dolt: &mut MySqlConnection, all: &BTreeMap<String, Value>) {
    for (name, record) in all {
        put(dolt, "p", name, record).await;
    }
}

/// Behind the store's back, and in a commit like every save.
async fn put(dolt: &mut MySqlConnection, project: &str, name: &str, record: &Value) {
    let put = sqlx::query("update plans set value = ? where project = ? and name = ?");
    let put = put.bind(record.to_string());
    let put = put.bind(project.as_bytes()).bind(name.as_bytes());
    let put = put.execute(&mut *dolt).await.expect("a plan");
    assert_eq!(put.rows_affected(), 1, "{project} {name}");
    let commit = "call dolt_commit('--all', '--allow-empty', '--message', 'as it was')";
    sqlx::raw_sql(commit).execute(dolt).await.expect(commit);
}

fn confirmed() -> std::path::PathBuf {
    let home = config::read().expect("the settings of the check").home;
    home.join("confirmed")
}

/// scripts/up.sh kills Dolt while this runs. It ends when Dolt is gone, and notes each save that got its answer.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs Docker: scripts/up.sh"]
async fn saves_until_dolt_is_gone() {
    let store = dolt().open().await.expect("Dolt opens");
    let file = File::options().create(true).append(true).open(confirmed());
    let file = file.expect("a file for the confirmed ones");
    let all = (0..4).map(|writer| {
        let (store, mut file) = (store.clone(), file.try_clone().expect("the file"));
        tokio::spawn(async move {
            let (a, b) = (
                place("plan", "kill", &format!("{writer}")),
                place("project", &format!("kill-{writer}"), ""),
            );
            let newest = store.get(&a, None).await.expect("get");
            let mut n = newest.map_or(0, |newest| newest.n);
            loop {
                let id = format!("{writer}-{}", n + 1);
                let value = json!([id, "long ".repeat(5000)]);
                let both = vec![(a.clone(), n, value.clone()), (b.clone(), n, value)];
                match store.add(ask("kill/w", &id, json!(id)), both).await {
                    // In one write: `writeln!` makes two, and another writer could come between them.
                    Ok(()) => file
                        .write_all(format!("{id}\n").as_bytes())
                        .expect("a line"),
                    Err(Refused::Busy(_) | Refused::Unknown(_)) => return,
                    Err(other) => panic!("{id}: {other:?}"),
                }
                n += 1;
            }
        })
    });
    for one in all.collect::<Vec<_>>() {
        one.await.expect("a writer");
    }
}

/// Each save has its rows, its done ask and its commit, or nothing of all that. And each that was confirmed is there.
#[tokio::test]
#[ignore = "needs Docker: scripts/up.sh"]
async fn every_save_is_whole() {
    let on = dolt();
    let _store = on.open().await.expect("Dolt opens");
    let mut dolt = beside(&on.0).await;
    let asks = "select id from asks where who = 'kill/w' order by 1";
    let asks = texts(&mut dolt, asks).await;
    let commits = "select substring_index(message, '\"', 2) from dolt_log where committer = 'kill'";
    let mut commits: Vec<String> = texts(&mut dolt, commits)
        .await
        .into_iter()
        .map(|message| message.replace("ask \"", ""))
        .collect();
    commits.sort();
    assert!(!asks.is_empty(), "nothing was saved");
    assert_eq!(asks, commits);
    let rows = "select concat(id, ' ', n) from plans where who = 'kill/w'";
    // Of each writer the last one, in the plan and in the project, and as many versions as asks.
    let mut last: BTreeMap<&str, u64> = BTreeMap::new();
    for id in &asks {
        *last.entry(id.split('-').next().unwrap()).or_default() += 1;
    }
    let should = last.iter().flat_map(|(writer, n)| {
        let row = format!("{writer}-{n} {n}");
        [row.clone(), row]
    });
    let mut rows = texts(&mut dolt, rows).await;
    rows.sort();
    let mut should: Vec<String> = should.collect();
    should.sort();
    assert_eq!(rows, should);
    let confirmed = fs::read_to_string(confirmed()).expect("the confirmed ones");
    for id in confirmed.lines() {
        assert!(
            asks.iter().any(|ask| ask == id),
            "{id} was confirmed and is gone"
        );
    }
}
