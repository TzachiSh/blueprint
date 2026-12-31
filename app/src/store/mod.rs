//! Keeps everything, in Dolt. Each save is one Dolt commit, and an old version comes from Dolt's history.
//! All SQL is in sql/: `tables` and `old` run at every start, `fill` once, and `queries` are what the store asks.
//! In and out: `Store` in core/src/ports.rs. What it has to hold to is tried by checks/.
//! Check: scripts/up.sh

mod connections;

use blueprint_core::ports::{
    After, Done, Line, Lined, Place, Record, Refused, Store, Version, Which,
};
pub(crate) use connections::ANSWER;
use connections::{ALIVE, Connections, HEALTH, step, within};
use serde_json::json;
use sqlx::{
    Connection, MySql, MySqlConnection,
    mysql::{MySqlArguments, MySqlDatabaseError},
    query::QueryAs,
};

/// A statement in a file of its own under sql/. It says there what it is for.
#[derive(Clone, Copy)]
struct Sql {
    file: &'static str,
    text: &'static str,
}

macro_rules! sql {
    ($file:literal) => {
        Sql {
            file: $file,
            text: include_str!(concat!("sql/", $file, ".sql")),
        }
    };
}

#[derive(Clone)]
pub struct Dolt {
    connections: Connections,
}

impl Dolt {
    pub async fn open(address: &str) -> anyhow::Result<Self> {
        let connections = Connections::new(address);
        let one = connections.lend().await;
        let one = one.map_err(|e| anyhow::anyhow!("Dolt: {e}. {}", hint(&e)))?;
        tables(one.alone()).await?;
        Ok(Self { connections })
    }

    pub async fn up(&self) -> bool {
        let version = async {
            let mut on = self.connections.lend().await?;
            let file = sql!("queries/version");
            let version = sqlx::query_scalar::<_, String>(file.text);
            step("reading", file.file, version.fetch_one(&mut *on)).await?;
            on.back();
            Ok(())
        };
        within(HEALTH, version).await.is_ok()
    }
}

/// All that has to be there before the first save. Each file is sent alone: Dolt ends the transaction at a `create`.
async fn tables(mut one: MySqlConnection) -> anyhow::Result<()> {
    // Of several starts at once, one does this. Its lock ends with its connection, however that comes about.
    let file = sql!("tables/lock");
    let lock = sqlx::query_scalar::<_, Option<i64>>(file.text);
    let got = step("starting", file.file, lock.fetch_one(&mut one)).await?;
    anyhow::ensure!(got == Some(1), "Dolt: another start didn't end in a minute");
    for file in [
        // Before the first commit, or the keys would be in it.
        sql!("tables/ignored"),
        sql!("tables/plans"),
        sql!("tables/connections"),
        sql!("tables/asks"),
        sql!("old/records"),
        sql!("old/done"),
    ] {
        start(file, &mut one).await?;
    }
    for (name, file) in [
        ("records_closed", sql!("old/records_closed")),
        ("done_closed", sql!("old/done_closed")),
    ] {
        let asks = sql!("old/is_closed");
        let there = sqlx::query_scalar::<_, i64>(asks.text).bind(name);
        if step("starting", asks.file, there.fetch_one(&mut one)).await? == 0 {
            start(file, &mut one).await?;
        }
    }
    let asks = sql!("tables/has_lines");
    let there = sqlx::query_scalar::<_, i64>(asks.text);
    if step("starting", asks.file, there.fetch_one(&mut one)).await? == 0 {
        start(sql!("tables/lines"), &mut one).await?;
    }
    // Once, and all of it or nothing: what is there already was filled, or saved since.
    let mut all = step("beginning", "", one.begin()).await?;
    let asks = sql!("fill/is_filled");
    let filled = sqlx::query_scalar::<_, bool>(asks.text);
    if !step("starting", asks.file, filled.fetch_one(&mut *all)).await? {
        for file in [
            sql!("fill/plans"),
            sql!("fill/connections"),
            sql!("fill/asks"),
        ] {
            start(file, &mut all).await?;
        }
    }
    step("committing", "", all.commit()).await?;
    // Also what a start that was cut off here left without a commit.
    for file in [sql!("tables/add"), sql!("tables/commit")] {
        start(file, &mut one).await?;
    }
    step("closing", "", one.close()).await?;
    Ok(())
}

