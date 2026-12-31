//! Once, at the start: the plans get the form that they have from now on, and the empty tables of an older Blueprint go.
//! The next pull request takes this out.
//! Check: checks::the_plans_move in app/src/checks.rs

use super::save;
use blueprint_core::{
    moved,
    ports::{Done, Place},
};
use serde_json::{Value, json};
use sqlx::{Connection, MySqlConnection};
use std::time::{SystemTime, UNIX_EPOCH};

/// The tables of an older Blueprint may go only when nothing is in them.
pub(super) async fn are_empty(one: &mut MySqlConnection) -> anyhow::Result<()> {
    for (name, rows) in [
        ("records", sql!("move/records")),
        ("done", sql!("move/done")),
    ] {
        let there = sqlx::query_scalar::<_, i64>(sql!("move/is_there")).bind(name);
        if there.fetch_one(&mut *one).await? == 0 {
            continue;
        }
        let rows = sqlx::query_scalar::<_, i64>(rows);
        let rows = rows.fetch_one(&mut *one).await?;
        anyhow::ensure!(
            rows == 0,
            "Dolt: the table `{name}` of an older Blueprint has {rows} rows. Nothing was changed"
        );
    }
    Ok(())
}

/// All plans in one save, or none.
pub(super) async fn plans(one: &mut MySqlConnection) -> anyhow::Result<()> {
    let mut all = one.begin().await?;
    let rows = sqlx::query_as::<_, (Vec<u8>, Vec<u8>, u64, String)>(sql!("move/plans"));
    let mut records = Vec::new();
    for (project, key, n, text) in rows.fetch_all(&mut *all).await? {
        let place = Place {
            kind: "plan",
            project: String::from_utf8(project)?,
            key: String::from_utf8(key)?,
        };
        // One that can't be read stays as it is.
        let Ok(record) = serde_json::from_str::<Value>(&text) else {
            continue;
        };
        let new = moved(&record).map_err(|says| {
            let (project, key) = (json!(place.project), json!(place.key));
            anyhow::anyhow!(
                "The plan {key} of {project} can't be moved: {says}. No plan was changed"
            )
        })?;
        if let Some(new) = new {
            records.push((place, n, new));
        }
    }
    if !records.is_empty() {
        let id = SystemTime::now().duration_since(UNIX_EPOCH)?.as_nanos();
        let done = Done {
            who: "core/".into(),
            id: format!("move-{id}"),
            mark: String::new(),
            answer: json!({}),
        };
        let saved = save(&mut all, done, records).await;
        saved.map_err(|e| anyhow::anyhow!("Dolt: the plans weren't moved: {e}"))?;
    }
    all.rollback().await?;
    Ok(())
}

/// Dolt ends a transaction at each `drop`. A start that is cut off between them goes on at the next one.
pub(super) async fn drops(one: &mut MySqlConnection) -> anyhow::Result<()> {
    for file in [
        sql!("move/drop_records"),
        sql!("move/drop_done"),
        sql!("move/ignored"),
    ] {
        sqlx::raw_sql(file).execute(&mut *one).await?;
    }
    Ok(())
}
