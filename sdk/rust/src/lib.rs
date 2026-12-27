//! For whoever connects to Blueprint: `ask`, and nothing that decides.

pub use blueprint_contract as contract;

use contract::{ASK_PATH, HEALTH_PATH, VERSION, WINDOW};
use serde_json::{Value, json};
use std::{fmt, time::Duration};

pub struct Client {
    address: String,
    key: String,
    window: String,
    http: reqwest::Client,
}

/// Why there is no answer. A refusal is an answer.
#[derive(Debug)]
pub enum Failed {
    /// Nobody listens there.
    Away(String),
    /// Somebody listens there, and it isn't Blueprint.
    Stranger(String),
    /// It was sent, and the answer never came. With the same id it can be asked again.
    Lost(String),
    /// It can't be sent like this.
    Unsent(String),
}

impl fmt::Display for Failed {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Away(at) => write!(f, "Blueprint isn't up at {at}. `blueprint up` starts it"),
            Self::Stranger(at) => write!(f, "What listens at {at} isn't Blueprint"),
            Self::Lost(id) => write!(
                f,
                "The connection was lost, and the ask may have been saved. \
                 The same ask with the id {id} gives its answer, and does nothing twice"
            ),
            Self::Unsent(why) => write!(f, "The ask can't be sent: {why}"),
        }
    }
}

impl std::error::Error for Failed {}

/// So often, and with this pause, an ask whose answer never came is sent again. A restart of Blueprint fits in.
const AGAIN: u32 = 10;
const PAUSE: Duration = Duration::from_millis(500);

impl Client {
    pub fn new(address: &str, key: &str, window: &str) -> Result<Self, reqwest::Error> {
        Ok(Self {
            address: address.trim_end_matches('/').into(),
            key: key.into(),
            window: window.into(),
            // The key goes to this computer and never to a proxy, nor to where somebody sends it on.
            http: reqwest::Client::builder()
                .no_proxy()
                .redirect(reqwest::redirect::Policy::none())
                .build()?,
        })
    }

    pub fn address(&self) -> &str {
        &self.address
    }

    /// Sends an ask and gives back the answer. A refusal is an answer too. The version is put in here, and an `id`
    /// where there is none. When the connection is lost, the same `id` goes again.
    pub async fn ask(&self, ask: Value) -> Result<Value, Failed> {
        let Value::Object(mut ask) = ask else {
            return Err(Failed::Unsent("it isn't an object".into()));
        };
        ask.insert("v".into(), json!(VERSION));
        if !ask.contains_key("id") {
            ask.insert("id".into(), json!(new_id()?));
        }
        for again in 0..=AGAIN {
            if again > 0 {
                tokio::time::sleep(PAUSE).await;
            }
            let sent = self.http.post(format!("{}{ASK_PATH}", self.address));
            let sent = sent.bearer_auth(&self.key).header(WINDOW, &self.window);
            match self.answer(sent.json(&ask)).await {
                Err(Failed::Away(at)) if again == 0 => return Err(Failed::Away(at)),
                Err(Failed::Away(_) | Failed::Lost(_)) => {}
                answered => return answered,
            }
        }
        Err(Failed::Lost(ask["id"].as_str().unwrap_or_default().into()))
    }

    /// Which parts are up.
    pub async fn health(&self) -> Result<Value, Failed> {
        let got = self.http.get(format!("{}{HEALTH_PATH}", self.address));
        match self.answer(got).await {
            // Whatever hangs up on this isn't Blueprint.
            Err(Failed::Lost(_)) => Err(Failed::Stranger(self.address.clone())),
            answered => answered,
        }
    }

    async fn answer(&self, sent: reqwest::RequestBuilder) -> Result<Value, Failed> {
        let failed = |e: reqwest::Error| match () {
            () if e.is_builder() => Failed::Unsent(e.to_string()),
            () if e.is_connect() => Failed::Away(self.address.clone()),
            () => Failed::Lost(String::new()),
        };
        let got = sent.send().await.map_err(failed)?;
        let got = got.bytes().await.map_err(failed)?;
        let answer: Option<Value> = serde_json::from_slice(&got).ok();
        answer
            .filter(|answer| answer["ok"].is_boolean())
            .ok_or_else(|| Failed::Stranger(self.address.clone()))
    }
}

fn new_id() -> Result<String, Failed> {
    let mut made = [0u8; 16];
    getrandom::fill(&mut made)
        .map_err(|_| Failed::Unsent("this computer gives no random numbers".into()))?;
    Ok(made.iter().map(|byte| format!("{byte:02x}")).collect())
}
