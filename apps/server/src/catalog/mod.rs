mod ratings;
mod search;
#[cfg(test)]
mod tests;
mod title;

use std::{env, num::NonZeroU32, sync::Arc, time::Duration};

use axum::{
    Json, Router,
    extract::{Path, State},
    http::StatusCode,
    response::IntoResponse,
    routing::get,
};
use futures_util::future::join_all;
use reqwest::{Client, redirect::Policy};
use serde::Serialize;
use tokio::{sync::Mutex, time::Instant};

use title::{Title, TitleType, normalize};

const COMPLETE_TTL: Duration = Duration::from_secs(15 * 60);
const RETRY_TTL: Duration = Duration::from_secs(30);
const MAX_CONCURRENT_SEARCHES: usize = 4;
const MAX_RESPONSE_BYTES: usize = 2 * 1024 * 1024;

const FEATURED_TITLES: [(TitleType, u32); 6] = [
    (TitleType::Movie, 693134),
    (TitleType::Movie, 157336),
    (TitleType::Movie, 1184918),
    (TitleType::Series, 95396),
    (TitleType::Series, 126308),
    (TitleType::Series, 94605),
];

type CatalogState = Result<Catalog, CatalogError>;

pub(super) fn routes() -> Router {
    let catalog = match env::var("SPOOL_TMDB_TOKEN") {
        Ok(token) => Catalog::new("https://api.themoviedb.org/3", &token),
        Err(env::VarError::NotPresent) => Err(CatalogError::Unconfigured),
        Err(env::VarError::NotUnicode(_)) => Err(CatalogError::InvalidToken),
    };
    router(catalog).merge(ratings::router(
        "https://api.mdblist.com",
        env::var("SPOOL_MDBLIST_KEY").ok().as_deref(),
    ))
}

fn router(catalog: CatalogState) -> Router {
    Router::new()
        .route("/api/catalog/featured", get(featured))
        .route("/api/catalog/search", search::route())
        .route(
            "/api/catalog/{titleType}/{tmdbId}/external-ids",
            get(external_ids),
        )
        .with_state(catalog)
}

#[derive(Clone)]
struct Catalog {
    base_url: String,
    client: Client,
    search_slots: Arc<tokio::sync::Semaphore>,
    cache: Arc<Mutex<Option<CachedSelection>>>,
}

struct CachedSelection {
    expires: Instant,
    result: Result<Featured, CatalogError>,
}

impl Catalog {
    fn new(base_url: &str, token: &str) -> CatalogState {
        use reqwest::header::{AUTHORIZATION, HeaderMap, HeaderValue};

        let token = token.trim();
        if token.is_empty() {
            return Err(CatalogError::Unconfigured);
        }
        let mut auth = HeaderValue::from_str(&format!("Bearer {token}"))
            .map_err(|_| CatalogError::InvalidToken)?;
        auth.set_sensitive(true);
        let mut headers = HeaderMap::new();
        headers.insert(AUTHORIZATION, auth);
        let client = Client::builder()
            .default_headers(headers)
            .redirect(Policy::none())
            .timeout(Duration::from_secs(5))
            .build()
            .map_err(|_| CatalogError::ClientInitialization)?;
        Ok(Self {
            base_url: base_url.into(),
            client,
            search_slots: Arc::new(tokio::sync::Semaphore::new(MAX_CONCURRENT_SEARCHES)),
            cache: Arc::default(),
        })
    }

    async fn selection(self) -> Result<Featured, CatalogError> {
        let mut cache = self.cache.clone().lock_owned().await;
        if let Some(entry) = cache.as_ref()
            && entry.expires > Instant::now()
        {
            return entry.result.clone();
        }

        // The refresh owns the lock so leaving Home cannot cancel another visitor's lookup.
        tokio::spawn(async move {
            let result = self.refresh().await;
            let ttl = match &result {
                Ok(featured) if !featured.partial => COMPLETE_TTL,
                _ => RETRY_TTL,
            };
            *cache = Some(CachedSelection {
                expires: Instant::now() + ttl,
                result: result.clone(),
            });
            result
        })
        .await
        .map_err(|_| CatalogError::Unavailable)?
    }

