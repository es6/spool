use std::time::SystemTime;

use axum::{
    Json, Router,
    extract::{Path, State},
    http::StatusCode,
    routing::get,
};
use serde::Serialize;

use crate::ApiError;

pub(super) fn routes() -> Router {
    router(FixtureProvider)
}

fn router<P: Provider + Clone + Send + Sync + 'static>(provider: P) -> Router {
    Router::new()
        .route("/api/playback/{title}", get(playback::<P>))
        .with_state(provider)
}

#[derive(Clone, Copy)]
enum Edition {
    Umbra,
}

enum LinkRequest {
    Current,
    Refresh,
}

#[derive(Clone)]
struct PlaybackLink {
    path: String,
    // The local fixture has no expiry.
    expires_at: Option<SystemTime>,
}

impl PlaybackLink {
    fn is_expired(&self, now: SystemTime) -> bool {
        self.expires_at.is_some_and(|expiry| expiry <= now)
    }
}

#[derive(Clone)]
struct LookupFailed;

type LookupResult = Result<Option<PlaybackLink>, LookupFailed>;

trait Provider {
    // Read only. None means a confirmed miss. A failed check leaves availability unknown.
    // Refresh requests fresh access to the same cached file without starting retrieval.
    fn cached_link(
        &self,
        edition: Edition,
        request: LinkRequest,
    ) -> impl Future<Output = LookupResult> + Send;
}

#[derive(Clone)]
struct FixtureProvider;

