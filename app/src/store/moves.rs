//! Once, at the start: the plans get the form that they have from now on, and the empty tables of an older Blueprint go.
//! The next pull request takes this out.
//! Check: checks::the_plans_move in app/src/checks.rs

use super::{Sql, start, step};
use blueprint_core::moved;
use serde_json::{Value, json};
use sqlx::{Connection, MySqlConnection};

/// The tables of an older Blueprint may go only when nothing is in them.
pub(super) async fn are_empty(one: &mut MySqlConnection) -> anyhow::Result<()> {
    for (name, rows) in [
        ("records", sql!("move/records")),
        ("done", sql!("move/done")),
    ] {
        let asks = sql!("move/is_there");
        let there = sqlx::query_scalar::<_, i64>(asks.text).bind(name);
        if step("starting", asks.file, there.fetch_one(&mut *one)).await? == 0 {
            continue;
        }
        let count = sqlx::query_scalar::<_, i64>(rows.text);
        let rows = step("starting", rows.file, count.fetch_one(&mut *one)).await?;
        anyhow::ensure!(
            rows == 0,
            "Dolt: the table `{name}` of an older Blueprint has {rows} rows. Nothing was changed"
        );
    }
    Ok(())
}

/// All plans in one commit, or none. Each keeps its number, so whoever waits hears nothing of it.
pub(super) async fn plans(one: &mut MySqlConnection) -> anyhow::Result<()> {
    let mut all = step("beginning", "", one.begin()).await?;
    let file = sql!("move/plans");
    let rows = sqlx::query_as::<_, (Vec<u8>, Vec<u8>, String)>(file.text);
    let rows = step("starting", file.file, rows.fetch_all(&mut *all)).await?;
    let mut is_new = false;
    for (project, key, text) in rows {
        // One that can't be read stays as it is.
        let Ok(record) = serde_json::from_str::<Value>(&text) else {
            continue;
        };
        let new = moved(&record).map_err(|says| {
            let [project, key] = [&project, &key].map(|x| json!(String::from_utf8_lossy(x)));
            anyhow::anyhow!(
                "The plan {key} of {project} can't be moved: {says}. No plan was changed"
            )
        })?;
        let Some(new) = new else { continue };
        let file = sql!("move/plan");
        let row = sqlx::query(file.text).bind(new.to_string());
        let row = row.bind(project).bind(key).execute(&mut *all);
        step("starting", file.file, row).await?;
        is_new = true;
    }
    if is_new {
        let file = sql!("queries/commit");
        let commit = sqlx::query(file.text)
            .bind("the plans in their new form")
            .bind("blueprint <blueprint@blueprint>");
        step("committing", file.file, commit.execute(&mut *all)).await?;
    }
    step("rolling back", "", all.rollback()).await?;
    Ok(())
}

/// Dolt ends a transaction at each `drop`. A start that is cut off between them goes on at the next one.
pub(super) async fn drops(one: &mut MySqlConnection) -> anyhow::Result<()> {
    for file in [
        sql!("move/drop_records"),
        sql!("move/drop_done"),
        sql!("move/ignored"),
    ] {
        start(file, one).await?;
    }
    Ok(())
}
