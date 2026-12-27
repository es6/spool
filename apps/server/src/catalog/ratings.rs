#[cfg(test)]
mod tests;

use std::{ops::RangeInclusive, sync::Arc, time::Duration};

use axum::{
    Json, Router,
    extract::{Path, State, rejection::PathRejection},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::get,
};
use reqwest::{Client, Url, redirect::Policy};
use serde::Serialize;
use serde_json::Value;
use tokio::{
    sync::Mutex,
    time::{Instant, timeout},
};

use super::{FEATURED_TITLES, TitleType};

type TitleId = (TitleType, u32);

struct Provider {
    base_url: Url,
    key: String,
    client: Client,
    cache: [Arc<Mutex<Option<Cached>>>; FEATURED_TITLES.len()],
}

struct Cached {
    expires: Instant,
    result: Option<Ratings>,
}

pub(super) fn router(base_url: &str, key: Option<&str>) -> Router {
    let provider = key
        .map(str::trim)
        .filter(|key| !key.is_empty())
        .and_then(|key| {
            Some(Arc::new(Provider {
                base_url: Url::parse(base_url).ok()?,
                key: key.into(),
                client: Client::builder()
                    .redirect(Policy::none())
                    .retry(reqwest::retry::never())
                    .timeout(Duration::from_secs(5))
                    .build()
                    .ok()?,
                cache: Default::default(),
            }))
        });
    Router::new()
        .route("/api/catalog/{kind}/{id}/ratings", get(ratings))
        .with_state(provider)
}

async fn ratings(
    State(provider): State<Option<Arc<Provider>>>,
    path: Result<Path<TitleId>, PathRejection>,
) -> Response {
    let index = path
        .ok()
        .and_then(|Path(title)| FEATURED_TITLES.iter().position(|&item| item == title));
    let Some(index) = index else {
        return StatusCode::NOT_FOUND.into_response();
    };
    if let Some(provider) = provider
        && let Ok(Some(result)) = timeout(Duration::from_secs(6), provider.lookup(index)).await
    {
        return Json(result).into_response();
    }
    (
        StatusCode::SERVICE_UNAVAILABLE,
        Json(crate::ApiError {
            code: "ratings_unavailable",
        }),
    )
        .into_response()
}

impl Provider {
    async fn lookup(self: Arc<Self>, index: usize) -> Option<Ratings> {
        let mut cache = self.cache[index].clone().lock_owned().await;
        if let Some(entry) = cache.as_ref()
            && entry.expires > Instant::now()
        {
            return entry.result.clone();
        }

        // Keep this title's refresh alive if the first viewer disconnects.
        tokio::spawn(async move {
            let result = self.fetch(FEATURED_TITLES[index]).await;
            let ttl = if result.is_some() {
                Duration::from_secs(6 * 3600)
            } else {
                Duration::from_secs(15 * 60)
            };
            *cache = Some(Cached {
                expires: Instant::now() + ttl,
                result: result.clone(),
            });
            result
        })
        .await
        .ok()?
    }

    async fn fetch(&self, (kind, id): TitleId) -> Option<Ratings> {
        const MAX_BYTES: usize = 512 * 1024;
        let resource = match kind {
            TitleType::Movie => "movie",
            TitleType::Series => "show",
        };
        let mut url = self
            .base_url
            .join(&format!("/tmdb/{resource}/{id}/"))
            .ok()?;
        url.query_pairs_mut().append_pair("apikey", &self.key);
        let mut response = self
            .client
            .get(url)
            .send()
            .await
            .map_err(|_| {
                tracing::warn!("ratings request failed");
            })
            .ok()?;
        if response.status() != StatusCode::OK {
            tracing::warn!(status = response.status().as_u16(), "ratings unavailable");
            return None;
        }
        let mut bytes = Vec::new();
        while let Some(chunk) = response.chunk().await.ok()? {
            if bytes.len() + chunk.len() > MAX_BYTES {
                return None;
            }
            bytes.extend_from_slice(&chunk);
        }
        let data: Value = serde_json::from_slice(&bytes).ok()?;
        if data["type"] != resource || data["ids"]["tmdb"] != id {
            tracing::warn!("ratings identity mismatch");
            return None;
        }
        let items = data["ratings"].as_array()?;
        Some(Ratings {
            kind,
            tmdb_id: id,
            imdb: rating(items, "imdb", 1.0..=10.0),
            rotten_tomatoes: rating(items, "tomatoes", 0.0..=100.0),
            letterboxd: rating(items, "letterboxd", 0.5..=5.0),
        })
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Ratings {
    kind: TitleType,
    tmdb_id: u32,
    imdb: Option<Rating>,
    rotten_tomatoes: Option<Rating>,
    letterboxd: Option<Rating>,
}

#[derive(Clone, Serialize)]
struct Rating {
    value: f64,
    votes: u64,
}

fn rating(items: &[Value], source: &str, scale: RangeInclusive<f64>) -> Option<Rating> {
    let item = items.iter().find(|item| item["source"] == source)?;
    let value = item["value"].as_f64()?;
    let score = item["score"].as_f64()?;
    let votes = item["votes"].as_u64()?;
    // MDBList's score stays on a 100-point scale even when endpoints disagree on value.
    let expected_score = value * 100.0 / scale.end();
    if votes == 0 {
        return None;
    }
    if !scale.contains(&value)
        || !(0.0..=100.0).contains(&score)
        || (expected_score - score).abs() > 1.0
    {
        tracing::warn!(source, "inconsistent rating scale");
        return None;
    }
    Some(Rating { value, votes })
}
