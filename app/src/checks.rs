//! The checks that need Docker. scripts/up.sh runs them, on a Dolt of its own.
//! The store is the one in the settings of `BLUEPRINT_HOME`, and it has to be empty.

use crate::{
    config,
    store::{ANSWER, Dolt},
};
use blueprint_checks::passes::{Harness, passes};
use blueprint_core::ports::{Done, Line, Lined, Place, Record, Refused, Store, Version, Which};
use serde_json::{Value, json};
use sqlx::{Connection, MySqlConnection, Row, mysql::MySqlRow};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs::{self, File},
    io::Write,
    time::{Duration, Instant},
};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    time::sleep,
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
    let first = store.add(
        done.clone(),
        vec![(place.clone(), 0, json!("first")).into()],
    );
    first.await.expect("the first save gets in");
    let second = Done {
        id: "the second".into(),
        ..done
    };
    let second = store.add(second, vec![(place, 1, json!("second")).into()]);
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

/// Nobody waits for what a start makes for the list. So a commit that takes Dolt longer than an ask may doesn't end it.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs Docker: scripts/up.sh"]
async fn a_start_waits_for_a_slow_commit() {
    let OnDolt(address) = database("waits", "create database waits").await;
    let (server, name) = address.rsplit_once('/').expect("an address");
    let (who, there) = server.rsplit_once('@').expect("an address");
    let between = TcpListener::bind("127.0.0.1:0").await.expect("a port");
    let here = between.local_addr().expect("its address");
    let there = there.to_string();
    tokio::spawn(async move {
        while let Ok((from, _)) = between.accept().await {
            let to = TcpStream::connect(&there).await.expect("Dolt");
            let (mut asks, mut hears) = from.into_split();
            let (mut answers, mut gets) = to.into_split();
            tokio::spawn(async move { tokio::io::copy(&mut answers, &mut hears).await });
            tokio::spawn(async move {
                let mut sent = vec![0; 65536];
                while let Ok(n @ 1..) = asks.read(&mut sent).await {
                    if String::from_utf8_lossy(&sent[..n]).contains("the lines of the list") {
                        sleep(ANSWER + Duration::from_secs(1)).await;
                    }
                    if gets.write_all(&sent[..n]).await.is_err() {
                        return;
                    }
                }
            });
        }
    });
    let store = OnDolt(format!("{who}@{here}/{name}")).open().await;
    let store = store.expect("Dolt opens");
    let old = place("plan", "p", "old");
    let save = vec![(old.clone(), 0, json!("old")).into()];
    let saved = store.add(ask("w", "1", json!(1)), save).await;
    saved.expect("add");
    let line = Line {
        is_open: true,
        short: json!("made"),
        made_by: "one".into(),
    };
    let began = Instant::now();
    let made = store.line(vec![(old, 1, line)]).await;
    made.expect("a slow commit is no end of the start");
    assert!(began.elapsed() > ANSWER, "the commit wasn't slow");
    let left = store.unlined("one", None, 10).await.expect("unlined");
    assert!(left.is_empty(), "a line is missing");
}

/// It is given empty, as that of a plan that can't be read, and the others as they are. The next start makes it anew.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs Docker: scripts/up.sh"]
async fn a_line_that_broke_hides_no_other() {
    let on = database("broken_line", "create database broken_line").await;
    let store = on.open().await.expect("Dolt opens");
    let line = Line {
        is_open: true,
        short: json!({ "title": "t" }),
        made_by: "one".into(),
    };
    // What is wrong with the line of each. That of `whole` is as it was saved.
    let spoils = [
        (
            "no-json",
            "update plans set line = '{broken' where name = 'no-json'",
        ),
        (
            "no-line",
            "update plans set line = null where name = 'no-line'",
        ),
        (
            "no-maker",
            "update plans set made_by = null where name = 'no-maker'",
        ),
        (
            "nowhere",
            "update plans set is_open = null where name = 'nowhere'",
        ),
    ];
    let mut dolt = beside(&on.0).await;
    let names = spoils.map(|(name, _)| name).into_iter().chain(["whole"]);
    for (n, key) in names.enumerate() {
        let record = Record {
            place: place("plan", "p", key),
            on: 0,
            value: json!(key),
            line: Some(line.clone()),
        };
        let saved = store.add(ask("w", &n.to_string(), json!(n)), vec![record]);
        saved.await.expect("a save");
    }
    for (_, spoil) in spoils {
        let spoiled = sqlx::raw_sql(spoil).execute(&mut dolt).await;
        assert_eq!(spoiled.expect(spoil).rows_affected(), 1);
    }
    let lines = store.lines(&["p".into()], Which::Open).await;
    let lines = lines.expect("the others are given");
    let lines: BTreeMap<String, Value> = lines
        .into_iter()
        .map(|one| (one.key, one.line.short))
        .collect();
    let should = [
        ("no-json", Value::Null),
        ("no-line", Value::Null),
        ("no-maker", line.short.clone()),
        ("whole", line.short),
    ];
    assert_eq!(lines, should.map(|(name, is)| (name.into(), is)).into());
    let broken = store.unlined("one", None, 9).await.expect("unlined");
    let broken = broken
        .into_iter()
        .map(|(place, one)| (place, one.n, one.value));
    let should = spoils.map(|(name, _)| (place("plan", "p", name), 1, Some(json!(name))));
    assert_eq!(broken.collect::<Vec<_>>(), should);
}