async fn start(file: Sql, on: &mut MySqlConnection) -> Result<(), sqlx::Error> {
    step("starting", file.file, sqlx::raw_sql(file.text).execute(on)).await?;
    Ok(())
}

/// What to do when it doesn't open.
fn hint(e: &sqlx::Error) -> &'static str {
    let said = e.as_database_error();
    let said = said.and_then(|e| e.try_downcast_ref::<MySqlDatabaseError>());
    match said.map(MySqlDatabaseError::number) {
        Some(1045) => {
            "It is up and refuses the password. It keeps the one of its first start: \
             that one belongs into `store` in config.toml, and as STORE_PASSWORD into .env"
        }
        Some(1049) => {
            "It is up and has no such database. After its very first start it needs a moment to make it: try again. \
             Otherwise the name is wrong, the last part of `store` in config.toml. compose.yaml says `blueprint`"
        }
        Some(_) => "It is up, and this went wrong there",
        None if matches!(e, sqlx::Error::Configuration(_)) => {
            "`store` in config.toml isn't an address. scripts/setup.sh writes one"
        }
        None => "Is it started? docs/README.md says how",
    }
}

/// Somebody else wrote the same row: the same version of a record, or the same id.
/// Dolt lets both write, and refuses the one that commits second, with 40001.
/// A row that was there before this transaction began is a duplicate, number 1062.
/// Dolt 2.9.1 gives that the state HY000, which says nothing. MySQL gives it 23000.
fn first(e: &sqlx::Error) -> bool {
    let said = e.as_database_error();
    let said = said.and_then(|e| e.try_downcast_ref::<MySqlDatabaseError>());
    said.is_some_and(|e| e.number() == 1062 || matches!(e.code(), Some("40001" | "23000")))
}

/// Before the commit: nothing was saved.
fn before(e: sqlx::Error) -> Refused {
    if first(&e) {
        Refused::First
    } else {
        Refused::Busy(e.to_string())
    }
}

fn busy(e: sqlx::Error) -> Refused {
    Refused::Busy(e.to_string())
}

fn version(n: u64, text: &str) -> Version {
    Version {
        n,
        value: serde_json::from_str(text).ok(),
    }
}

async fn known(on: &mut MySqlConnection, who: &str, id: &str) -> Result<Option<Done>, Refused> {
    let file = sql!("queries/known");
    let row = sqlx::query_as::<_, (String, String)>(file.text);
    let row = row.bind(who.as_bytes()).bind(id.as_bytes());
    let row = step("reading", file.file, row.fetch_optional(on));
    let Some((mark, answer)) = within(ANSWER, row).await.map_err(busy)? else {
        return Ok(None);
    };
    // It was saved. The answer to it is what nobody can tell any more.
    let unreadable = |e| Refused::Unknown(format!("the answer of this id can't be read: {e}"));
    Ok(Some(Done {
        who: who.to_owned(),
        id: id.to_owned(),
        mark,
        answer: serde_json::from_str(&answer).map_err(unreadable)?,
    }))
}

/// Whatever isn't about a plan or a project stays out of the commits.
fn is_plan(kind: &str) -> bool {
    matches!(kind, "plan" | "project")
}

type Query<'q> = QueryAs<'q, MySql, (u64, String), MySqlArguments>;

struct Row<'q> {
    file: &'static str,
    query: Query<'q>,
}

impl Row<'_> {
    fn bind(self, at: Option<u64>) -> Self {
        let query = self.query.bind(at);
        Self { query, ..self }
    }
}