    async fn refresh(&self) -> Result<Featured, CatalogError> {
        let requests = FEATURED_TITLES.map(|(title_type, id)| self.lookup(title_type, id));
        let mut titles = Vec::new();
        let mut rejected = 0;
        let mut unavailable = 0;
        for result in join_all(requests).await {
            match result {
                Ok(title) => titles.push(title),
                Err(CatalogError::Rejected) => rejected += 1,
                Err(_) => unavailable += 1,
            }
        }
        let partial = titles.len() < FEATURED_TITLES.len();
        if partial {
            tracing::warn!(rejected, unavailable, "incomplete catalog refresh");
        }
        if !titles.is_empty() {
            return Ok(Featured { titles, partial });
        }
        match rejected {
            0 => Err(CatalogError::Unavailable),
            _ => Err(CatalogError::Rejected),
        }
    }

    async fn lookup(&self, title_type: TitleType, id: u32) -> Result<Title, CatalogError> {
        use CatalogError::Unavailable;
        let resource = title_type.tmdb_resource();
        let url = format!(
            "{}/{resource}/{id}?language=en-US&append_to_response=images,external_ids&include_image_language=en,null",
            self.base_url
        );
        let bytes = self.fetch(url).await?;
        normalize(title_type, id, &bytes).ok_or(Unavailable)
    }

    async fn fetch(&self, url: impl reqwest::IntoUrl) -> Result<Vec<u8>, CatalogError> {
        use CatalogError::Unavailable;
        let response = self.client.get(url).send().await.map_err(|_| Unavailable)?;
        match response.status() {
            StatusCode::OK => {}
            StatusCode::UNAUTHORIZED => return Err(CatalogError::Rejected),
            _ => return Err(Unavailable),
        }
        read_bounded(response, MAX_RESPONSE_BYTES)
            .await
            .ok_or(Unavailable)
    }
}

async fn read_bounded(mut response: reqwest::Response, limit: usize) -> Option<Vec<u8>> {
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.ok()? {
        if bytes.len() + chunk.len() > limit {
            return None;
        }
        bytes.extend_from_slice(&chunk);
    }
    Some(bytes)
}

#[derive(Clone, Serialize)]
struct Featured {
    titles: Vec<Title>,
    partial: bool,
}

#[derive(Clone, Copy, Debug)]
enum CatalogError {
    Unconfigured,
    InvalidToken,
    ClientInitialization,
    Rejected,
    Unavailable,
}

impl IntoResponse for CatalogError {
    fn into_response(self) -> axum::response::Response {
        let (code, message) = match self {
            Self::Unconfigured => ("catalog_unconfigured", "Set the TMDB read token."),
            Self::InvalidToken => ("catalog_token_invalid", "Check the TMDB read token format."),
            Self::ClientInitialization => (
                "catalog_client_initialization_failed",
                "Check the server HTTP client configuration.",
            ),
            Self::Rejected => ("catalog_token_rejected", "Check the TMDB read token."),
            Self::Unavailable => ("catalog_unavailable", "Try again shortly."),
        };
        let body = Json(serde_json::json!({ "code": code, "message": message }));
        (StatusCode::SERVICE_UNAVAILABLE, body).into_response()
    }
}

async fn featured(State(catalog): State<CatalogState>) -> Result<Json<Featured>, CatalogError> {
    tokio::time::timeout(Duration::from_secs(6), catalog?.selection())
        .await
        .map_err(|_| CatalogError::Unavailable)?
        .map(Json)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ExternalIds {
    title_type: TitleType,
    tmdb_id: u32,
    imdb_id: Option<String>,
}

async fn external_ids(
    State(catalog): State<CatalogState>,
    Path((title_type, id)): Path<(TitleType, NonZeroU32)>,
) -> Result<Json<ExternalIds>, CatalogError> {
    let catalog = catalog?;
    let _permit = catalog
        .search_slots
        .try_acquire()
        .map_err(|_| CatalogError::Unavailable)?;
    let resource = title_type.tmdb_resource();
    let bytes = catalog
        .fetch(format!("{}/{resource}/{id}/external_ids", catalog.base_url))
        .await?;
    let ids: serde_json::Value =
        serde_json::from_slice(&bytes).map_err(|_| CatalogError::Unavailable)?;
    if ids["id"] != id.get() {
        return Err(CatalogError::Unavailable);
    }
    Ok(Json(ExternalIds {
        title_type,
        tmdb_id: id.get(),
        imdb_id: title::imdb_id(&ids),
    }))
}
