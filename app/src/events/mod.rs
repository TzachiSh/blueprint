//! Tells others to look again, by NATS.
//! In and out: `Events` in core/src/ports.rs. What goes out names no project and no plan.
//! Check: scripts/up.sh

use async_nats::connection::State;
use blueprint_contract::BELL;
use blueprint_core::ports::Events;
use std::time::Duration;

#[derive(Clone)]
pub struct Nats {
    client: async_nats::Client,
}

impl Nats {
    pub async fn open(address: &str) -> anyhow::Result<Self> {
        let at: async_nats::ServerAddr = address.parse()?;
        let user = at.username().unwrap_or_default().to_owned();
        let password = at.password().unwrap_or_default().to_owned();
        let client = async_nats::ConnectOptions::with_user_and_password(user, password);
        // Blueprint also runs without NATS, and finds it when it comes.
        let client = client.retry_on_initial_connect();
        let client = client.connect(at).await;
        let client = client
            .map_err(|e| anyhow::anyhow!("NATS: {e}. `events` in config.toml is its address"))?;
        let nats = Self { client };
        // It connects beside this. A moment, so that whoever starts Blueprint hears when it is away.
        for _ in 0..20 {
            if nats.up().await {
                break;
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        Ok(nats)
    }

    pub async fn up(&self) -> bool {
        self.client.connection_state() == State::Connected
    }
}

impl Events for Nats {
    async fn tell(&self, _project: &str, _plan: Option<&str>) {
        // While NATS is away, what is published piles up and in the end waits for it. A bell that is late is no use.
        if !self.up().await {
            return;
        }
        if let Err(e) = self.client.publish(BELL, "".into()).await {
            tracing::warn!(error = %e, "nobody was told");
        }
    }
}
