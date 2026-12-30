use super::*;
use axum::{
    body::{Body, to_bytes},
    extract::Path,
    http::{HeaderMap, Request, Uri},
};
use serde_json::{Value, json};
use std::sync::atomic::{AtomicUsize, Ordering};
use tokio::{net::TcpListener, sync::Notify};
use tower::ServiceExt;

pub(super) async fn with_provider(provider: Router) -> Router {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(listener, provider).await.unwrap() });
    router(Catalog::new(&url, "private-test-token"))
}

async fn request(app: Router) -> (StatusCode, Value) {
    get_json(app, "/api/catalog/featured").await
}

async fn get_json(app: Router, path: &str) -> (StatusCode, Value) {
    let request = Request::get(path).body(Body::empty()).unwrap();
    let response = app.oneshot(request).await.unwrap();
    let status = response.status();
    let body = to_bytes(response.into_body(), 65536).await.unwrap();
    (status, serde_json::from_slice(&body).unwrap())
}

#[tokio::test]
async fn simultaneous_visitors_share_one_refresh_in_editorial_order() {
    let calls = Arc::new(AtomicUsize::new(0));
    let count = calls.clone();
    let details = move |uri: Uri, headers: HeaderMap, Path((kind, id)): Path<(String, u32)>| async move {
        assert!(
            uri.query()
                .unwrap()
                .contains("append_to_response=images,external_ids")
        );
        count.fetch_add(1, Ordering::Relaxed);
        assert_eq!(headers["authorization"], "Bearer private-test-token");
        let field = if kind == "movie" { "title" } else { "name" };
        let imdb_id = if kind == "movie" {
            "tt15239678"
        } else {
            "tt11280740"
        };
        Json(json!({
            "id": id, field: "Sample", "extra": "private-test-token",
            "external_ids": {"imdb_id": imdb_id}
        }))
    };
    let app = with_provider(Router::new().route("/{kind}/{id}", get(details))).await;
    let (first, second) = tokio::join!(request(app.clone()), request(app));
    assert_eq!(first, second);
    assert_eq!(first.0, StatusCode::OK);
    assert_eq!(calls.load(Ordering::Relaxed), 6);
    let body = first.1;
    assert_eq!(body["partial"], false);
    assert!(!body.to_string().contains("private-test-token"));
    let titles = body["titles"].as_array().unwrap();
    let ids: Vec<_> = titles
        .iter()
        .map(|title| title["tmdbId"].as_u64().unwrap())
        .collect();
    assert_eq!(ids, [693134, 157336, 1184918, 95396, 126308, 94605]);
    assert_eq!(titles[3]["titleType"], "series");
    assert_eq!(titles[0]["imdbId"], "tt15239678");
    assert_eq!(titles[3]["imdbId"], "tt11280740");
}

#[tokio::test]
async fn external_ids_use_the_requested_resource_and_reject_another_title() {
    let provider = Router::new()
        .route(
            "/tv/7/external_ids",
            get(|| async { Json(json!({"id": 7, "imdb_id": "tt0123456", "tvdb_id": 42})) }),
        )
        .route(
            "/movie/7/external_ids",
            get(|| async { Json(json!({"id": 8, "imdb_id": "tt15239678"})) }),
        );
    let app = with_provider(provider).await;
    let (status, ids) = get_json(app.clone(), "/api/catalog/series/7/external-ids").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        ids,
        json!({"titleType":"series", "tmdbId":7, "imdbId":"tt0123456"})
    );
    let (status, _) = get_json(app, "/api/catalog/movie/7/external-ids").await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
}

#[tokio::test]
async fn leaving_home_does_not_restart_an_in_flight_refresh() {
    let started = Arc::new(Notify::new());
    let release = Arc::new(Notify::new());
    let (entered, resume) = (started.clone(), release.clone());
    let calls = Arc::new(AtomicUsize::new(0));
    let count = calls.clone();
    let delayed_title = move || async move {
        if count.fetch_add(1, Ordering::Relaxed) == 0 {
            entered.notify_one();
            resume.notified().await;
        }
        Json(json!({"id": 95396, "name": "Sample"}))
    };
    let app = with_provider(Router::new().route("/tv/95396", get(delayed_title))).await;
    let visitor = tokio::spawn(request(app.clone()));
    tokio::time::timeout(Duration::from_secs(2), started.notified())
        .await
        .unwrap();
    visitor.abort();
    assert!(visitor.await.unwrap_err().is_cancelled());
    release.notify_one();
    assert_eq!(request(app).await.0, StatusCode::OK);
    assert_eq!(calls.load(Ordering::Relaxed), 1);
}

#[tokio::test]
async fn one_valid_title_survives_wrong_ids_and_provider_failures() {
    let same_series = || async { Json(json!({"id": 95396, "name": "Sample"})) };
    let provider = Router::new()
        .route("/tv/{id}", get(same_series))
        .fallback(|| async { (StatusCode::TOO_MANY_REQUESTS, "provider details") });
    let (status, body) = request(with_provider(provider).await).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["partial"], true);
    assert_eq!(body["titles"].as_array().unwrap().len(), 1);
    assert_eq!(body["titles"][0]["tmdbId"], 95396);
}

#[tokio::test]
async fn a_bad_token_and_an_outage_need_different_remedies() {
    for (failure, expected) in [
        (StatusCode::UNAUTHORIZED, "catalog_token_rejected"),
        (StatusCode::BAD_GATEWAY, "catalog_unavailable"),
    ] {
        let provider =
            Router::new().fallback(move || async move { (failure, "private-test-token") });
        let (status, body) = request(with_provider(provider).await).await;
        assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(body["code"], expected);
        assert!(!body.to_string().contains("private-test-token"));
    }
}

#[tokio::test]
async fn missing_token_explains_how_to_enable_the_catalog() {
    let (status, body) = request(router(Catalog::new("http://localhost", " "))).await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(body["code"], "catalog_unconfigured");
}

#[tokio::test]
async fn invalid_headers_and_client_setup_failures_report_distinct_errors() {
    let invalid = Catalog::new("http://localhost", "private-test-token\ninvalid");
    let (status, body) = request(router(invalid)).await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(body["code"], "catalog_token_invalid");
    assert!(!body.to_string().contains("private-test-token"));

    let (status, body) = request(router(Err(CatalogError::ClientInitialization))).await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(body["code"], "catalog_client_initialization_failed");
}

#[tokio::test]
async fn accepts_the_response_limit_and_rejects_one_extra_byte() {
    let provider = Router::new()
        .route(
            "/tv/95396",
            get(|| async {
                let mut bytes = br#"{"id":95396,"name":"Sample"}"#.to_vec();
                bytes.resize(MAX_RESPONSE_BYTES, b' ');
                bytes
            }),
        )
        .route(
            "/movie/693134",
            get(|| async {
                let mut bytes = br#"{"id":693134,"title":"Oversized"}"#.to_vec();
                bytes.resize(MAX_RESPONSE_BYTES + 1, b' ');
                bytes
            }),
        );
    let (status, body) = request(with_provider(provider).await).await;
    assert_eq!(status, StatusCode::OK);
    let titles = body["titles"].as_array().unwrap();
    assert_eq!(titles.len(), 1);
    assert_eq!(titles[0]["tmdbId"], 95396);
}
