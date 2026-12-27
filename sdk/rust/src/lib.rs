//! For whoever connects to Blueprint: `ask`, and nothing that decides.

pub use blueprint_contract as contract;

use contract::{ASK_PATH, ASKS, HEALTH_PATH, VERSION, WINDOW, asks::Capability};
use serde_json::{Value, json};
use std::{
    fmt,
    time::{Duration, Instant},
};
use tokio::time::{sleep, timeout};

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
    /// It was sent, and the answer never came. With its id, when it may have been saved.
    Lost(Option<String>),
    /// Somebody took the connection and said nothing for `LONGEST`. The id as above.
    Silent(String, Option<String>),
    /// It can't be sent like this.
    Unsent(String),
}

impl fmt::Display for Failed {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Away(at) => write!(f, "Blueprint isn't up at {at}. `blueprint up` starts it"),
            Self::Stranger(at) => write!(f, "What listens at {at} isn't Blueprint"),
            Self::Lost(id) => {
                f.write_str("The connection was lost")?;
                again(f, id.as_deref())
            }
            Self::Silent(at, id) => {
                let longest = LONGEST.as_secs();
                write!(
                    f,
                    "There was no answer from {at} within {longest} seconds. \
                     Whoever runs `blueprint up` stops it and starts it again"
                )?;
                again(f, id.as_deref())
            }
            Self::Unsent(why) => write!(f, "The ask can't be sent: {why}"),
        }
    }
}

/// How to go on when nobody knows whether the ask arrived.
fn again(f: &mut fmt::Formatter<'_>, id: Option<&str>) -> fmt::Result {
    match id {
        Some(id) => write!(
            f,
            ". The ask may have been saved. Repeat it exactly as it was, with the old `rev`, and add `--id {id}`: \
             that gives its answer, and does nothing twice"
        ),
        None => f.write_str(". This ask saves nothing, so just repeat it"),
    }
}

impl std::error::Error for Failed {}

/// So often, and with this pause, an ask whose answer never came is sent again. A restart of Blueprint fits in.
const AGAIN: u32 = 10;
const PAUSE: Duration = Duration::from_millis(500);
/// Nobody takes longer for an answer, on top of the `wait` that an ask has.
const LONGEST: Duration = Duration::from_secs(30);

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
    /// where there is none. When the connection is lost, the same `id` goes again. When no answer comes, it ends.
    pub async fn ask(&self, ask: Value) -> Result<Value, Failed> {
        let Value::Object(mut ask) = ask else {
            return Err(Failed::Unsent("it isn't an object".into()));
        };
        ask.insert("v".into(), json!(VERSION));
        if !ask.contains_key("id") {
            ask.insert("id".into(), json!(new_id()?));
        }
        let wait = ask.get("args").and_then(|args| args["wait"].as_u64());
        let wait = Duration::from_secs(wait.unwrap_or_default());
        let began = Instant::now();
        let id = ask["id"].as_str().filter(|_| changes(ask.get("do")));
        let id = id.map(ToOwned::to_owned);
        for again in 0..=AGAIN {
            if again > 0 {
                sleep(PAUSE).await;
            }
            // One that waits begins its wait anew. For all others the time is over once.
            let longest = match wait.is_zero() {
                true => LONGEST.saturating_sub(began.elapsed()),
                false => LONGEST.saturating_add(wait),
            };
            let sent = self.http.post(format!("{}{ASK_PATH}", self.address));
            let sent = sent.bearer_auth(&self.key).header(WINDOW, &self.window);
            let Ok(answer) = timeout(longest, self.answer(sent.json(&ask))).await else {
                return Err(Failed::Silent(self.address.clone(), id));
            };
            match answer {
                Err(Failed::Away(at)) if again == 0 => return Err(Failed::Away(at)),
                Err(Failed::Away(_) | Failed::Lost(_)) => {}
                answered => return answered,
            }
        }
        Err(Failed::Lost(id))
    }

    /// Which parts are up.
    pub async fn health(&self) -> Result<Value, Failed> {
        let got = self.http.get(format!("{}{HEALTH_PATH}", self.address));
        let answer = timeout(LONGEST, self.answer(got)).await;
        match answer.unwrap_or_else(|_| Err(Failed::Silent(self.address.clone(), None))) {
            // Whatever hangs up on this isn't Blueprint.
            Err(Failed::Lost(_)) => Err(Failed::Stranger(self.address.clone())),
            answered => answered,
        }
    }

    async fn answer(&self, sent: reqwest::RequestBuilder) -> Result<Value, Failed> {
        let failed = |e: reqwest::Error| match () {
            () if e.is_builder() => Failed::Unsent(e.to_string()),
            () if e.is_connect() => Failed::Away(self.address.clone()),
            () => Failed::Lost(None),
        };
        let got = sent.send().await.map_err(failed)?;
        let got = got.bytes().await.map_err(failed)?;
        let answer: Option<Value> = serde_json::from_slice(&got).ok();
        answer
            .filter(|answer| answer["ok"].is_boolean())
            .ok_or_else(|| Failed::Stranger(self.address.clone()))
    }
}

/// Whether an ask may save something: all but those that the contract gives to whoever only looks.
fn changes(what: Option<&Value>) -> bool {
    let schema: Value = serde_json::from_str(ASKS).unwrap_or_default();
    let all = schema["$defs"].as_object().into_iter().flatten();
    let mut same = all.filter(|(_, one)| one["properties"]["do"].get("const") == what);
    !same.any(|(_, one)| match &one["x-needs"] {
        Value::Null => true,
        needs => [Capability::Read, Capability::Search]
            .map(|can| json!(can))
            .contains(needs),
    })
}

fn new_id() -> Result<String, Failed> {
    let mut made = [0u8; 16];
    getrandom::fill(&mut made)
        .map_err(|_| Failed::Unsent("this computer gives no random numbers".into()))?;
    Ok(made.iter().map(|byte| format!("{byte:02x}")).collect())
}
