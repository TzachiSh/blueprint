//! What every store has to pass: the list in docs/architecture.md, as one function.
//! "What was confirmed is there after a kill, many times" comes with #14. Here it is a restart.

use blueprint_contract::ASKS;
use blueprint_core::ports::{Done, Line, Lined, Place, Record, Refused, Store, Version, Which};
use serde_json::{Value, json};
use std::future::Future;
use std::sync::Arc;

/// What the check needs around a store.
pub trait Harness: Sync {
    type Store: Store;
    /// The store on the same data, as after a restart. The first time nothing is in it.
    /// The one that was open before is dropped by then.
    /// When it can't, it says why and doesn't panic, so that the rule is named.
    fn open(&self) -> impl Future<Output = Result<Self::Store, String>> + Send;
    /// Behind the store's back, while none is open: the newest version of this record can't be read any more.
    /// When the record isn't where a save should have put it, it says so and doesn't panic.
    fn spoil(&self, place: &Place) -> impl Future<Output = Result<(), String>> + Send;
}

/// Each rule plays in a project of its own, so one that breaks hides no other. All that broke is named.
pub async fn passes<H: Harness>(h: &H) -> Result<(), String> {
    let rules = [
        (
            "All records of a save are there, or none",
            all_or_none(h).await,
        ),
        (
            "Of two saves on the same version only one gets in",
            only_one(h).await,
        ),
        (
            "The same `id` gives the first answer, also after a restart",
            same_id(h).await,
        ),
        (
            "Texts, depth and numbers come back exactly",
            exactly(h).await,
        ),
        ("Every version stays", every_version(h).await),
        ("`list` gives one project only", one_project(h).await),
        (
            "`lines` gives the summaries that were saved with the plans",
            lines(h).await,
        ),
        (
            "A record that can't be read doesn't hide the others",
            unreadable(h).await,
        ),
    ];
    let broke: Vec<String> = rules
        .into_iter()
        .filter_map(|(rule, said)| Some(format!("{rule}: {}", said.err()?)))
        .collect();
    if broke.is_empty() {
        Ok(())
    } else {
        Err(broke.join("\n"))
    }
}

type Says = Result<(), String>;

fn plan(project: &str, key: &str) -> Place {
    Place {
        kind: "plan",
        project: project.into(),
        key: key.into(),
    }
}

fn done(who: &str, id: &str, answer: Value) -> Done {
    Done {
        who: who.into(),
        id: id.into(),
        mark: format!("the mark of {id}"),
        answer,
    }
}

fn name(place: &Place) -> String {
    format!("{} {}/{}", place.kind, place.project, place.key)
}

fn short(value: &impl std::fmt::Debug) -> String {
    let all = format!("{value:?}");
    match all.char_indices().nth(300) {
        Some((cut, _)) => format!("{}...", &all[..cut]),
        None => all,
    }
}

async fn open<H: Harness>(h: &H) -> Result<H::Store, String> {
    let failed = |e| format!("the store didn't open: {e}");
    h.open().await.map_err(failed)
}

fn plain(all: Vec<(Place, u64, Value)>) -> Vec<Record> {
    all.into_iter().map(Record::from).collect()
}

/// A save that has to get in.
async fn save<S: Store>(s: &S, done: Done, records: Vec<(Place, u64, Value)>) -> Says {
    let id = done.id.clone();
    let refused = |r| format!("the save {id}, on the newest version, was refused: {r:?}");
    s.add(done, plain(records)).await.map_err(refused)
}

async fn get<S: Store>(s: &S, place: &Place, at: Option<u64>) -> Result<Option<Version>, String> {
    let refused = |r| format!("get of {} was refused: {r:?}", name(place));
    s.get(place, at).await.map_err(refused)
}

async fn find<S: Store>(s: &S, who: &str, id: &str) -> Result<Option<Done>, String> {
    let refused = |r| format!("find of {id} was refused: {r:?}");
    s.find(who, id).await.map_err(refused)
}

/// The newest of this record is version `n` and says `value`. With 0, nothing is there.
async fn is<S: Store>(s: &S, place: &Place, n: u64, value: &Value, when: &str) -> Says {
    let got = get(s, place, None).await?;
    let right = match &got {
        None => n == 0,
        Some(version) => version.n == n && version.value.as_ref() == Some(value),
    };
    let should = if n == 0 {
        "it shouldn't be there".to_owned()
    } else {
        format!("it should be version {n} with {}", short(value))
    };
    let wrong = || format!("{when}, {} is {}, and {should}", name(place), short(&got));
    right.then_some(()).ok_or_else(wrong)
}

