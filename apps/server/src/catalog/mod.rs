mod ratings;
mod search;
#[cfg(test)]
mod tests;
mod title;

use std::{env, sync::Arc, time::Duration};

use axum::{Json, Router, extract::State, http::StatusCode, response::IntoResponse, routing::get};
use futures_util::future::join_all;
use reqwest::{Client, redirect::Policy};
use serde::Serialize;
use tokio::{sync::Mutex, time::Instant};

use title::{Kind, Title, normalize};

const FEATURED: [(Kind, u32); 6] = [
    (Kind::Movie, 693134),
    (Kind::Movie, 157336),
    (Kind::Movie, 1184918),
    (Kind::Series, 95396),
    (Kind::Series, 126308),
    (Kind::Series, 94605),
];

pub(super) fn routes() -> Router {
    let catalog = env::var("SPOOL_TMDB_TOKEN")
        .ok()
        .and_then(|token| Catalog::new("https://api.themoviedb.org/3", &token));
    router(catalog).merge(ratings::router(
        "https://api.mdblist.com",
        env::var("SPOOL_MDBLIST_KEY").ok().as_deref(),
    ))
}

fn router(catalog: Option<Catalog>) -> Router {
    Router::new()
        .route("/api/catalog/featured", get(featured))
        .route("/api/catalog/search", search::route())
        .with_state(catalog)
}

#[derive(Clone)]
struct Catalog {
    base_url: String,
    client: Client,
    searches: Arc<tokio::sync::Semaphore>,
    cache: Arc<Mutex<Option<CachedSelection>>>,
}

struct CachedSelection {
    expires: Instant,
    result: Result<Featured, CatalogError>,
}

impl Catalog {
    fn new(base_url: &str, token: &str) -> Option<Self> {
        use reqwest::header::{AUTHORIZATION, HeaderMap, HeaderValue};

        let token = token.trim();
        if token.is_empty() {
            return None;
        }
        let mut auth = HeaderValue::from_str(&format!("Bearer {token}")).ok()?;
        auth.set_sensitive(true);
        let mut headers = HeaderMap::new();
        headers.insert(AUTHORIZATION, auth);
        let client = Client::builder()
            .default_headers(headers)
            .redirect(Policy::none())
            .timeout(Duration::from_secs(5))
            .build()
            .ok()?;
        Some(Self {
            base_url: base_url.into(),
            client,
            searches: Arc::new(tokio::sync::Semaphore::new(4)),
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
                Ok(featured) if !featured.partial => Duration::from_secs(900),
                _ => Duration::from_secs(30),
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
        let requests = FEATURED.map(|(kind, id)| self.lookup(kind, id));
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
        let partial = titles.len() < FEATURED.len();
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

    async fn lookup(&self, kind: Kind, id: u32) -> Result<Title, CatalogError> {
        use CatalogError::Unavailable;
        let resource = match kind {
            Kind::Movie => "movie",
            Kind::Series => "tv",
        };
        let url = format!(
            "{}/{resource}/{id}?language=en-US&append_to_response=images&include_image_language=en,null",
            self.base_url
        );
        let bytes = self.fetch(url).await?;
        normalize(kind, id, &bytes).ok_or(Unavailable)
    }

    async fn fetch(&self, url: impl reqwest::IntoUrl) -> Result<Vec<u8>, CatalogError> {
        use CatalogError::Unavailable;
        const MAX_BYTES: usize = 2 * 1024 * 1024;
        let mut response = self.client.get(url).send().await.map_err(|_| Unavailable)?;
        match response.status() {
            StatusCode::OK => {}
            StatusCode::UNAUTHORIZED => return Err(CatalogError::Rejected),
            _ => return Err(Unavailable),
        }
        let mut bytes = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(|_| Unavailable)? {
            if bytes.len() + chunk.len() > MAX_BYTES {
                return Err(Unavailable);
            }
            bytes.extend_from_slice(&chunk);
        }
        Ok(bytes)
    }
}

#[derive(Clone, Serialize)]
struct Featured {
    titles: Vec<Title>,
    partial: bool,
}

#[derive(Clone, Copy, Debug)]
enum CatalogError {
    Unconfigured,
    Rejected,
    Unavailable,
}

impl IntoResponse for CatalogError {
    fn into_response(self) -> axum::response::Response {
        let (code, message) = match self {
            Self::Unconfigured => ("catalog_unconfigured", "Set the TMDB read token."),
            Self::Rejected => ("catalog_token_rejected", "Check the TMDB read token."),
            Self::Unavailable => ("catalog_unavailable", "Try again shortly."),
        };
        let body = Json(serde_json::json!({ "code": code, "message": message }));
        (StatusCode::SERVICE_UNAVAILABLE, body).into_response()
    }
}

async fn featured(State(catalog): State<Option<Catalog>>) -> Result<Json<Featured>, CatalogError> {
    let catalog = catalog.ok_or(CatalogError::Unconfigured)?;
    tokio::time::timeout(Duration::from_secs(6), catalog.selection())
        .await
        .map_err(|_| CatalogError::Unavailable)?
        .map(Json)
}
