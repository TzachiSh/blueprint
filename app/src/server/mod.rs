//! Listens on this computer, hands each ask to the core and serves the page.
//! In: `POST /ask` with a key, `POST /enter` with a code, `GET /health`, and the page's files.
//! Out: the core's answer, as it is. What comes from another page is refused, whatever it asks for.
//! Check: scripts/up.sh

use axum::{
    Json, Router,
    body::{Body, HttpBody},
    extract::{DefaultBodyLimit, Request, State, rejection::JsonRejection},
    http::{
        HeaderMap, HeaderName, HeaderValue, StatusCode,
        header::{
            AUTHORIZATION, CACHE_CONTROL, CONTENT_LENGTH, CONTENT_SECURITY_POLICY, HOST, ORIGIN,
            X_FRAME_OPTIONS,
        },
    },
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use blueprint_contract::{ASK_PATH, ENTER_PATH, HEALTH_PATH, VERSION, WINDOW, asks::Id};
use blueprint_core::{
    Core,
    ports::{Events, Store},
};
use serde_json::{Value, json};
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
    time::{sleep, timeout},
};
use tower_http::services::ServeDir;
use tracing::Instrument;

/// So long the code for the page works.
pub const CODE: Duration = Duration::from_secs(60);

/// So long what is still running may take to end when Blueprint stops.
const END: Duration = Duration::from_secs(5);

/// So many bytes an ask can have.
const MOST: usize = 2 * 1024 * 1024;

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
        .layer(DefaultBodyLimit::max(MOST))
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
    let served = axum::serve(listener, routes).with_graceful_shutdown(stop);
    tokio::select! {
        served = served.into_future() => served?,
        // Somebody holds a connection open and says nothing.
        () = async { let _ = stopped.await; sleep(END).await } => {}
    }
    Ok(())
}

fn refusal(status: StatusCode, field: &str, says: &str, instead: &str) -> Response {
    let why = json!({ "field": field, "says": says, "instead": instead });
    (status, Json(json!({ "id": null, "ok": false, "why": why }))).into_response()
}

/// Whether nothing else is said there.
fn only(headers: &HeaderMap, name: &HeaderName, right: &str) -> bool {
    let mut all = headers.get_all(name).iter();
    all.all(|one| one.as_bytes() == right.as_bytes())
}

/// Reads what is refused to its end, and throws it away. Otherwise the connection closes while somebody still sends, and
/// the next ask on it gets lost.
async fn throw_away(mut body: Body) {
    let all =
        async { while let Some(Ok(_)) = poll_fn(|cx| Pin::new(&mut body).poll_frame(cx)).await {} };
    let _ = timeout(END, all).await;
}

/// Only what is meant for this address, and comes from no other page. A program says no `Origin`, and may ask.
async fn ours(State(address): State<Arc<str>>, request: Request, next: Next) -> Response {
    let page = format!("http://{address}");
    let host = request.headers().contains_key(HOST) && only(request.headers(), &HOST, &address);
    let origin = only(request.headers(), &ORIGIN, &page);
    let is_asset = request.uri().path().starts_with("/assets/");
    let long = request.headers().get(CONTENT_LENGTH);
    let long = long.and_then(|long| long.to_str().ok()?.parse::<usize>().ok());
    let mut response = if host && origin && long.is_none_or(|long| long <= MOST) {
        next.run(request).await
    } else if host && origin {
        throw_away(request.into_body()).await;
        too_large()
    } else {
        tracing::warn!(host, origin, "refused: it comes from elsewhere");
        throw_away(request.into_body()).await;
        let instead = format!("open {page}");
        refusal(
            StatusCode::FORBIDDEN,
            "connection",
            "it comes from another page, or by another address",
            &instead,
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
    headers.insert(CACHE_CONTROL, HeaderValue::from_static(kept));
    // No other page shows this one in a frame, to have somebody press Approve without knowing.
    let none = HeaderValue::from_static("frame-ancestors 'none'");
    headers.insert(CONTENT_SECURITY_POLICY, none);
    headers.insert(X_FRAME_OPTIONS, HeaderValue::from_static("DENY"));
    response
}

fn too_large() -> Response {
    let (says, instead) = ("it is too large", "contract/messages.md has the form");
    refusal(StatusCode::PAYLOAD_TOO_LARGE, "ask", says, instead)
}

fn body(body: Result<Json<Value>, JsonRejection>) -> Result<Value, Box<Response>> {
    body.map(|Json(body)| body).map_err(|e| {
        let status = e.status();
        if status == StatusCode::PAYLOAD_TOO_LARGE {
            return Box::new(too_large());
        }
        let says = match status {
            StatusCode::UNSUPPORTED_MEDIA_TYPE => "its content-type isn't application/json",
            _ => "it isn't JSON",
        };
        let instead = "contract/messages.md has the form";
        Box::new(refusal(status, "ask", says, instead))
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
    let Some(window) = text(HeaderName::from_static(WINDOW)) else {
        return refusal(
            StatusCode::BAD_REQUEST,
            "connection",
            "the name of the window isn't text",
            "another name",
        );
    };
    // One that isn't there is like one that nobody has: the core refuses both.
    let key = text(AUTHORIZATION).unwrap_or_default();
    let key = key.strip_prefix("Bearer ").unwrap_or_default().to_owned();
    // Every line that is written while this ask runs carries its id, also in the core, the store and the events.
    let id = ask["id"].as_str().filter(|id| id.parse::<Id>().is_ok());
    let span = tracing::info_span!("ask", id);
    let run = async move { core.ask(&key, &window, ask).await };
    match tokio::spawn(run.instrument(span)).await {
        Ok(answer) => Json(answer).into_response(),
        Err(_) => refusal(
            StatusCode::INTERNAL_SERVER_ERROR,
            "blueprint",
            "it broke here, and may have been saved",
            "the same ask again, with the same id",
        ),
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
    tracing::info!(ok = entered.is_some(), "enter");
    match entered {
        Some((enter, _)) => Json(json!({ "ok": true, "key": enter.key })).into_response(),
        None => refusal(
            StatusCode::FORBIDDEN,
            "code",
            "it is wrong, used, or older than a minute",
            "start Blueprint again: it opens the page with a new one",
        ),
    }
}
