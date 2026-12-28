use super::router;
use axum::{
    Json, Router,
    body::{Body, to_bytes},
    http::{Request, StatusCode, Uri},
    response::Redirect,
    routing::get,
};
use serde_json::{Value, json};
use std::sync::{
    Arc,
    atomic::{AtomicUsize, Ordering},
};
use tokio::{
    net::TcpListener,
    sync::Notify,
    time::{Duration, timeout},
};
use tower::ServiceExt;

const MOVIE: &str = "/api/catalog/movie/693134/ratings";
const SERIES: &str = "/api/catalog/series/95396/ratings";

async fn with_provider(provider: Router) -> Router {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(listener, provider).await.unwrap() });
    router(&base, Some("test&key"))
}

async fn request(app: &Router, path: &str) -> (StatusCode, Value) {
    let req = Request::get(path).body(Body::empty()).unwrap();
    let response = app.clone().oneshot(req).await.unwrap();
    let status = response.status();
    let bytes = to_bytes(response.into_body(), 4096).await.unwrap();
    let body = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    (status, body)
}

#[tokio::test]
async fn concurrent_viewers_share_one_lookup_with_native_rating_scales() {
    let calls = Arc::new(AtomicUsize::new(0));
    let count = calls.clone();
    let movie = move |uri: Uri| async move {
        count.fetch_add(1, Ordering::Relaxed);
        assert_eq!(uri.query(), Some("apikey=test%26key"));
        Json(json!({
            "type":"movie", "ids":{"tmdb":693134},
            "ratings":[
                {"source":"letterboxd","value":4.4,"score":88,"votes":31},
                {"source":"imdb","value":8.4,"score":84,"votes":42},
                {"source":"tomatoes","value":92,"score":92,"votes":13},
                {"source":"popcorn","value":95,"score":95,"votes":40}
            ]
        }))
    };
    let api = with_provider(Router::new().route("/tmdb/movie/693134/", get(movie))).await;
    let (first, second) = tokio::join!(request(&api, MOVIE), request(&api, MOVIE));
    assert_eq!(first, second);
    assert_eq!(request(&api, MOVIE).await, first);
    assert_eq!(calls.load(Ordering::Relaxed), 1);
    assert_eq!(first.0, StatusCode::OK);
    assert_eq!(
        first.1,
        json!({
            "kind":"movie","tmdbId":693134,
            "letterboxd":{"value":4.4,"votes":31},
            "imdb":{"value":8.4,"votes":42},
            "rottenTomatoes":{"value":92.0,"votes":13}
        })
    );
}

#[tokio::test]
async fn closing_details_does_not_restart_a_shared_refresh() {
    let started = Arc::new(Notify::new());
    let release = Arc::new(Notify::new());
    let (entered, resume) = (started.clone(), release.clone());
    let calls = Arc::new(AtomicUsize::new(0));
    let count = calls.clone();
    let slow = move || async move {
        if count.fetch_add(1, Ordering::Relaxed) == 0 {
            entered.notify_one();
            resume.notified().await;
        }
        Json(json!({"type":"movie","ids":{"tmdb":693134},"ratings":[]}))
    };
    let api = with_provider(Router::new().fallback(slow)).await;
    let first = api.clone();
    let visitor = tokio::spawn(async move { request(&first, MOVIE).await });
    timeout(Duration::from_secs(2), started.notified())
        .await
        .unwrap();
    visitor.abort();
    assert!(visitor.await.unwrap_err().is_cancelled());
    release.notify_one();
    let (status, body) = request(&api, MOVIE).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["letterboxd"], Value::Null);
    assert_eq!(calls.load(Ordering::Relaxed), 1);
}

#[tokio::test]
async fn an_invalid_scale_cannot_hide_a_valid_zero_percent_critics_score() {
    for (case, value) in [("above scale", 8.8), ("inconsistent score", 4.4)] {
        let show = move || async move {
            Json(json!({
                "type":"show","ids":{"tmdb":95396},
                "ratings":[
                    {"source":"letterboxd","value":value,"score":value * 10.0,"votes":8},
                    {"source":"imdb","value":null,"votes":null},
                    {"source":"tomatoes","value":0,"score":0,"votes":10}
                ]
            }))
        };
        let api = with_provider(Router::new().route("/tmdb/show/95396/", get(show))).await;
        let (status, body) = request(&api, SERIES).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["kind"], "series");
        assert_eq!(body["letterboxd"], Value::Null, "{case}");
        assert_eq!(body["imdb"], Value::Null);
        assert_eq!(body["rottenTomatoes"]["value"].as_f64(), Some(0.0));
    }
}