/// Project, name, line, made_by. The last two are empty in a row that Blueprint didn't write whole.
type LineRow = (Vec<u8>, Vec<u8>, Option<String>, Option<String>);

/// One that can't be read any more hides no other: it is empty, as that of a plan that can't be read.
fn lined((project, key, short, made_by): LineRow, is_open: bool) -> Lined {
    Lined {
        project: text(&project),
        key: text(&key),
        line: Line {
            is_open,
            short: serde_json::from_str(&short.unwrap_or_default()).unwrap_or_default(),
            made_by: made_by.unwrap_or_default(),
        },
    }
}

fn text(name: &[u8]) -> String {
    String::from_utf8_lossy(name).into_owned()
}

/// One version of the record at this place. Each of these files begins with the three names.
fn placed<'q>(Sql { file, text }: Sql, place: &'q Place) -> Row<'q> {
    let query = sqlx::query_as(text)
        .bind(place.kind.as_bytes())
        .bind(place.project.as_bytes())
        .bind(place.key.as_bytes());
    Row { file, query }
}

async fn one(row: Row<'_>, on: &mut MySqlConnection) -> Result<Option<Version>, sqlx::Error> {
    let row = step("reading", row.file, row.query.fetch_optional(on));
    let row = within(ANSWER, row).await?;
    Ok(row.map(|(n, text)| version(n, &text)))
}

/// One record on top of version `on`, or `First` when another one is the newest.
async fn write(all: &mut MySqlConnection, done: &Done, record: &Record) -> Result<(), Refused> {
    let Record {
        place,
        on,
        value,
        line,
    } = record;
    let on = *on;
    let file = match (is_plan(place.kind), on) {
        (true, 0) => sql!("queries/plan_first"),
        (true, _) => sql!("queries/plan_next"),
        (false, _) => {
            let newest = placed(sql!("queries/connection"), place);
            let newest = newest.bind(None).bind(None);
            let newest = one(newest, &mut *all).await.map_err(before)?;
            if newest.map_or(0, |newest| newest.n) != on {
                return Err(Refused::First);
            }
            sql!("queries/connection_next")
        }
    };
    let mut row = sqlx::query(file.text).bind(value.to_string());
    if is_plan(place.kind) {
        let line = line.as_ref();
        row = row
            .bind(line.map(|line| line.is_open))
            .bind(line.map(|line| line.short.to_string()))
            .bind(line.map(|line| line.made_by.as_str()));
    }
    let row = row
        .bind(done.who.as_bytes())
        .bind(done.id.as_bytes())
        .bind(place.kind.as_bytes())
        .bind(place.project.as_bytes())
        .bind(place.key.as_bytes())
        .bind(on);
    let row = step("saving", file.file, row.execute(&mut *all));
    let row = within(ANSWER, row).await.map_err(before)?;
    match row.rows_affected() {
        1 => Ok(()),
        _ => Err(Refused::First),
    }
}

/// The ask and the places, and never a text of a plan. The connection is the author.
fn message(done: &Done, records: &[Record]) -> String {
    // As JSON, so that no name can begin a line of its own.
    let mut lines = vec![format!("ask {} of {}", json!(done.id), json!(done.who))];
    let places = records.iter();
    lines.extend(places.map(|Record { place, on, .. }| {
        let Place { kind, project, key } = place;
        format!(
            "{kind} {} {}, version {}",
            json!(project),
            json!(key),
            on + 1
        )
    }));
    lines.join("\n")
}

async fn get(
    on: &mut MySqlConnection,
    place: &Place,
    at: Option<u64>,
) -> Result<Option<Version>, sqlx::Error> {
    if !is_plan(place.kind) {
        let row = placed(sql!("queries/connection"), place).bind(at).bind(at);
        return one(row, on).await;
    }
    let newest = one(placed(sql!("queries/plan"), place), on).await?;
    let Some(at) = at else { return Ok(newest) };
    if newest.as_ref().is_none_or(|newest| newest.n == at) {
        return Ok(newest);
    }
    for file in [sql!("queries/plan_old"), sql!("queries/plan_older")] {
        let old = one(placed(file, place).bind(Some(at)), on).await?;
        if old.is_some() {
            return Ok(old);
        }
    }
    Ok(None)
}

