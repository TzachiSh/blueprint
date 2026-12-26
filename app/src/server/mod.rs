//! Listens on this computer, hands each ask to the core and serves the page.
//! In: `POST /ask` with a key, `GET /health`, and the page's files. Out: the core's answer, as it is.
//! Check: scripts/up.sh

use axum::{
    Json, Router,
    http::StatusCode,
    routing::{get, post},
};
use blueprint_contract::{ASK_PATH, HEALTH_PATH, VERSION};
use serde_json::{Value, json};
use std::{net::SocketAddr, path::Path};
use tower_http::services::ServeDir;

/// `parts` says whether the store and the events are up.
pub async fn run<F>(
    address: &SocketAddr,
    page: &Path,
    bell: String,
    parts: impl Fn() -> F + Clone + Send + Sync + 'static,
) -> anyhow::Result<()>
where
    F: Future<Output = (bool, bool)> + Send,
{
    let health = async move || {
        let (store, events) = parts().await;
        Json(
            json!({ "ok": store && events, "contract": VERSION, "store": store, "events": events, "bell": bell }),
        )
    };
    let routes = Router::new()
        .route(HEALTH_PATH, get(health))
        .route(ASK_PATH, post(ask))
        .fallback_service(ServeDir::new(page));
    let listener = tokio::net::TcpListener::bind(address).await?;
    if page.join("index.html").exists() {
        println!("Blueprint is up: http://{address}");
    } else {
        println!(
            "Blueprint is up on {address}, without a page. Build it: pnpm --filter page build"
        );
    }
    tracing::info!(%address, "up");
    let stop = async { tokio::signal::ctrl_c().await.unwrap_or_default() };
    axum::serve(listener, routes)
        .with_graceful_shutdown(stop)
        .await?;
    Ok(())
}

/// Until the core answers.
async fn ask(Json(ask): Json<Value>) -> (StatusCode, Json<Value>) {
    // Every line that is written while this ask runs carries its id, also in the core, the store and the events.
    let _span = tracing::info_span!("ask", id = ask["id"].as_str()).entered();
    tracing::info!("in");
    let why = json!({ "field": "do", "says": "not built yet", "instead": "docs/spec.md, the first version" });
    (
        StatusCode::NOT_IMPLEMENTED,
        Json(json!({ "id": ask["id"], "ok": false, "why": why })),
    )
}