impl Provider for FixtureProvider {
    async fn cached_link(&self, edition: Edition, _: LinkRequest) -> LookupResult {
        match edition {
            Edition::Umbra => Ok(Some(PlaybackLink {
                path: "/fixture/backup.mp4".into(),
                expires_at: None,
            })),
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PlaybackPlan {
    primary: &'static str,
    backup: String,
    english_captions: &'static str,
}

fn unavailable(status: StatusCode, code: &'static str) -> (StatusCode, Json<ApiError>) {
    tracing::info!(status = status.as_u16(), code, "playback plan unavailable");
    (status, Json(ApiError { code }))
}

async fn playback<P: Provider>(
    State(provider): State<P>,
    Path(title): Path<String>,
) -> Result<Json<PlaybackPlan>, (StatusCode, Json<ApiError>)> {
    if title != "umbra" {
        return Err(unavailable(StatusCode::NOT_FOUND, "title_not_found"));
    }

    let backup = startup_link(&provider, Edition::Umbra, SystemTime::now).await?;
    tracing::info!(status = 200, "playback plan issued");
    Ok(Json(PlaybackPlan {
        // Vite deliberately serves HTML here to exercise browser fallback.
        primary: "/fixture/primary.mp4",
        backup,
        english_captions: "/umbra.en.vtt",
    }))
}

async fn startup_link(
    provider: &impl Provider,
    edition: Edition,
    now: impl Fn() -> SystemTime,
) -> Result<String, (StatusCode, Json<ApiError>)> {
    for request in [LinkRequest::Current, LinkRequest::Refresh] {
        let link = provider
            .cached_link(edition, request)
            .await
            .map_err(|LookupFailed| unavailable(StatusCode::SERVICE_UNAVAILABLE, "lookup_failed"))?
            .ok_or_else(|| unavailable(StatusCode::CONFLICT, "not_cached"))?;

        // A link can expire while the lookup is in flight.
        if !link.is_expired(now()) {
            return Ok(link.path);
        }
    }
    Err(unavailable(StatusCode::SERVICE_UNAVAILABLE, "link_expired"))
}

#[cfg(test)]
mod tests {
    use std::{
        sync::{Arc, Mutex},
        time::{Duration, UNIX_EPOCH},
    };

    use super::*;
    use axum::{
        body::{Body, to_bytes},
        http::Request,
    };
    use serde_json::{Value, json};
    use tower::ServiceExt;

    #[derive(Clone)]
    struct StubProvider {
        current: LookupResult,
        refreshed: Arc<Mutex<Option<LookupResult>>>,
    }

    impl Provider for StubProvider {
        async fn cached_link(&self, _: Edition, request: LinkRequest) -> LookupResult {
            match request {
                LinkRequest::Current => self.current.clone(),
                LinkRequest::Refresh => self
                    .refreshed
                    .lock()
                    .unwrap()
                    .take()
                    .expect("unexpected or repeated refresh"),
            }
        }
    }

    async fn request_umbra(
        current: LookupResult,
        refreshed: Option<LookupResult>,
    ) -> (StatusCode, Value) {
        let provider = StubProvider {
            current,
            refreshed: Arc::new(Mutex::new(refreshed)),
        };
        let request = Request::get("/api/playback/umbra")
            .body(Body::empty())
            .unwrap();
        let response = router(provider).oneshot(request).await.unwrap();
        let status = response.status();
        let bytes = to_bytes(response.into_body(), 4096).await.unwrap();
        (status, serde_json::from_slice(&bytes).unwrap())
    }

    fn expired_link() -> LookupResult {
        Ok(Some(PlaybackLink {
            path: "/fixture/expired.mp4".into(),
            expires_at: Some(UNIX_EPOCH),
        }))
    }

    async fn request_after_expiry(refreshed: LookupResult) -> (StatusCode, Value) {
        request_umbra(expired_link(), Some(refreshed)).await
    }

    fn fresh_link() -> LookupResult {
        Ok(Some(PlaybackLink {
            path: "/fixture/replacement.mp4".into(),
            expires_at: Some(SystemTime::now() + Duration::from_secs(3600)),
        }))
    }

    #[test]
    fn a_link_expires_at_the_deadline() {
        let deadline = UNIX_EPOCH + Duration::from_secs(60);
        let link = PlaybackLink {
            path: "/fixture/short-lived.mp4".into(),
            expires_at: Some(deadline),
        };
        assert!(!link.is_expired(deadline - Duration::from_millis(1)));
        assert!(link.is_expired(deadline));
    }

    #[tokio::test]
    async fn a_link_that_expires_during_either_lookup_is_never_issued() {
        struct DelayedProvider(Mutex<SystemTime>);

        impl Provider for DelayedProvider {
            async fn cached_link(&self, _: Edition, _: LinkRequest) -> LookupResult {
                let mut clock = self.0.lock().unwrap();
                let deadline = *clock + Duration::from_secs(1);
                *clock += Duration::from_secs(2);
                Ok(Some(PlaybackLink {
                    path: "/fixture/expired-in-transit.mp4".into(),
                    expires_at: Some(deadline),
                }))
            }
        }

        let provider = DelayedProvider(Mutex::new(UNIX_EPOCH));
        let result = startup_link(&provider, Edition::Umbra, || *provider.0.lock().unwrap()).await;
        assert!(matches!(
            result,
            Err((
                StatusCode::SERVICE_UNAVAILABLE,
                Json(ApiError {
                    code: "link_expired"
                })
            ))
        ));
    }

    #[tokio::test]
    async fn the_plan_uses_the_providers_current_link() {
        let (status, body) = request_umbra(fresh_link(), None).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["backup"], "/fixture/replacement.mp4");
    }

    #[tokio::test]
    async fn a_cache_miss_returns_no_sources_for_a_known_title() {
        let (status, body) = request_umbra(Ok(None), None).await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(body, json!({"code": "not_cached"}));
    }

    #[tokio::test]
    async fn a_failed_lookup_does_not_claim_a_cache_miss() {
        let (status, body) = request_umbra(Err(LookupFailed), None).await;
        assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(body, json!({"code": "lookup_failed"}));
    }

    #[tokio::test]
    async fn startup_replaces_an_expired_link() {
        let (status, body) = request_after_expiry(fresh_link()).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["backup"], "/fixture/replacement.mp4");
        assert_eq!(body["englishCaptions"], "/umbra.en.vtt");
    }

    #[tokio::test]
    async fn an_expired_replacement_stops_startup_without_issuing_a_plan() {
        let (status, body) = request_after_expiry(expired_link()).await;
        assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(body, json!({"code": "link_expired"}));
    }

    #[tokio::test]
    async fn a_refresh_outage_never_falls_back_to_the_expired_link() {
        let (status, body) = request_after_expiry(Err(LookupFailed)).await;
        assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(body, json!({"code": "lookup_failed"}));
    }

    #[tokio::test]
    async fn a_file_can_leave_the_cache_before_refresh() {
        let (status, body) = request_after_expiry(Ok(None)).await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(body, json!({"code": "not_cached"}));
    }
}
