//! Once, at the start: the plans get the form that they have from now on, and the empty tables of an older Blueprint go.
//! The next pull request takes this out.
//! Check: checks::the_plans_move in app/src/checks.rs

use blueprint_core::moved;
use serde_json::{Value, json};
use sqlx::{Connection, MySqlConnection};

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

/// All plans in one commit, or none. Each keeps its number, so whoever waits hears nothing of it.
pub(super) async fn plans(one: &mut MySqlConnection) -> anyhow::Result<()> {
    let mut all = one.begin().await?;
    let rows = sqlx::query_as::<_, (Vec<u8>, Vec<u8>, String)>(sql!("move/plans"));
    let mut is_new = false;
    for (project, key, text) in rows.fetch_all(&mut *all).await? {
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
        let row = sqlx::query(sql!("move/plan")).bind(new.to_string());
        row.bind(project).bind(key).execute(&mut *all).await?;
        is_new = true;
    }
    if is_new {
        let commit = sqlx::query(sql!("queries/commit"))
            .bind("the plans in their new form")
            .bind("blueprint <blueprint@blueprint>");
        commit.execute(&mut *all).await?;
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