async fn all_or_none<H: Harness>(h: &H) -> Says {
    const P: &str = "all-or-none";
    let s = open(h).await?;
    // A plan and what is known about the project are saved together.
    let (a, b) = (
        plan(P, "a"),
        Place {
            kind: "project",
            project: P.into(),
            key: String::new(),
        },
    );
    let both = vec![(a.clone(), 0, json!("a 1")), (b.clone(), 0, json!("b 1"))];
    save(&s, done("w", "both", json!(1)), both).await?;
    is(&s, &a, 1, &json!("a 1"), "after a save of two records").await?;
    is(&s, &b, 1, &json!("b 1"), "after a save of two records").await?;

    let half = [
        (
            "late-second",
            vec![(a.clone(), 1, json!("a 2")), (b.clone(), 0, json!("b 2"))],
        ),
        (
            "late-first",
            vec![(a.clone(), 0, json!("a 2")), (b.clone(), 1, json!("b 2"))],
        ),
    ];
    for (id, records) in half {
        let when = format!("after the save {id}, with one of two records on an old version");
        match s.add(done("w", id, json!(2)), plain(records)).await {
            Err(Refused::First) => {}
            other => return Err(format!("{when}, it said {other:?}, and not First")),
        }
        is(&s, &a, 1, &json!("a 1"), &when).await?;
        is(&s, &b, 1, &json!("b 1"), &when).await?;
        if let Some(left) = find(&s, "w", id).await? {
            return Err(format!("{when}, its id is known: {}", short(&left)));
        }
    }
    drop(s);
    let s = open(h).await?;
    is(&s, &a, 1, &json!("a 1"), "after a restart").await?;
    is(&s, &b, 1, &json!("b 1"), "after a restart").await
}

async fn only_one<H: Harness>(h: &H) -> Says {
    const P: &str = "only-one";
    let s = Arc::new(open(h).await?);
    let a = plan(P, "a");
    save(
        &*s,
        done("w", "begin", json!(0)),
        vec![(a.clone(), 0, json!(0))],
    )
    .await?;

    save(
        &*s,
        done("w", "first", json!(1)),
        vec![(a.clone(), 1, json!("first"))],
    )
    .await?;
    let second = vec![(a.clone(), 1, json!("second"))];
    match s.add(done("w", "second", json!(2)), plain(second)).await {
        Err(Refused::First) => {}
        other => {
            return Err(format!(
                "the second save on version 1 got {other:?}, not First"
            ));
        }
    }
    is(&*s, &a, 2, &json!("first"), "after two saves on version 1").await?;
    if find(&*s, "w", "second").await?.is_some() {
        return Err("the second save on version 1 was refused, and its id is known".into());
    }

    // The same at one moment. A store may also say Busy.
    let many = 16;
    let at_once: Vec<_> = (0..many)
        .map(|i| {
            let (s, a) = (s.clone(), a.clone());
            let ask = done("w", &format!("at-once-{i}"), json!(i));
            tokio::spawn(async move { s.add(ask, plain(vec![(a, 2, json!(i))])).await })
        })
        .collect();
    let mut won = Vec::new();
    for (i, save) in at_once.into_iter().enumerate() {
        match save.await {
            Ok(Ok(())) => won.push(i),
            Ok(Err(Refused::First | Refused::Busy(_))) => {}
            other => return Err(format!("one of {many} saves at once got {other:?}")),
        }
    }
    if won.len() > 1 {
        return Err(format!(
            "of {many} saves at once on version 2, {} got in",
            won.len()
        ));
    }
    match won.first() {
        Some(i) => is(&*s, &a, 3, &json!(i), "after the saves at once").await?,
        None => {
            is(
                &*s,
                &a,
                2,
                &json!("first"),
                "after saves at once that all lost",
            )
            .await?
        }
    }
    for i in 0..many {
        let id = format!("at-once-{i}");
        let known = find(&*s, "w", &id).await?.is_some();
        if known != won.contains(&i) {
            let (was, is) = if known {
                ("was refused", "is known")
            } else {
                ("got in", "isn't known")
            };
            return Err(format!("the save {id} {was}, and its id {is}"));
        }
    }

    // And when all of them save the same: a store may take two rows that say the same for one.
    let b = plan(P, "b");
    let the_same: Vec<_> = (0..many)
        .map(|i| {
            let (s, b) = (s.clone(), b.clone());
            let ask = done("w", &format!("the-same-{i}"), json!(i));
            tokio::spawn(async move { s.add(ask, plain(vec![(b, 0, json!("the same"))])).await })
        })
        .collect();
    let mut won = 0;
    for save in the_same {
        match save.await {
            Ok(Ok(())) => won += 1,
            Ok(Err(Refused::First | Refused::Busy(_))) => {}
            other => return Err(format!("one of {many} saves at once got {other:?}")),
        }
    }
    if won > 1 {
        return Err(format!(
            "of {many} saves at once that say the same, on one version, {won} got in"
        ));
    }
    Ok(())
}

