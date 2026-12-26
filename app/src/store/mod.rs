//! Keeps everything, in Dolt.
//! In and out: `Store` in core/src/ports.rs. What it has to hold to is tried by checks/.
//! Check: scripts/up.sh

use sqlx::{MySqlPool, mysql::MySqlPoolOptions};
use std::time::Duration;

pub struct Dolt {
    pool: MySqlPool,
}

impl Dolt {
    pub async fn open(address: &str) -> anyhow::Result<Self> {
        let pool = MySqlPoolOptions::new()
            .max_connections(5)
            .acquire_timeout(Duration::from_secs(5));
        let pool = pool.connect(address).await;
        let pool = pool.map_err(|e| {
            anyhow::anyhow!("Dolt doesn't answer: {e}. Is it started? docs/README.md says how")
        })?;
        Ok(Self { pool })
    }

    pub async fn up(&self) -> bool {
        let version = sqlx::query_scalar::<_, String>("select dolt_version()");
        version.fetch_one(&self.pool).await.is_ok()
    }
}