/// The plans of a Blueprint before the lines. Of two starts at once, one adds the columns, and both open. Five times, because
/// the two don't always meet.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs Docker: scripts/up.sh"]
async fn two_starts_add_the_columns() {
    for (name, make) in [
        ("no_lines_1", "create database no_lines_1"),
        ("no_lines_2", "create database no_lines_2"),
        ("no_lines_3", "create database no_lines_3"),
        ("no_lines_4", "create database no_lines_4"),
        ("no_lines_5", "create database no_lines_5"),
    ] {
        add_the_columns(&database(name, make).await).await;
    }
}

async fn add_the_columns(on: &OnDolt) {
    let mut old = beside(&on.0).await;
    let rows = (0..300).map(|n| format!("('plan', 'p', 'plan-{n:03}', 1, '\"old\"', 'w', 'old')"));
    let rows = rows.collect::<Vec<_>>().join(", ");
    for file in [
        include_str!("store/sql/tables/ignored.sql").to_owned(),
        include_str!("store/sql/tables/plans.sql").to_owned(),
        format!("insert into plans (kind, project, name, n, value, who, id) values {rows}"),
    ] {
        let made = sqlx::raw_sql(sqlx::AssertSqlSafe(file)).execute(&mut old);
        made.await.expect("a database from before");
    }
    let (one, two) = tokio::join!(on.open(), on.open());
    let (one, two) = (one.expect("one opens"), two.expect("the other opens"));
    for store in [one, two] {
        let left = store.unlined("new", None, 500).await.expect("unlined");
        assert_eq!(
            left.len(),
            300,
            "each plan is there, and waits for its line"
        );
        let plan = store.get(&place("plan", "p", "plan-299"), None).await;
        assert_eq!(said(plan.expect("get")), Some((1, Some(json!("old")))));
    }
}

/// Two starts at once make the same lines, and both go on. When another Blueprint saves a plan while a start saves the lines,
/// whoever commits second is refused, and nothing of theirs is there.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs Docker: scripts/up.sh"]
async fn two_starts_make_the_lines() {
    let on = database("two_starts", "create database two_starts").await;
    let (one, two) = tokio::join!(on.open(), on.open());
    let (one, two) = (one.expect("one opens"), two.expect("the other opens"));
    let line = |says: &str| Line {
        is_open: true,
        short: json!(says),
        made_by: "new".into(),
    };
    let places = (0..300).map(|n| place("plan", "p", &format!("plan-{n:03}")));
    let places: Vec<Place> = places.collect();
    let old = places.iter().map(|at| (at.clone(), 0, json!("old")).into());
    let saved = one.add(ask("w", "old", json!(0)), old.collect()).await;
    saved.expect("a save");
    let made = |says: &str| {
        let made = places.iter().map(|at| (at.clone(), 1, line(says)));
        made.collect::<Vec<_>>()
    };
    let (first, second) = tokio::join!(one.line(made("made")), two.line(made("made")));
    first.expect("one start goes on");
    second.expect("the other start goes on");
    let left = one.unlined("new", None, 9).await.expect("unlined");
    assert!(left.is_empty(), "{left:?}");

    let newer = Record {
        place: places[299].clone(),
        on: 1,
        value: json!("newer"),
        line: Some(line("newer")),
    };
    // It ends after the start began to save, and before that commits.
    let during = async {
        sleep(Duration::from_millis(20)).await;
        one.add(ask("w", "during", json!(0)), vec![newer]).await
    };
    let (late, saved) = tokio::join!(two.line(made("late")), during);
    assert!(matches!(late, Ok(()) | Err(Refused::First)), "{late:?}");
    assert!(late.is_ok() || saved.is_ok(), "{late:?} {saved:?}");
    let lines = one.lines(&["p".into()], Which::Open).await.expect("lines");
    let says = |key: usize| {
        let is = |one: &&Lined| one.key == places[key].key;
        &lines.iter().find(is).expect("its line").line.short
    };
    let of_start = if late.is_ok() { "late" } else { "made" };
    let of_save = if saved.is_ok() { "newer" } else { "late" };
    assert_eq!([says(0), says(299)], [of_start, of_save]);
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
        let records = records.into_iter().map(Record::from).collect();
        let save = store.add(ask(who, id, json!(SECRET)), records);
        save.await.expect("a save");
    }
    // What is refused leaves no commit.
    let late = store.add(
        ask("page/", "late", json!(0)),
        vec![(plan, 1, json!(0)).into()],
    );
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