async fn same_id<H: Harness>(h: &H) -> Says {
    const P: &str = "same-id";
    const ID: &str = "an id, \"quoted\" and with ü";
    let s = open(h).await?;
    let a = plan(P, "a");
    let first = done("window-1", ID, json!({"id": ID, "ok": true, "rev": 1}));
    let is_first = |got: &Done, when: &str| {
        let same = (&got.who, &got.id, &got.mark, &got.answer)
            == (&first.who, &first.id, &first.mark, &first.answer);
        let wrong = || {
            format!(
                "{when} gave {}, and the first was {}",
                short(got),
                short(&first)
            )
        };
        same.then_some(()).ok_or_else(wrong)
    };
    save(&s, first.clone(), vec![(a.clone(), 0, json!("first"))]).await?;

    // The same ask again, as it was, and one with the same id that says something else.
    let other = Done {
        mark: "another mark".into(),
        answer: json!("second"),
        ..first.clone()
    };
    let again = [
        (
            "the same save again",
            first.clone(),
            vec![(a.clone(), 0, json!("first"))],
        ),
        (
            "another save with the same id",
            other,
            vec![(a.clone(), 1, json!("second"))],
        ),
    ];
    for (when, ask, records) in again {
        match s.add(ask, plain(records)).await {
            Err(Refused::Known(got)) => is_first(&got, when)?,
            other => return Err(format!("{when} got {}, and not Known", short(&other))),
        }
        is(&s, &a, 1, &json!("first"), &format!("after {when}")).await?;
    }
    match find(&s, "window-1", ID).await? {
        Some(got) => is_first(&got, "find")?,
        None => return Err("find doesn't know the id of a save that got in".into()),
    }

    // An id counts for one window, and to the letter.
    let others = [
        ("window-2", ID.to_owned()),
        ("window-1", ID.to_uppercase()),
        ("window-1", format!("{ID} ")),
        ("WINDOW-1", ID.to_owned()),
    ];
    for (who, id) in &others {
        if let Some(got) = find(&s, who, id).await? {
            return Err(format!(
                "find of {id:?} from {who} gave {}, and only {ID:?} from window-1 was done",
                short(&got)
            ));
        }
    }
    let theirs = done("window-2", ID, json!("theirs"));
    save(&s, theirs, vec![(a.clone(), 1, json!("second"))]).await?;

    drop(s);
    let s = open(h).await?;
    match find(&s, "window-1", ID).await? {
        Some(got) => is_first(&got, "find after a restart")?,
        None => return Err("after a restart, find doesn't know the id".into()),
    }
    let again = vec![(a.clone(), 2, json!("third"))];
    match s.add(first.clone(), plain(again)).await {
        Err(Refused::Known(got)) => is_first(&got, "the same id after a restart")?,
        other => {
            return Err(format!(
                "the same id after a restart got {}, and not Known",
                short(&other)
            ));
        }
    }
    is(&s, &a, 2, &json!("second"), "after a restart").await?;
    match find(&s, "window-2", ID).await? {
        Some(got) if got.answer == json!("theirs") => Ok(()),
        got => Err(format!(
            "after a restart, the same id from another window gave {}, and its answer was \"theirs\"",
            short(&got)
        )),
    }
}

