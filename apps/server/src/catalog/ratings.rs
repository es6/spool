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
type RatingsState = Option<Arc<Provider>>;

#[derive(Debug)]
enum RatingsError {
    Request,
    Status,
    Body,
    InvalidPayload,
    WrongTitle,
}

const SUCCESS_TTL: Duration = Duration::from_secs(6 * 3600);
const FAILURE_TTL: Duration = Duration::from_secs(15 * 60);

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

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Ratings {
    #[serde(rename = "kind")]
    title_type: TitleType,
    tmdb_id: u32,
    imdb_id: Option<String>,
    imdb: Option<Rating>,
    rotten_tomatoes: Option<Rating>,
    letterboxd: Option<Rating>,
}

#[derive(Clone, Serialize)]
struct Rating {
    value: f64,
    votes: u64,
}

pub(super) fn router(base_url: &str, key: Option<&str>) -> Router {
    let provider = key
        .map(str::trim)
        .filter(|key| !key.is_empty())
        .and_then(|key| Provider::new(base_url, key))
        .map(Arc::new);
    Router::new()
        .route("/api/catalog/{kind}/{id}/ratings", get(ratings))
        .with_state(provider)
}

async fn ratings(
    State(provider): State<RatingsState>,
    path: Result<Path<TitleId>, PathRejection>,
) -> Response {
    let Ok(Path(title)) = path else {
        return StatusCode::NOT_FOUND.into_response();
    };
    let Some(index) = FEATURED_TITLES.iter().position(|&item| item == title) else {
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
    fn new(base_url: &str, key: &str) -> Option<Self> {
        let client = Client::builder()
            .redirect(Policy::none())
            .retry(reqwest::retry::never())
            .timeout(Duration::from_secs(5))
            .build()
            .ok()?;
        Some(Self {
            base_url: Url::parse(base_url).ok()?,
            key: key.into(),
            client,
            cache: Default::default(),
        })
    }

    async fn lookup(self: Arc<Self>, index: usize) -> Option<Ratings> {
        let mut cache = self.cache[index].clone().lock_owned().await;
        if let Some(entry) = cache.as_ref()
            && entry.expires > Instant::now()
        {
            return entry.result.clone();
        }

        // Keep this title's refresh alive if the first viewer disconnects.
        tokio::spawn(async move {
            let (result, ttl) = match self.fetch(FEATURED_TITLES[index]).await {
                Ok(ratings) => (Some(ratings), SUCCESS_TTL),
                Err(error) => {
                    tracing::warn!(?error, "ratings unavailable");
                    (None, FAILURE_TTL)
                }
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

    async fn fetch(&self, (title_type, id): TitleId) -> Result<Ratings, RatingsError> {
        const MAX_BYTES: usize = 512 * 1024;
        let resource = match title_type {
            TitleType::Movie => "movie",
            TitleType::Series => "show",
        };
        let mut url = self
            .base_url
            .join(&format!("/tmdb/{resource}/{id}/"))
            .map_err(|_| RatingsError::Request)?;
        url.query_pairs_mut().append_pair("apikey", &self.key);
        let response = self
            .client
            .get(url)
            .send()
            .await
            .map_err(|_| RatingsError::Request)?;
        if response.status() != StatusCode::OK {
            return Err(RatingsError::Status);
        }
        let bytes = super::read_bounded(response, MAX_BYTES)
            .await
            .ok_or(RatingsError::Body)?;
        let data: Value =
            serde_json::from_slice(&bytes).map_err(|_| RatingsError::InvalidPayload)?;
        if data["type"] != resource || data["ids"]["tmdb"] != id {
            return Err(RatingsError::WrongTitle);
        }
        let items = data["ratings"]
            .as_array()
            .ok_or(RatingsError::InvalidPayload)?;
        Ok(Ratings {
            title_type,
            tmdb_id: id,
            imdb_id: parse_imdb_id(&data),
            imdb: parse_rating(items, "imdb", 1.0..=10.0),
            rotten_tomatoes: parse_rating(items, "tomatoes", 0.0..=100.0),
            letterboxd: parse_rating(items, "letterboxd", 0.5..=5.0),
        })
    }
}

fn parse_imdb_id(data: &Value) -> Option<String> {
    let id = data["ids"]["imdb"]
        .as_str()
        .or_else(|| data["imdb_id"].as_str())?;
    let digits = id.strip_prefix("tt")?;
    if (7..=8).contains(&digits.len()) && digits.bytes().all(|b| b.is_ascii_digit()) {
        return Some(id.to_owned());
    }
    None
}

fn parse_rating(items: &[Value], source: &str, scale: RangeInclusive<f64>) -> Option<Rating> {
    let item = items.iter().find(|item| item["source"] == source)?;
    let value = item["value"].as_f64()?;
    let score = item["score"].as_f64()?;
    let votes = item["votes"].as_u64()?;
    if votes == 0 {
        return None;
    }
    // MDBList's score stays on a 100-point scale even when endpoints disagree on value.
    let expected_score = value * (100.0 / scale.end());
    if !scale.contains(&value)
        || !(0.0..=100.0).contains(&score)
        || (expected_score - score).abs() > 1.0
    {
        tracing::warn!(source, "inconsistent rating scale");
        return None;
    }
    Some(Rating { value, votes })
}