/// A database that a Blueprint before the commits filled. Two start on it at once, after one that was cut off.
#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs Docker: scripts/up.sh"]
async fn an_old_database_opens() {
    let on = database("older", "create database older").await;
    let mut old = beside(&on.0).await;
    let write = "insert into records (kind, project, name, n, value, who, id) values
        ('plan', 'p', 'a', 1, '\"a 1\"', 'cli/w', '1'), ('plan', 'p', 'a', 2, '1.0', 'cli/w', '2'),
        ('plan', 'P', 'a', 1, '{broken', 'cli/w', '3'), ('project', 'p', '', 1, '\"known\"', 'cli/w', '2'),
        ('access', '', '', 1, '\"keys 1\"', 'owner/', '4'), ('access', '', '', 2, '\"keys 2\"', 'owner/', '5')";
    for file in [
        include_str!("store/sql/old/records.sql"),
        include_str!("store/sql/old/done.sql"),
        write,
        "insert into done values ('cli/w', '1', 'its mark', '\"first\"')",
        // Cut off after the first tables.
        include_str!("store/sql/tables/ignored.sql"),
        include_str!("store/sql/tables/plans.sql"),
        include_str!("store/sql/old/records_closed.sql"),
    ] {
        sqlx::raw_sql(file).execute(&mut old).await.expect(file);
    }
    let was = "select concat(kind, project, name, n, value, who, id) from records order by 1";
    let before = texts(&mut old, was).await;

    let (store, other) = tokio::join!(on.open(), on.open());
    let (store, _other) = (store.expect("one opens"), other.expect("the other opens"));
    let (a, access) = (place("plan", "p", "a"), place("access", "", ""));
    for (place, at, should) in [
        (&a, None, (2, Some(json!(1.0)))),
        (&a, Some(1), (1, Some(json!("a 1")))),
        (&place("plan", "P", "a"), None, (1, None)),
        (&place("project", "p", ""), None, (1, Some(json!("known")))),
        (&access, None, (2, Some(json!("keys 2")))),
        (&access, Some(1), (1, Some(json!("keys 1")))),
    ] {
        let got = store.get(place, at).await.expect("get");
        assert_eq!(said(got), Some(should), "{place:?} {at:?}");
    }
    let same = store.add(ask("cli/w", "1", json!(0)), vec![]).await;
    assert!(matches!(same, Err(Refused::Known(first)) if first.answer == "first"));
    let next = store.add(
        ask("cli/w", "6", json!(0)),
        vec![(a.clone(), 2, json!(3)).into()],
    );
    next.await.expect("a save on what was there");

    // Another start changes nothing, and an older Blueprint can't write beside it.
    let store = on.open().await.expect("it opens again");
    let newest = store.get(&a, None).await.expect("get");
    assert_eq!(said(newest), Some((3, Some(json!(3)))));
    for late in [
        "insert into records values ('plan', 'p', 'a', 3, '0', 'cli/w', '9')",
        "insert into done values ('cli/w', '9', '', '0')",
    ] {
        let no = sqlx::raw_sql(late).execute(&mut old).await.unwrap_err();
        assert!(no.to_string().contains("newer Blueprint"), "{no}");
    }
    assert_eq!(texts(&mut old, was).await, before);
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
                let both = vec![
                    (a.clone(), n, value.clone()).into(),
                    (b.clone(), n, value).into(),
                ];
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