/// The first part of what was sent that came back as something else.
fn differs(sent: &Value, got: &Value) -> Option<String> {
    let parts = sent.as_object()?;
    let (k, v) = parts.iter().find(|(k, v)| got.get(k) != Some(v))?;
    let back = got.get(k);
    Some(format!("{k}: {} came back as {}", short(v), short(&back)))
}

async fn exactly<H: Harness>(h: &H) -> Says {
    const P: &str = "exactly";
    let deep = (0..32).fold(json!("the bottom"), |inner, level| {
        if level % 2 == 0 {
            json!({ "in": inner })
        } else {
            json!([inner])
        }
    });
    let sent = json!({
        "texts": [
            "", " ", " around ", "line\nbreak\ttab\r", "\"quoted\", \\ and /", "\u{0}\u{1}\u{7f}",
            "עברית, 日本語, 🙂", "e\u{301} isn't \u{e9}", "'; drop table r; --", "%s {0} \\u0041 \\n",
            "long ".repeat(20_000),
        ],
        "names": {"": 1, "a b": 2, "ü": 3, "Z": 4, "z": 5, "a.b": 6, "a/b": 7},
        "numbers": [
            0, -1, 9_007_199_254_740_992_i64, -9_007_199_254_740_992_i64,
            0.1, -2.5, 1.0, 1e-7, 123_456.789, 0.300_000_000_000_000_04, 1.797_693_134_862_315_7e308, 5e-324,
        ],
        "others": [null, true, false, [], {}],
        "depth": deep,
    });
    let mut s = open(h).await?;
    let a = plan(P, "a");
    save(
        &s,
        done("w", "exactly", sent.clone()),
        vec![(a.clone(), 0, sent.clone())],
    )
    .await?;
    for when in ["before a restart", "after a restart"] {
        let record = get(&s, &a, None).await?.and_then(|v| v.value);
        let answer = find(&s, "w", "exactly").await?.map(|d| d.answer);
        for (got, of) in [(record, "the record"), (answer, "the answer")] {
            let Some(got) = got else {
                return Err(format!("{when}, {of} isn't there"));
            };
            if let Some(what) = differs(&sent, &got) {
                return Err(format!("{when}, in {of}, {what}"));
            }
        }
        drop(s);
        s = open(h).await?;
    }
    drop(s);
    longest(h).await
}

/// The longest names that the contract allows, in letters of four bytes. Two that differ only at the end stay two.
async fn longest<H: Harness>(h: &H) -> Says {
    let schema: Value = serde_json::from_str(ASKS).map_err(|e| e.to_string())?;
    let limit = |of: &str| {
        let limit = schema["$defs"][of]["maxLength"].as_u64();
        limit.ok_or_else(|| format!("the contract has no longest {of}"))
    };
    let long = |n: u64, end: &str| "🙂".repeat(n as usize - 1) + end;
    let (id, project, window) = (limit("Id")?, limit("Project")?, limit("Window")?);
    // Not under `$defs`: a plan's key of 64 is in plan.schema.json, and a connection's name has 41.
    let who = |end: &str| format!("{}/{}", "c".repeat(41), long(window, end));
    let place = |end: &str| plan(&long(project, end), &"k".repeat(64));
    let ends = ["🙂", "🙃"];

    let s = open(h).await?;
    for end in ends {
        let ask = done(&who(end), &long(id, end), json!(end));
        let refused =
            |r| format!("a save with the longest names of the contract was refused: {r:?}");
        let saved = s.add(ask, plain(vec![(place(end), 0, json!(end))])).await;
        saved.map_err(refused)?;
    }
    drop(s);
    let s = open(h).await?;
    for end in ends {
        is(&s, &place(end), 1, &json!(end), "with the longest names").await?;
        let found = find(&s, &who(end), &long(id, end)).await?.map(|d| d.answer);
        if found != Some(json!(end)) {
            return Err(format!(
                "with the longest names, the answer {end} came back as {found:?}"
            ));
        }
        let refused = |r| format!("list of the longest project was refused: {r:?}");
        let got = s.list("plan", &place(end).project).await.map_err(refused)?;
        if got.len() != 1 {
            return Err(format!(
                "list of the longest project gave {} plans, and it has one",
                got.len()
            ));
        }
    }
    Ok(())
}

