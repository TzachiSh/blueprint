//! For whoever connects to Blueprint: `ask`, and nothing that decides.

pub use blueprint_contract as contract;

use contract::{ASK_PATH, ASKS, HEALTH_PATH, VERSION, WINDOW, asks::Capability, code};
use reqwest::{
    Url,
    header::{AUTHORIZATION, HeaderValue},
};
use serde_json::{Value, json};
use std::{
    fmt,
    time::{Duration, Instant},
};
use tokio::time::{sleep, timeout};

pub struct Client {
    address: String,
    key: HeaderValue,
    window: HeaderValue,
    longest: Duration,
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
    /// Somebody took the connection and said nothing for this long. The id as above.
    Silent(String, Duration, Option<String>),
    /// It can't be sent like this.
    Unsent(String),
}

impl Failed {
    /// In words, and `repeat` says how somebody gives the id when they ask again.
    pub fn says(&self, repeat: impl Fn(&str) -> String) -> String {
        let again = |id: &Option<String>| match id {
            Some(id) => format!(
                "The ask may have been saved. Repeat it exactly as it was, with the old `rev`, and {}: \
                 that gives its answer, and does nothing twice",
                repeat(id)
            ),
            None => "This ask saves nothing, so just repeat it".into(),
        };
        match self {
            Self::Away(at) => format!("Blueprint isn't up at {at}. `blueprint up` starts it"),
            Self::Stranger(at) => format!("What listens at {at} isn't Blueprint"),
            Self::Lost(id) => format!("The connection was lost. {}", again(id)),
            Self::Silent(at, longest, id) => format!(
                "There was no answer from {at} within {} seconds. \
                 Whoever runs `blueprint up` stops it and starts it again. {}",
                longest.as_secs_f64(),
                again(id)
            ),
            Self::Unsent(why) => format!("The ask can't be sent: {why}"),
        }
    }
}

impl fmt::Display for Failed {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.says(|id| format!("add `--id {id}`")))
    }
}

impl std::error::Error for Failed {}

/// A refusal that says nothing about an earlier try of the same ask: Blueprint couldn't look it up.
pub fn knows_only_itself(answer: &Value) -> bool {
    let codes = [
        code!("ask_too_slow"),
        code!("store_away"),
        code!("store_busy"),
        code!("too_many"),
        code!("broke"),
    ];
    codes.iter().any(|code| code.is_in(answer))
}

/// So often, and with this pause, an ask whose answer never came is sent again. A restart of Blueprint fits in.
const AGAIN: u32 = 10;
const PAUSE: Duration = Duration::from_millis(500);
/// Nobody takes longer for an answer, unless `longest` says so.
const LONGEST: Duration = Duration::from_secs(30);

impl Client {
    /// It connects to nothing yet. An address, a key or a window that no ask can go out with is `Unsent`.
    pub fn new(address: &str, key: &str, window: &str) -> Result<Self, Failed> {
        // The key goes to this computer and never to a proxy, nor to where somebody sends it on.
        let http = reqwest::Client::builder()
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .build();
        let mut bearer = header("key", format!("Bearer {key}"))?;
        bearer.set_sensitive(true);
        Ok(Self {
            address: whole(address)?,
            key: bearer,
            window: header("window", window.into())?,
            longest: LONGEST,
            http: http.map_err(|e| Failed::Unsent(e.to_string()))?,
        })
    }

    /// Nobody takes longer than this for an answer, on top of the `wait` that an ask has.
    pub fn longest(self, longest: Duration) -> Self {
        Self { longest, ..self }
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
                true => self.longest.saturating_sub(began.elapsed()),
                false => self.longest.saturating_add(wait),
            };
            let sent = self.http.post(format!("{}{ASK_PATH}", self.address));
            let sent = sent
                .header(AUTHORIZATION, &self.key)
                .header(WINDOW, &self.window);
            let Ok(answer) = timeout(longest, self.answer(sent.json(&ask))).await else {
                let longest = self.longest.saturating_add(wait);
                return Err(Failed::Silent(self.address.clone(), longest, id));
            };
            match answer {
                Err(Failed::Away(at)) if again == 0 => return Err(Failed::Away(at)),
                Err(Failed::Away(_) | Failed::Lost(_)) => {}
                // This try saved nothing. An earlier one, whose answer got lost, may have.
                Ok(answer) if again > 0 && id.is_some() && knows_only_itself(&answer) => {
                    return Err(Failed::Lost(id));
                }
                answered => return answered,
            }
        }
        Err(Failed::Lost(id))
    }

    /// Which parts are up.
    pub async fn health(&self) -> Result<Value, Failed> {
        let got = self.http.get(format!("{}{HEALTH_PATH}", self.address));
        let answer = timeout(self.longest, self.answer(got)).await;
        let silent = |_| Err(Failed::Silent(self.address.clone(), self.longest, None));
        match answer.unwrap_or_else(silent) {
            // Whatever hangs up on this isn't Blueprint.
            Err(Failed::Lost(_)) => Err(Failed::Stranger(self.address.clone())),
            answered => answered,
        }
    }

    async fn answer(&self, sent: reqwest::RequestBuilder) -> Result<Value, Failed> {
        let failed = |e: reqwest::Error| match () {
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

/// The address as it is used. What is wrong with another one is said without it: a password may stand in it.
fn whole(address: &str) -> Result<String, Failed> {
    let wrong = |why: &str| {
        Failed::Unsent(format!(
            "the address {why}. It is written like http://127.0.0.1:4780"
        ))
    };
    if address.trim().is_empty() {
        return Err(wrong("is empty"));
    }
    let at = match Url::parse(address) {
        Ok(at) => at,
        Err(e) if address.contains("://") => return Err(wrong(&format!("is wrong: {e}"))),
        Err(_) => return Err(wrong("doesn't begin with http://")),
    };
    match at.scheme() {
        "http" => {}
        "https" => return Err(wrong("begins with https://, and this speaks only http://")),
        _ => return Err(wrong("doesn't begin with http://")),
    }
    if !at.username().is_empty() || at.password().is_some() {
        return Err(wrong("has a name or a password in it"));
    }
    if at.query().is_some() || at.fragment().is_some() {
        return Err(wrong("has a `?` or a `#` in it"));
    }
    Ok(at.as_str().trim_end_matches('/').into())
}

/// What goes along with each ask. It isn't repeated when it is wrong: it may be the key.
fn header(what: &str, text: String) -> Result<HeaderValue, Failed> {
    HeaderValue::try_from(text).map_err(|_| {
        Failed::Unsent(format!(
            "the {what} has a line break in it, or another character that can't be sent"
        ))
    })
}

/// Whether an ask may save something: all but those that the contract gives to whoever only looks.
pub fn changes(what: Option<&Value>) -> bool {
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
