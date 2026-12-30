use axum::{Router, http::StatusCode, routing::get};
use serde::Serialize;

mod catalog;
mod playback;

pub fn app() -> Router {
    Router::new()
        .merge(catalog::routes())
        .merge(playback::routes())
        .route("/health", get(|| async { StatusCode::OK }))
}

#[derive(Serialize)]
struct ApiError {
    code: &'static str,
}
