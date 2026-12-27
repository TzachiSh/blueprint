//! Keeps everything, in Dolt.
//! In and out: `Store` in core/src/ports.rs. What it has to hold to is tried by checks/.
//! Check: scripts/up.sh

use blueprint_core::ports::{Done, Place, Refused, Store, Version};
use serde_json::Value;
use sqlx::{
    MySql, MySqlPool,
    mysql::{MySqlDatabaseError, MySqlPoolOptions},
};
use std::time::Duration;

/// Made at the first start. Names are kept as bytes, so they count to the letter.
/// A record and an answer are kept as text: as JSON, Dolt would give `1.0` back as `1`.
/// A record names the ask that wrote it. Dolt lets two transactions write the same row
/// when both write the same into it, and so two asks never do.
const TABLES: [&str; 2] = [
    "create table if not exists records (
        kind varbinary(16) not null,
        project varbinary(400) not null,
        name varbinary(256) not null,
        n bigint unsigned not null,
        value longtext not null,
        who varbinary(1024) not null,
        id varbinary(800) not null,
        primary key (kind, project, name, n)
    )",
    "create table if not exists done (
        who varbinary(1024) not null,
        id varbinary(800) not null,
        mark text not null,
        answer longtext not null,
        primary key (who, id)
    )",
];

#[derive(Clone)]
pub struct Dolt {
    pool: MySqlPool,
}

impl Dolt {
    pub async fn open(address: &str) -> anyhow::Result<Self> {
        let pool = MySqlPoolOptions::new()
            .max_connections(5)
            .acquire_timeout(Duration::from_secs(5));
        let pool = pool.connect(address).await;
        let pool = pool.map_err(|e| anyhow::anyhow!("Dolt: {e}. {}", hint(&e)))?;
        for table in TABLES {
            sqlx::query(table).execute(&pool).await?;
        }
        Ok(Self { pool })
    }

    pub async fn up(&self) -> bool {
        let version = sqlx::query_scalar::<_, String>("select dolt_version()");
        version.fetch_one(&self.pool).await.is_ok()
    }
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

async fn known<'e>(
    on: impl sqlx::Executor<'e, Database = MySql>,
    who: &str,
    id: &str,
) -> Result<Option<Done>, Refused> {
    let row = sqlx::query_as::<_, (String, String)>(
        "select mark, answer from done where who = ? and id = ?",
    );
    let row = row.bind(who.as_bytes()).bind(id.as_bytes());
    let Some((mark, answer)) = row.fetch_optional(on).await.map_err(busy)? else {
        return Ok(None);
    };
    let unreadable = |e| Refused::Busy(format!("the answer of this id can't be read: {e}"));
    Ok(Some(Done {
        who: who.to_owned(),
        id: id.to_owned(),
        mark,
        answer: serde_json::from_str(&answer).map_err(unreadable)?,
    }))
}

impl Store for Dolt {
    async fn add(&self, done: Done, records: Vec<(Place, u64, Value)>) -> Result<(), Refused> {
        // When this returns before the commit, the transaction is dropped, and that rolls it back.
        let mut all = self.pool.begin().await.map_err(busy)?;
        if let Some(first) = known(&mut *all, &done.who, &done.id).await? {
            return Err(Refused::Known(Box::new(first)));
        }
        for (place, on, value) in &records {
            let newest = sqlx::query_scalar::<_, u64>(
                "select n from records where kind = ? and project = ? and name = ?
                 order by n desc limit 1",
            );
            let newest = newest
                .bind(place.kind.as_bytes())
                .bind(place.project.as_bytes())
                .bind(place.key.as_bytes());
            let newest = newest.fetch_optional(&mut *all).await.map_err(before)?;
            if newest.unwrap_or(0) != *on {
                return Err(Refused::First);
            }
            let record = sqlx::query(
                "insert into records (kind, project, name, n, value, who, id)
                 values (?, ?, ?, ?, ?, ?, ?)",
            );
            let record = record
                .bind(place.kind.as_bytes())
                .bind(place.project.as_bytes())
                .bind(place.key.as_bytes())
                .bind(on + 1)
                .bind(value.to_string())
                .bind(done.who.as_bytes())
                .bind(done.id.as_bytes());
            record.execute(&mut *all).await.map_err(before)?;
        }
        let ask = sqlx::query("insert into done (who, id, mark, answer) values (?, ?, ?, ?)");
        let ask = ask
            .bind(done.who.as_bytes())
            .bind(done.id.as_bytes())
            .bind(&done.mark)
            .bind(done.answer.to_string());
        ask.execute(&mut *all).await.map_err(before)?;
        all.commit().await.map_err(|e| {
            if first(&e) {
                Refused::First
            } else {
                Refused::Unknown(e.to_string())
            }
        })
    }

    async fn get(&self, place: &Place, at: Option<u64>) -> Result<Option<Version>, Refused> {
        let row = sqlx::query_as::<_, (u64, String)>(
            "select n, value from records where kind = ? and project = ? and name = ?
             and (? is null or n = ?) order by n desc limit 1",
        );
        let row = row
            .bind(place.kind.as_bytes())
            .bind(place.project.as_bytes())
            .bind(place.key.as_bytes())
            .bind(at)
            .bind(at);
        let row = row.fetch_optional(&self.pool).await.map_err(busy)?;
        Ok(row.map(|(n, text)| version(n, &text)))
    }

    async fn list(
        &self,
        kind: &'static str,
        project: &str,
    ) -> Result<Vec<(String, Version)>, Refused> {
        let rows = sqlx::query_as::<_, (Vec<u8>, u64, String)>(
            "select name, n, value from records r where kind = ? and project = ? and n =
             (select max(n) from records where kind = r.kind and project = r.project and name = r.name)
             order by name",
        );
        let rows = rows.bind(kind.as_bytes()).bind(project.as_bytes());
        let rows = rows.fetch_all(&self.pool).await.map_err(busy)?;
        let newest = rows.into_iter().map(|(name, n, text)| {
            let name = String::from_utf8_lossy(&name).into_owned();
            (name, version(n, &text))
        });
        Ok(newest.collect())
    }

    async fn find(&self, who: &str, id: &str) -> Result<Option<Done>, Refused> {
        known(&self.pool, who, id).await
    }
}