/// All of it, up to the commit, which ends the transaction. When it returns before that, nothing was saved.
async fn save(all: &mut MySqlConnection, done: Done, records: Vec<Record>) -> Result<(), Refused> {
    if let Some(first) = known(all, &done.who, &done.id).await? {
        return Err(Refused::Known(Box::new(first)));
    }
    for record in &records {
        write(all, &done, record).await?;
    }
    let file = sql!("queries/done");
    let ask = sqlx::query(file.text)
        .bind(done.who.as_bytes())
        .bind(done.id.as_bytes())
        .bind(&done.mark)
        .bind(done.answer.to_string());
    let ask = step("saving", file.file, ask.execute(&mut *all));
    within(ANSWER, ask).await.map_err(before)?;
    let connection = done.who.split('/').next().unwrap_or_default();
    let file = sql!("queries/commit");
    let commit = sqlx::query(file.text)
        .bind(message(&done, &records))
        .bind(format!("{connection} <{connection}@blueprint>"));
    // It ends the transaction, so nothing is left to roll back after it.
    let commit = step("committing", file.file, commit.execute(&mut *all));
    within(ANSWER, commit).await.map_err(|e| {
        if first(&e) {
            Refused::First
        } else {
            Refused::Unknown(e.to_string())
        }
    })?;
    Ok(())
}

impl Store for Dolt {
    async fn add(&self, done: Done, records: Vec<Record>) -> Result<(), Refused> {
        let mut on = self.connections.lend().await.map_err(busy)?;
        let all = step("beginning", "", on.begin());
        let mut all = within(ANSWER, all).await.map_err(busy)?;
        let saved = save(&mut all, done, records).await;
        // When a statement failed, the connection is closed, and that rolls it back too. After the commit nothing is left of it.
        let works = !matches!(saved, Err(Refused::Busy(_) | Refused::Unknown(_)));
        if works
            && within(ALIVE, step("rolling back", "", all.rollback()))
                .await
                .is_ok()
        {
            on.back();
        }
        saved
    }

    async fn get(&self, place: &Place, at: Option<u64>) -> Result<Option<Version>, Refused> {
        let mut on = self.connections.lend().await.map_err(busy)?;
        let got = get(&mut on, place, at).await.map_err(busy)?;
        on.back();
        Ok(got)
    }

    async fn list(
        &self,
        kind: &'static str,
        project: &str,
    ) -> Result<Vec<(String, Version)>, Refused> {
        let mut on = self.connections.lend().await.map_err(busy)?;
        let file = match is_plan(kind) {
            true => sql!("queries/plans"),
            false => sql!("queries/connections"),
        };
        let rows = sqlx::query_as::<_, (Vec<u8>, u64, String)>(file.text);
        let rows = rows.bind(kind.as_bytes()).bind(project.as_bytes());
        let rows = step("reading", file.file, rows.fetch_all(&mut *on));
        let rows = within(ANSWER, rows).await.map_err(busy)?;
        on.back();
        let newest = rows.into_iter().map(|(name, n, text)| {
            let name = String::from_utf8_lossy(&name).into_owned();
            (name, version(n, &text))
        });
        Ok(newest.collect())
    }

    async fn numbers(
        &self,
        kind: &'static str,
        project: &str,
    ) -> Result<Vec<(String, u64)>, Refused> {
        let mut on = self.connections.lend().await.map_err(busy)?;
        let file = match is_plan(kind) {
            true => sql!("queries/plans_n"),
            false => sql!("queries/connections_n"),
        };
        let rows = sqlx::query_as::<_, (Vec<u8>, u64)>(file.text);
        let rows = rows.bind(kind.as_bytes()).bind(project.as_bytes());
        let rows = step("reading", file.file, rows.fetch_all(&mut *on));
        let rows = within(ANSWER, rows).await.map_err(busy)?;
        on.back();
        Ok(rows.into_iter().map(|(name, n)| (text(&name), n)).collect())
    }