async fn every_version<H: Harness>(h: &H) -> Says {
    const P: &str = "every-version";
    let a = plan(P, "a");
    let mut s = open(h).await?;
    if let Some(got) = get(&s, &a, None).await? {
        return Err(format!("before any save, {} is {got:?}", name(&a)));
    }
    let many = 6;
    for n in 1..=many {
        let ask = done("w", &format!("v{n}"), json!(n));
        save(&s, ask, vec![(a.clone(), n - 1, json!({ "version": n }))]).await?;
        drop(s);
        s = open(h).await?;
        for old in 1..=n {
            let got = get(&s, &a, Some(old)).await?;
            let right = got
                .as_ref()
                .is_some_and(|v| v.n == old && v.value == Some(json!({ "version": old })));
            if !right {
                return Err(format!(
                    "after {n} saves and as many restarts, version {old} is {got:?}"
                ));
            }
        }
        let when = format!("after {n} saves and as many restarts");
        is(&s, &a, n, &json!({ "version": n }), &when).await?;
    }
    let late = vec![(a.clone(), many - 1, json!("late"))];
    match s.add(done("w", "late", json!(0)), plain(late)).await {
        Err(Refused::First) => Ok(()),
        other => Err(format!(
            "after a restart, a save on version {} of {many} got {other:?}, and not First",
            many - 1
        )),
    }
}

async fn one_project<H: Harness>(h: &H) -> Says {
    const P: &str = "one-project";
    const OTHER: &str = "one-project-2";
    const CAPITALS: &str = "ONE-PROJECT";
    let s = open(h).await?;
    let about = |project: &str| Place {
        kind: "project",
        project: project.into(),
        key: String::new(),
    };
    let access = |key: &str| Place {
        kind: "access",
        project: P.into(),
        key: key.into(),
    };
    let saves = [
        (plan(P, "a"), 0, json!("a 1")),
        (plan(P, "a"), 1, json!("a 2")),
        (plan(P, "b"), 0, json!("b 1")),
        (about(P), 0, json!("known")),
        (plan(OTHER, "a"), 0, json!("theirs")),
        (plan(OTHER, "c"), 0, json!("theirs")),
        (plan(CAPITALS, "a"), 0, json!("capitals")),
        (access("c"), 0, json!("c 1")),
        (access("c"), 1, json!("c 2")),
        (access("d"), 0, json!("d 1")),
    ];
    for (i, record) in saves.into_iter().enumerate() {
        save(&s, done("w", &format!("list-{i}"), json!(i)), vec![record]).await?;
    }
    let lists = [
        (
            "plan",
            P,
            vec![("a", 2, json!("a 2")), ("b", 1, json!("b 1"))],
        ),
        ("project", P, vec![("", 1, json!("known"))]),
        (
            "plan",
            OTHER,
            vec![("a", 1, json!("theirs")), ("c", 1, json!("theirs"))],
        ),
        ("plan", CAPITALS, vec![("a", 1, json!("capitals"))]),
        ("plan", "one-project-3", vec![]),
        (
            "access",
            P,
            vec![("c", 2, json!("c 2")), ("d", 1, json!("d 1"))],
        ),
        ("access", OTHER, vec![]),
    ];
    for (kind, project, should) in lists {
        let refused = |r| format!("list of {kind} in {project} was refused: {r:?}");
        let mut got = s.list(kind, project).await.map_err(refused)?;
        got.sort_by(|a, b| a.0.cmp(&b.0));
        let same = got.len() == should.len()
            && got
                .iter()
                .zip(&should)
                .all(|((key, version), (k, n, value))| {
                    key == k && version.n == *n && version.value.as_ref() == Some(value)
                });
        if !same {
            return Err(format!(
                "list of {kind} in {project} gave {}, and it should give {should:?}",
                short(&got)
            ));
        }
        let refused = |r| format!("numbers of {kind} in {project} were refused: {r:?}");
        let mut numbers = s.numbers(kind, project).await.map_err(refused)?;
        numbers.sort();
        let listed: Vec<_> = got.into_iter().map(|(key, v)| (key, v.n)).collect();
        if numbers != listed {
            return Err(format!(
                "numbers of {kind} in {project} gave {numbers:?}, and list gave {listed:?}"
            ));
        }
    }
    Ok(())
}