#[tokio::test]
async fn wrong_identity_and_redirects_never_supply_ratings() {
    let provider = Router::new()
        .route(
            "/tmdb/movie/693134/",
            get(|| async { Json(json!({"type":"show","ids":{"tmdb":693134},"ratings":[]})) }),
        )
        .route(
            "/tmdb/show/95396/",
            get(|| async { Json(json!({"type":"show","ids":{"tmdb":42},"ratings":[]})) }),
        )
        .route(
            "/tmdb/movie/157336/",
            get(|| async { Redirect::temporary("/other") }),
        )
        .route(
            "/other",
            get(|| async { Json(json!({"type":"movie","ids":{"tmdb":157336},"ratings":[]})) }),
        );
    let api = with_provider(provider).await;
    for path in [MOVIE, SERIES, "/api/catalog/movie/157336/ratings"] {
        assert_eq!(request(&api, path).await.0, StatusCode::SERVICE_UNAVAILABLE);
    }
}

#[tokio::test]
async fn unlisted_and_invalid_titles_spend_no_quota() {
    let calls = Arc::new(AtomicUsize::new(0));
    let count = calls.clone();
    let api = with_provider(Router::new().fallback(move || async move {
        count.fetch_add(1, Ordering::Relaxed);
        StatusCode::OK
    }))
    .await;
    for path in [
        "/api/catalog/series/693134/ratings",
        "/api/catalog/person/693134/ratings",
        "/api/catalog/movie/abc/ratings",
    ] {
        assert_eq!(request(&api, path).await.0, StatusCode::NOT_FOUND, "{path}");
    }
    assert_eq!(calls.load(Ordering::Relaxed), 0);
}

#[tokio::test]
async fn failures_are_cached_and_redacted() {
    let calls = Arc::new(AtomicUsize::new(0));
    let count = calls.clone();
    let limited = move || async move {
        count.fetch_add(1, Ordering::Relaxed);
        (StatusCode::TOO_MANY_REQUESTS, "test&key")
    };
    let api = with_provider(Router::new().fallback(limited)).await;
    let failure = request(&api, MOVIE).await;
    assert_eq!(failure.0, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(failure.1["code"], "ratings_unavailable");
    assert!(!failure.1.to_string().contains("test&key"));
    assert_eq!(request(&api, MOVIE).await, failure);
    assert_eq!(calls.load(Ordering::Relaxed), 1);
}

#[tokio::test]
async fn missing_key_disables_only_ratings() {
    let failure = (
        StatusCode::SERVICE_UNAVAILABLE,
        json!({"code":"ratings_unavailable"}),
    );
    assert_eq!(
        request(&router("http://127.0.0.1", None), MOVIE).await,
        failure
    );
}

#[tokio::test]
async fn oversized_valid_json_is_rejected() {
    let provider=Router::new().fallback(||async{Json(json!({"type":"movie","ids":{"tmdb":693134},"ratings": [], "padding":"x".repeat(512*1024)}))});
    let api = with_provider(provider).await;
    assert_eq!(
        request(&api, MOVIE).await.0,
        StatusCode::SERVICE_UNAVAILABLE
    );
}

#[tokio::test]
async fn a_pending_movie_refresh_does_not_block_a_series() {
    let started = Arc::new(Notify::new());
    let entered = started.clone();
    let provider = Router::new()
        .route(
            "/tmdb/movie/693134/",
            get(move || async move {
                entered.notify_one();
                std::future::pending::<StatusCode>().await
            }),
        )
        .route(
            "/tmdb/show/95396/",
            get(|| async { Json(json!({"type":"show","ids":{"tmdb":95396},"ratings":[]})) }),
        );
    let api = with_provider(provider).await;
    let first = api.clone();
    let movie = tokio::spawn(async move { request(&first, MOVIE).await });
    timeout(Duration::from_secs(2), started.notified())
        .await
        .unwrap();
    let series = timeout(Duration::from_secs(2), request(&api, SERIES))
        .await
        .unwrap();
    assert_eq!(series.0, StatusCode::OK);
    movie.abort();
}
