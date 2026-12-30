use crate::catalog::{CatalogError, router, tests::with_provider};
use axum::{
    Json, Router,
    body::{Body, to_bytes},
    http::{HeaderMap, Request, StatusCode, Uri},
    routing::get,
};
use serde_json::{Value, json};
use std::{sync::Arc, time::Duration};
use tokio::sync::Semaphore;
use tower::ServiceExt;

async fn request(app: &Router, input: Value) -> (StatusCode, Value) {
    let post = Request::post("/api/catalog/search")
        .header("Content-Type", "application/json")
        .body(Body::from(input.to_string()))
        .unwrap();
    let response = app.clone().oneshot(post).await.unwrap();
    assert_eq!(response.headers()["cache-control"], "no-store");
    let status = response.status();
    let bytes = to_bytes(response.into_body(), 65536).await.unwrap();
    let body = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    (status, body)
}

async fn mixed_results(uri: Uri, headers: HeaderMap) -> Json<Value> {
    assert_eq!(headers["authorization"], "Bearer private-test-token");
    let url = reqwest::Url::parse(&format!("http://localhost{uri}")).unwrap();
    let pairs: Vec<_> = url.query_pairs().collect();
    assert!(pairs.contains(&("query".into(), "A+B & 海?include_adult=true".into())));
    assert!(pairs.contains(&("include_adult".into(), "false".into())));
    assert!(pairs.contains(&("page".into(), "1".into())));
    assert!(pairs.contains(&("language".into(), "en-US".into())));
    Json(json!({"results":[
        {"media_type":"tv","id":7,"name":" South ","first_air_date":"2020-04-03","poster_path":"//bad.url"},
        {"media_type":"movie","id":7,"title":"North","release_date":"1985-03-05","poster_path":"/n.jpg","overview":"Snow."},
        {"media_type":"tv","id":7,"name":"Duplicate"}
    ]} ))
}

#[tokio::test]
async fn one_encoded_query_returns_distinct_titles_in_provider_order() {
    let provider = Router::new().route("/search/multi", get(mixed_results));
    let app = with_provider(provider).await;
    let (status, body) = request(&app, json!({"query":" A+B & 海?include_adult=true "})).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        body,
        json!({"titles":[
            {"titleType":"series","tmdbId":7,"title":"South","year":2020,"posterPath":null,"overview":null},
            {"titleType":"movie","tmdbId":7,"title":"North","year":1985,"posterPath":"/n.jpg","overview":"Snow."}
        ]})
    );
}

#[tokio::test]
async fn invalid_queries_are_rejected_before_looking_for_a_token() {
    let app = router(Err(CatalogError::Unconfigured));
    for body in [
        json!({}),
        json!({"query":"North","page":2}),
        json!({"query":"  "}),
        json!({"query":"one\ntwo"}),
        json!({"query":"海".repeat(101)}),
        json!({"query":" ".repeat(5000) + "a"}),
    ] {
        let (status, error) = request(&app, body).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(error["code"], "invalid_search_query");
    }
    let (status, body) = request(&app, json!({"query":"海".repeat(100)})).await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(body["code"], "catalog_unconfigured");
}

#[tokio::test]
async fn search_preserves_catalog_setup_failures() {
    let app = router(Err(CatalogError::ClientInitialization));
    let (status, body) = request(&app, json!({"query":"North"})).await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(body["code"], "catalog_client_initialization_failed");
}

#[tokio::test]
async fn no_results_and_an_invalid_provider_reply_are_different() {
    let empty = Router::new().fallback(|| async { Json(json!({"results":[]})) });
    let invalid = Router::new().fallback(|| async { Json(json!({"error":"upstream details"})) });
    let query = json!({"query":"North"});
    let app = with_provider(empty).await;
    assert_eq!(
        request(&app, query.clone()).await,
        (StatusCode::OK, json!({"titles":[]}))
    );
    let (status, body) = request(&with_provider(invalid).await, query).await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(body["code"], "catalog_unavailable");
    assert!(!body.to_string().contains("upstream details"));
}

#[tokio::test]
async fn cancelling_a_search_releases_a_slot_for_the_next_viewer() {
    let entered = Arc::new(Semaphore::new(0));
    let signal = entered.clone();
    let provider = Router::new().fallback(move || async move {
        signal.add_permits(1);
        std::future::pending::<StatusCode>().await
    });
    let app = with_provider(provider).await;
    let start = || {
        let app = app.clone();
        tokio::spawn(async move { request(&app, json!({"query":"South"})).await })
    };
    let mut visitors = [start(), start(), start(), start()];
    let wait_for = |n| tokio::time::timeout(Duration::from_secs(2), entered.acquire_many(n));
    wait_for(4).await.unwrap().unwrap().forget();
    let (status, _) = request(&app, json!({"query":"North"})).await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    visitors[0].abort();
    assert!((&mut visitors[0]).await.unwrap_err().is_cancelled());
    visitors[0] = start();
    wait_for(1).await.unwrap().unwrap().forget();
    for visitor in visitors {
        visitor.abort();
    }
}

#[test]
fn results_exclude_people_adult_content_and_invalid_titles() {
    for item in [
        json!({"media_type":"person","id":1,"name":"Actor"}),
        json!({"media_type":"movie","id":8,"title":"Adult","adult":true}),
        json!({"media_type":"movie","id":0,"title":"Invalid"}),
        json!({"media_type":"movie","id":5_000_000_000_u64,"title":"Oversized ID"}),
        json!({"media_type":"movie","id":9,"title":"   "}),
    ] {
        assert!(super::parse_result(&item).is_none(), "{item}");
    }
}

#[tokio::test]
async fn rejected_credentials_hide_the_provider_body() {
    let provider =
        Router::new().fallback(|| async { (StatusCode::UNAUTHORIZED, "provider details") });
    let app = with_provider(provider).await;
    let (status, body) = request(&app, json!({"query":"North"})).await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(body["code"], "catalog_token_rejected");
    assert!(!body.to_string().contains("provider details"));
}
