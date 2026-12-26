//! For whoever connects to Blueprint: `ask`, and nothing that decides.

use blueprint_contract::{ASK_PATH, HEALTH_PATH, VERSION};
use serde_json::{Value, json};

pub struct Client {
    address: String,
    key: String,
    window: String,
    http: reqwest::Client,
}

impl Client {
    pub fn new(address: &str, key: &str, window: &str) -> Result<Self, reqwest::Error> {
        Ok(Self {
            address: address.trim_end_matches('/').into(),
            key: key.into(),
            window: window.into(),
            // The key goes to this computer and never to a proxy.
            http: reqwest::Client::builder().no_proxy().build()?,
        })
    }

    /// Sends an ask and gives back the answer. A refusal is an answer too. The version is put in here.
    pub async fn ask(&self, mut ask: Value) -> Result<Value, reqwest::Error> {
        ask["v"] = json!(VERSION);
        let sent = self.http.post(format!("{}{ASK_PATH}", self.address));
        let sent = sent
            .bearer_auth(&self.key)
            .header("blueprint-window", &self.window);
        sent.json(&ask).send().await?.json().await
    }

    /// Which parts are up.
    pub async fn health(&self) -> Result<Value, reqwest::Error> {
        let got = self.http.get(format!("{}{HEALTH_PATH}", self.address));
        got.send().await?.json().await
    }
}