    async fn lines(&self, projects: &[String], which: Which) -> Result<Vec<Lined>, Refused> {
        let mut on = self.connections.lend().await.map_err(busy)?;
        let projects = json!(projects).to_string();
        let is_open = matches!(which, Which::Open);
        let file = match which {
            Which::Open => sql!("queries/lines_open"),
            Which::Done { .. } => sql!("queries/lines_done"),
        };
        let rows = sqlx::query_as::<_, LineRow>(file.text);
        let rows = match which {
            Which::Open => rows.bind(projects),
            Which::Done { after, most } => {
                let (project, name) = after.unwrap_or_default();
                rows.bind(project.clone().into_bytes())
                    .bind(project.into_bytes())
                    .bind(name.into_bytes())
                    .bind(projects)
                    .bind(most as u64)
            }
        };
        let rows = step("reading", file.file, rows.fetch_all(&mut *on));
        let rows = within(ANSWER, rows).await.map_err(busy)?;
        on.back();
        Ok(rows.into_iter().map(|row| lined(row, is_open)).collect())
    }

    async fn unlined(
        &self,
        made_by: &str,
        after: After,
        most: usize,
    ) -> Result<Vec<(Place, Version)>, Refused> {
        let mut on = self.connections.lend().await.map_err(busy)?;
        let file = sql!("queries/unlined");
        let rows = sqlx::query_as::<_, (Vec<u8>, Vec<u8>, u64, String)>(file.text);
        let (project, name) = after.unwrap_or_default();
        let rows = rows
            .bind(project.clone().into_bytes())
            .bind(project.into_bytes())
            .bind(name.into_bytes())
            .bind(made_by)
            .bind(most as u64);
        // Here and in `line` nobody waits for an answer: it takes as long as the connection holds.
        let rows = step("starting", file.file, rows.fetch_all(&mut *on));
        let rows = rows.await.map_err(busy)?;
        on.back();
        let plans = rows.into_iter().map(|(project, key, n, value)| {
            let place = Place {
                kind: "plan",
                project: text(&project),
                key: text(&key),
            };
            (place, version(n, &value))
        });
        Ok(plans.collect())
    }

    async fn line(&self, lines: Vec<(Place, u64, Line)>) -> Result<(), Refused> {
        let mut on = self.connections.lend().await.map_err(busy)?;
        let all = step("beginning", "", on.begin());
        let mut all = all.await.map_err(busy)?;
        let file = sql!("queries/line");
        // One by one: many in one statement take Dolt four to twenty times as long.
        for (place, n, line) in &lines {
            let row = sqlx::query(file.text)
                .bind(line.is_open)
                .bind(line.short.to_string())
                .bind(&line.made_by)
                .bind(place.kind.as_bytes())
                .bind(place.project.as_bytes())
                .bind(place.key.as_bytes())
                .bind(*n);
            let row = step("starting", file.file, row.execute(&mut *all));
            row.await.map_err(before)?;
        }
        let file = sql!("queries/lines_commit");
        let commit = sqlx::query(file.text);
        let commit = step("committing", file.file, commit.execute(&mut *all));
        commit.await.map_err(before)?;
        let back = step("rolling back", "", all.rollback());
        if within(ALIVE, back).await.is_ok() {
            on.back();
        }
        Ok(())
    }

    async fn find(&self, who: &str, id: &str) -> Result<Option<Done>, Refused> {
        let mut on = self.connections.lend().await.map_err(busy)?;
        let known = known(&mut on, who, id).await?;
        on.back();
        Ok(known)
    }
}