async fn unreadable<H: Harness>(h: &H) -> Says {
    const P: &str = "unreadable";
    let s = open(h).await?;
    let (a, b, c) = (plan(P, "a"), plan(P, "b"), plan(P, "c"));
    let saves = [
        (a.clone(), 0, json!("a 1")),
        (b.clone(), 0, json!("b 1")),
        (b.clone(), 1, json!("b 2")),
        (c.clone(), 0, json!("c 1")),
    ];
    for (i, record) in saves.into_iter().enumerate() {
        save(&s, done("w", &format!("bad-{i}"), json!(i)), vec![record]).await?;
    }
    drop(s);
    let failed = |e| {
        format!(
            "version 2 of {} was saved, and it couldn't be spoiled: {e}",
            name(&b)
        )
    };
    h.spoil(&b).await.map_err(failed)?;
    let s = open(h).await?;

    let when = "after version 2 of plan unreadable/b was spoiled";
    let refused = |r| format!("{when}, list was refused: {r:?}");
    let mut got = s.list("plan", P).await.map_err(refused)?;
    got.sort_by(|x, y| x.0.cmp(&y.0));
    let should = [
        ("a", 1, Some(json!("a 1"))),
        ("b", 2, None),
        ("c", 1, Some(json!("c 1"))),
    ];
    let same = got.len() == should.len()
        && got
            .iter()
            .zip(&should)
            .all(|((key, version), (k, n, value))| {
                key == k && version.n == *n && version.value == *value
            });
    if !same {
        return Err(format!(
            "{when}, list gave {}, and it should give {should:?}",
            short(&got)
        ));
    }
    is(&s, &a, 1, &json!("a 1"), when).await?;
    is(&s, &c, 1, &json!("c 1"), when).await?;
    match get(&s, &b, None).await? {
        Some(Version { n: 2, value: None }) => {}
        got => {
            return Err(format!(
                "{when}, get gave {got:?}, and it should give version 2 with nothing in it"
            ));
        }
    }
    match get(&s, &b, Some(1)).await? {
        Some(Version { n: 1, value }) if value == Some(json!("b 1")) => Ok(()),
        got => Err(format!(
            "{when}, its version 1 is {got:?}, and it should still say \"b 1\""
        )),
    }
}

fn told(refused: Refused) -> String {
    format!("it was refused: {refused}")
}

/// What the core says of a plan, for these checks.
fn its_line(is_open: bool, text: &str) -> Line {
    Line {
        is_open,
        short: json!({ "title": text }),
        made_by: "one".into(),
    }
}

/// Which ones are given, each as `project/key n` and what its line says, or `-` without one.
async fn given(s: &impl Store, projects: &[&str], which: Which) -> Result<Vec<String>, String> {
    let is_open = matches!(which, Which::Open);
    let projects: Vec<String> = projects.iter().map(|one| one.to_string()).collect();
    let got = s.lines(&projects, which).await.map_err(told)?;
    let mut got: Vec<String> = got
        .into_iter()
        .map(|one: Lined| {
            let says = one.line.map_or("-".to_string(), |line| {
                format!(
                    "{} {}",
                    line.short["title"].as_str().unwrap_or("?"),
                    line.is_open
                )
            });
            format!("{}/{} {} {says}", one.project, one.key, one.n)
        })
        .collect();
    // Only a page of the others has an order.
    if is_open {
        got.sort();
    }
    Ok(got)
}

