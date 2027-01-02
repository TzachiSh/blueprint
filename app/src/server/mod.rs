//! Listens on this computer, hands each ask to the core and serves the page.
//! In: `POST /ask` with a key, `POST /enter` with a code, `GET /health`, and the page's files.
//! Out: the core's answer, as it is. What comes from another page is refused, whatever it asks for.
//! Check: scripts/up.sh

use axum::{
    Json, Router,
    body::{Body, Bytes, HttpBody},
    extract::{Request, State, rejection::JsonRejection},
    http::{
        HeaderMap, HeaderName, HeaderValue, StatusCode,
        header::{
            AUTHORIZATION, CACHE_CONTROL, CONNECTION, CONTENT_SECURITY_POLICY, HOST, ORIGIN,
            X_FRAME_OPTIONS,
        },
    },
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
    serve::ListenerExt,
};
use blueprint_contract::{
    ASK_PATH, ENTER_PATH, HEALTH_PATH, VERSION, WINDOW, code,
    errors::{self, Code, Details, Reader},
};
use blueprint_core::{
    Core, Id, LARGEST_MB,
    ports::{Events, Store},
};
use serde_json::{Value, json};
use socket2::{SockRef, TcpKeepalive};
use std::{
    future::poll_fn,
    path::Path,
    pin::Pin,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tokio::{
    net::TcpListener,
    signal::unix::{SignalKind, signal},
    sync::oneshot,
    time::{self, sleep, timeout_at},
};
use tower_http::services::ServeDir;
use tracing::Instrument;

/// So long the code for the page works.
pub const CODE: Duration = Duration::from_secs(60);

/// So long what is still running may take to end when Blueprint stops.
const END: Duration = Duration::from_secs(5);

/// When a client was silent for so long, its computer is asked whether it is still there, three times with this pause.
const SILENT: Duration = Duration::from_secs(15);
const ASKED: Duration = Duration::from_secs(5);

/// So many bytes an ask can have: the limit of the core, so that nobody is told two.
const MOST: usize = LARGEST_MB * 1_000_000;

/// So long somebody may take to send all of it, from when its headers are here. Less than the 30 seconds that the page and the
/// CLI wait for what they save (`longest` in sdk/ts and `LONGEST` in sdk/rust): with as many they give up first, and never hear
/// that nothing was saved.
const SENDS: Duration = Duration::from_secs(20);

/// So many bytes over the limit are still read, so that whoever sends them gets the answer. None of them is kept.
const THROWN: usize = 100 * MOST;

/// What the page gets for the code, once.
pub struct Enter {
    pub code: String,
    pub key: String,
}

type Door = Arc<Mutex<Option<(Enter, Instant)>>>;

/// Until Ctrl-C, or until somebody ends the program. `parts` says whether the store and the events are up.
pub async fn run<S, E, F>(
    listener: TcpListener,
    page: &Path,
    bell: String,
    enter: Enter,
    core: Arc<Core<S, E>>,
    parts: impl Fn() -> F + Clone + Send + Sync + 'static,
) -> anyhow::Result<()>
where
    S: Store + 'static,
    E: Events + 'static,
    F: Future<Output = (bool, bool)> + Send,
{
    let address: Arc<str> = listener.local_addr()?.to_string().into();
    let health = async move || {
        let (store, events) = parts().await;
        Json(
            json!({ "ok": store && events, "contract": VERSION, "store": store, "events": events, "bell": bell }),
        )
    };
    let door: Door = Arc::new(Mutex::new(Some((enter, Instant::now() + CODE))));
    let routes = Router::new()
        .route(ASK_PATH, post(ask).with_state(core.clone()))
        .route(ENTER_PATH, post(open).with_state(door))
        .route(HEALTH_PATH, get(health))
        .fallback_service(ServeDir::new(page))
        // Around every route, also one that isn't there.
        .layer(middleware::from_fn_with_state(address.clone(), ours));
    let mut ended = signal(SignalKind::terminate())?;
    let (stops, stopped) = oneshot::channel::<()>();
    let stop = async move {
        tokio::select! {
            _ = tokio::signal::ctrl_c() => {}
            _ = ended.recv() => {}
        }
        tracing::info!("stops");
        // Whoever waits gets an answer now.
        core.stop();
        let _ = stops.send(());
    };
    tracing::info!(%address, "up");
    // A client whose computer sleeps or lost its network never hangs up, and an agent there would count as listening.
    let alive = TcpKeepalive::new()
        .with_time(SILENT)
        .with_interval(ASKED)
        .with_retries(3);
    let listener = listener.tap_io(move |client| {
        if let Err(e) = SockRef::from(&*client).set_tcp_keepalive(&alive) {
            tracing::warn!(error = %e, "nobody notices when this client is gone");
        }
    });
    let served = axum::serve(listener, routes).with_graceful_shutdown(stop);
    tokio::select! {
        served = served.into_future() => served?,
        // Somebody holds a connection open and says nothing.
        () = async { let _ = stopped.await; sleep(END).await } => {}
    }
    Ok(())
}

/// What the server refuses by itself.
fn refusal(
    status: StatusCode,
    id: &Id,
    code: Code,
    field: &str,
    details: Details,
    reader: Reader,
) -> Response {
    let id = id.text.as_str();
    tracing::info!(id, ok = false, code = code.name(), field, "out");
    let says = errors::texts(code, &details, reader);
    let answer = errors::refusal(id, code, field, says, &details, reader);
    (status, Json(answer)).into_response()
}

/// Whether nothing else is said there.
fn only(headers: &HeaderMap, name: &HeaderName, right: &str) -> bool {
    let mut all = headers.get_all(name).iter();
    all.all(|one| one.as_bytes() == right.as_bytes())
}

/// The next piece of what is sent. It ends after `SENDS` from `began`, whether more would come or not.
async fn piece(body: &mut Body, began: time::Instant) -> Result<Option<Bytes>, Ends> {
    let next = poll_fn(|cx| Pin::new(&mut *body).poll_frame(cx));
    match timeout_at(began + SENDS, next).await {
        // What isn't data stands after it, and nobody here asks for that.
        Ok(Some(Ok(frame))) => Ok(Some(frame.into_data().unwrap_or_default())),
        Ok(None) => Ok(None),
        Ok(Some(Err(_))) => Err(Ends::Gone),
        Err(_) => Err(Ends::Slow),
    }
}

/// Why there is no whole ask.
enum Ends {
    /// And whether it was read to its end.
    Large(bool),
    Slow,
    /// Whoever sent it is gone.
    Gone,
}

/// Reads what is refused to its end, and throws it away. Otherwise the connection closes while somebody still sends, and
/// they lose the answer or the next ask on it. False when somebody sends for ever, or very slowly: they do lose it.
async fn throw_away(mut body: Body, began: time::Instant) -> bool {
    let mut left = THROWN;
    while let Ok(next) = piece(&mut body, began).await {
        let Some(piece) = next else { return true };
        let Some(less) = left.checked_sub(piece.len()) else {
            return false;
        };
        left = less;
    }
    false
}

/// All that is sent, before anybody decides on it, whether its length was said or not.
async fn whole(mut body: Body, began: time::Instant) -> Result<Bytes, Ends> {
    let mut all = Vec::new();
    while let Some(piece) = piece(&mut body, began).await? {
        if all.len() + piece.len() > MOST {
            return Err(Ends::Large(throw_away(body, began).await));
        }
        all.extend_from_slice(&piece);
    }
    Ok(all.into())
}

/// Only what is meant for this address, and comes from no other page. A program says no `Origin`, and may ask.
async fn ours(State(address): State<Arc<str>>, request: Request, next: Next) -> Response {
    let page = format!("http://{address}");
    let host = request.headers().contains_key(HOST) && only(request.headers(), &HOST, &address);
    let origin = only(request.headers(), &ORIGIN, &page);
    let is_asset = request.uri().path().starts_with("/assets/");
    let began = time::Instant::now();
    let mut is_read = true;
    let mut response = if host && origin {
        let (head, body) = request.into_parts();
        match whole(body, began).await {
            Ok(all) => next.run(Request::from_parts(head, all.into())).await,
            Err(Ends::Large(to_its_end)) => {
                is_read = to_its_end;
                let (status, most) = (StatusCode::PAYLOAD_TOO_LARGE, LARGEST_MB as u64);
                not_whole(status, code!("ask_too_large"), most)
            }
            Err(Ends::Slow) => {
                is_read = false;
                // Not 408: a browser sends such an ask again by itself, and the page never hears of it.
                let (status, most) = (StatusCode::BAD_REQUEST, SENDS.as_secs());
                not_whole(status, code!("ask_too_slow"), most)
            }
            // Nobody hears this. By half it is no ask.
            Err(Ends::Gone) => not_whole(StatusCode::BAD_REQUEST, code!("not_json"), None),
        }
    } else {
        is_read = throw_away(request.into_body(), began).await;
        let (code, details) = (code!("other_address"), vec![("page", page.into())]);
        let status = StatusCode::FORBIDDEN;
        refusal(
            status,
            &Id::random(),
            code,
            "connection",
            details,
            Reader::Owner,
        )
    };
    // Vite puts the hash of a file into its name there, so what a name stands for never changes. Everything else is asked
    // for anew, also a file that isn't there.
    let is_there = response.status().is_success() || response.status() == StatusCode::NOT_MODIFIED;
    let kept = if is_asset && is_there {
        "max-age=31536000, immutable"
    } else {
        "no-cache"
    };
    let headers = response.headers_mut();
    if !is_read {
        // The server closes it now, so nobody sends the next ask on it.
        headers.insert(CONNECTION, HeaderValue::from_static("close"));
    }
    headers.insert(CACHE_CONTROL, HeaderValue::from_static(kept));
    // No other page shows this one in a frame, to have somebody press Approve without knowing.
    let none = HeaderValue::from_static("frame-ancestors 'none'");
    headers.insert(CONTENT_SECURITY_POLICY, none);
    headers.insert(X_FRAME_OPTIONS, HeaderValue::from_static("DENY"));
    response
}

/// Before anybody looked into it, so nothing of it was done. `most` is the limit that it went over.
fn not_whole(status: StatusCode, code: Code, most: impl Into<Option<u64>>) -> Response {
    let most = most.into().map(|most| ("most", most.into()));
    let details = most.into_iter().collect();
    refusal(status, &Id::random(), code, "ask", details, Reader::Program)
}

fn body(body: Result<Json<Value>, JsonRejection>) -> Result<Value, Box<Response>> {
    body.map(|Json(body)| body).map_err(|e| {
        let code = code!("not_json");
        Box::new(refusal(
            e.status(),
            &Id::random(),
            code,
            "ask",
            Vec::new(),
            Reader::Program,
        ))
    })
}

/// Until the core answers. Each ask runs to its end in a task of its own, also when the client went away:
/// otherwise something could be saved and nobody told.
async fn ask<S: Store + 'static, E: Events + 'static>(
    State(core): State<Arc<Core<S, E>>>,
    headers: HeaderMap,
    sent: Result<Json<Value>, JsonRejection>,
) -> Response {
    let ask = match body(sent) {
        Ok(ask) => ask,
        Err(refused) => return *refused,
    };
    let text = |name: HeaderName| {
        let said = headers.get(name).map(HeaderValue::as_bytes);
        String::from_utf8(said.unwrap_or_default().into()).ok()
    };
    // One that isn't there is like one that nobody has: the core refuses both.
    let key = text(AUTHORIZATION).unwrap_or_default();
    let key = key.strip_prefix("Bearer ").unwrap_or_default().to_owned();
    let id = core.id(&key, &ask);
    let reader = core.reader(&key);
    let Some(window) = text(HeaderName::from_static(WINDOW)) else {
        let most = vec![("most", core.longest_window().into())];
        let (status, code) = (StatusCode::BAD_REQUEST, code!("window_name"));
        return refusal(status, &id, code, "connection", most, reader);
    };
    // Every line that is written while this ask runs carries its id, also in the core, the store and the events.
    let span = tracing::info_span!("ask", id = id.text);
    let id = Arc::new(id);
    let its = id.clone();
    // Ends together with this function, also when the client hangs up in the middle of it.
    let (_here, gone) = oneshot::channel::<()>();
    let gone = async { _ = gone.await };
    let run = async move { core.ask_as(&its, &key, &window, ask, gone).await };
    match tokio::spawn(run.instrument(span)).await {
        Ok(answer) => Json(answer).into_response(),
        Err(_) => {
            // Without an `id` of its own it was refused before anything could be saved.
            let code = match id.is_of_ask {
                true => code!("maybe_saved"),
                false => code!("broke"),
            };
            let status = StatusCode::INTERNAL_SERVER_ERROR;
            refusal(status, &id, code, "blueprint", Vec::new(), reader)
        }
    }
}

/// The page's key, for the code. It works once, and for a minute. A wrong one uses nothing up.
async fn open(State(door): State<Door>, sent: Result<Json<Value>, JsonRejection>) -> Response {
    let sent = match body(sent) {
        Ok(sent) => sent,
        Err(refused) => return *refused,
    };
    let entered = door.lock().ok().and_then(|mut door| {
        door.take_if(|(enter, until)| {
            sent["code"] == enter.code.as_str() && Instant::now() < *until
        })
    });
    match entered {
        Some((enter, _)) => {
            tracing::info!("the page got its key");
            Json(json!({ "ok": true, "key": enter.key })).into_response()
        }
        None => {
            let (status, code) = (StatusCode::FORBIDDEN, code!("code_used"));
            refusal(
                status,
                &Id::random(),
                code,
                "code",
                Vec::new(),
                Reader::Owner,
            )
        }
    }
}