async fn lines<H: Harness>(h: &H) -> Says {
    let s = open(h).await?;
    let (p, q) = ("lines", "lines\u{5d0}");
    let saves = [
        (p, "a", 0, Some(its_line(true, "first"))),
        (
            p,
            "a",
            1,
            Some(its_line(true, "\u{5e9}\u{5dc}\u{5d5}\u{5dd} \"a\"")),
        ),
        (p, "b", 0, Some(its_line(false, "b"))),
        (p, "c", 0, Some(its_line(false, "c"))),
        (q, "a", 0, Some(its_line(false, "q"))),
        (q, "b", 0, Some(its_line(true, "q b"))),
        ("LINES", "a", 0, Some(its_line(true, "another project"))),
        // As an older Blueprint saves: a new plan, and one that had a line.
        (p, "old", 0, None),
        (q, "old", 0, Some(its_line(false, "before"))),
        (q, "old", 1, None),
    ];
    for (i, (project, key, on, line)) in saves.into_iter().enumerate() {
        let record = Record {
            place: plan(project, key),
            on,
            value: json!([key, on]),
            line,
        };
        let done = done("lines", &format!("lines {i}"), json!(i));
        s.add(done, vec![record]).await.map_err(told)?;
    }
    drop(s);
    let s = open(h).await?;
    let done_ones = |after: Option<(&str, &str)>, most| Which::Done {
        after: after.map(|(project, key)| (project.into(), key.into())),
        most,
    };
    let a = format!("{p}/a 2 \u{5e9}\u{5dc}\u{5d5}\u{5dd} \"a\" true");
    let (old, q_b, q_old) = (
        format!("{p}/old 1 -"),
        format!("{q}/b 1 q b true"),
        format!("{q}/old 2 -"),
    );
    let (b, c, q_a) = (
        format!("{p}/b 1 b false"),
        format!("{p}/c 1 c false"),
        format!("{q}/a 1 q false"),
    );
    for (what, projects, which, should) in [
        ("the open ones of one", vec![p], Which::Open, vec![&a, &old]),
        (
            "the open ones of two",
            vec![p, q],
            Which::Open,
            vec![&a, &old, &q_b, &q_old],
        ),
        ("of none", vec![], Which::Open, vec![]),
        (
            "the others",
            vec![q, p],
            done_ones(None, 9),
            vec![&b, &c, &q_a],
        ),
        (
            "a page of them",
            vec![p, q],
            done_ones(None, 2),
            vec![&b, &c],
        ),
        (
            "the next one",
            vec![p, q],
            done_ones(Some((p, "b")), 2),
            vec![&c, &q_a],
        ),
        (
            "after the last",
            vec![p, q],
            done_ones(Some((q, "a")), 2),
            vec![],
        ),
    ] {
        let got = given(&s, &projects, which).await?;
        if got.iter().ne(should.iter().copied()) {
            return Err(format!("{what}: {got:?}, and it should be {should:?}"));
        }
    }
    // What has no line, or one of another make, is found, and a line changes no version.
    let mut without = s.unlined("one", None, 1000).await.map_err(told)?;
    without.retain(|(place, _)| place.project == p || place.project == q);
    let mut names: Vec<String> = without
        .iter()
        .map(|(place, v)| format!("{}/{} {} {:?}", place.project, place.key, v.n, v.value))
        .collect();
    names.sort();
    let should = [
        format!("{p}/old 1 {:?}", Some(json!(["old", 0]))),
        format!("{q}/old 2 {:?}", Some(json!(["old", 1]))),
    ];
    if names != should {
        return Err(format!(
            "without a line are {names:?}, and it should be {should:?}"
        ));
    }
    // For another make every line is an old one, also of those that aren't open.
    let mut others = s.unlined("two", None, 1000).await.map_err(told)?;
    others.retain(|(place, _)| place.project == p);
    let mut others: Vec<&str> = others.iter().map(|(place, _)| place.key.as_str()).collect();
    others.sort();
    if others != ["a", "b", "c", "old"] {
        return Err(format!(
            "made by another are {others:?}, and it should be all four"
        ));
    }
    // One after the other, by project and name.
    let (mut after, mut found) = (None, Vec::new());
    while let [(place, _)] = &s.unlined("two", after, 1).await.map_err(told)?[..] {
        found.push((place.project.clone(), place.key.clone()));
        after = found.last().cloned();
    }
    if !found.is_sorted() || found.iter().filter(|(project, _)| *project == p).count() != 4 {
        return Err(format!("one after the other are {found:?}"));
    }
    let new = |place, n| (place, n, its_line(true, "made"));
    // The second is for a version that isn't the newest any more.
    let made = vec![new(plan(p, "old"), 1), new(plan(q, "old"), 1)];
    s.line(made).await.map_err(told)?;
    let got = given(&s, &[p, q], Which::Open).await?;
    let old = format!("{p}/old 1 made true");
    let should = [&a, &old, &q_b, &q_old];
    if got.iter().ne(should) {
        return Err(format!(
            "after the lines were made: {got:?}, and it should be {should:?}"
        ));
    }
    let kept = s.get(&plan(p, "old"), None).await.map_err(told)?;
    match kept {
        Some(Version {
            n: 1,
            value: Some(value),
        }) if value == json!(["old", 0]) => Ok(()),
        other => Err(format!("a line changed its plan: {}", short(&other))),
    }
}
