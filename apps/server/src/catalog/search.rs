#[cfg(test)]
mod tests;

use axum::{
    Json,
    extract::{DefaultBodyLimit, State, rejection::JsonRejection},
    http::{StatusCode, header::CACHE_CONTROL},
    response::{IntoResponse, Response},
    routing::{MethodRouter, post},
};
use reqwest::Url;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::{Catalog, CatalogError, CatalogState, TitleType, title::image_path};

pub(super) fn route() -> MethodRouter<CatalogState> {
    post(search).layer(DefaultBodyLimit::max(4096))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SearchRequest {
    query: String,
}

#[derive(Serialize)]
struct SearchResults {
    titles: Vec<SearchTitle>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SearchTitle {
    #[serde(rename = "kind")]
    title_type: TitleType,
    tmdb_id: u32,
    title: String,
    year: Option<u16>,
    overview: Option<String>,
    poster_path: Option<String>,
}

async fn search(
    State(catalog): State<CatalogState>,
    body: Result<Json<SearchRequest>, JsonRejection>,
) -> impl IntoResponse {
    let response = match body {
        Ok(Json(request)) => handle(catalog, &request.query).await,
        Err(_) => invalid_query(),
    };
    ([(CACHE_CONTROL, "no-store")], response)
}

fn invalid_query() -> Response {
    let body = serde_json::json!({
        "code": "invalid_search_query",
        "message": "Enter a title of 1 to 100 characters without control characters."
    });
    (StatusCode::BAD_REQUEST, Json(body)).into_response()
}

fn parse_query(raw: &str) -> Option<&str> {
    let query = raw.trim();
    if raw.chars().any(char::is_control) {
        return None;
    }
    (1..=100).contains(&query.chars().count()).then_some(query)
}

async fn handle(catalog: CatalogState, raw: &str) -> Response {
    let Some(query) = parse_query(raw) else {
        return invalid_query();
    };
    let catalog = match catalog {
        Ok(catalog) => catalog,
        Err(error) => return error.into_response(),
    };
    let Ok(_permit) = catalog.search_slots.try_acquire() else {
        tracing::warn!("search capacity reached");
        return CatalogError::Unavailable.into_response();
    };
    let result = search_titles(&catalog, query).await;
    if let Err(error) = &result {
        tracing::warn!(?error, "catalog search failed");
    }
    result.map(Json).into_response()
}

async fn search_titles(catalog: &Catalog, query: &str) -> Result<SearchResults, CatalogError> {
    use CatalogError::Unavailable;

    let mut url =
        Url::parse(&format!("{}/search/multi", catalog.base_url)).map_err(|_| Unavailable)?;
    url.query_pairs_mut()
        .append_pair("query", query)
        .append_pair("include_adult", "false")
        .append_pair("language", "en-US")
        .append_pair("page", "1");

    let bytes = catalog.fetch(url).await?;
    let payload: Value = serde_json::from_slice(&bytes).map_err(|_| Unavailable)?;
    let results = payload["results"].as_array().ok_or(Unavailable)?;
    let mut seen = std::collections::HashSet::new();
    let titles = results
        .iter()
        .filter_map(parse_result)
        .filter(|item| seen.insert((item.title_type, item.tmdb_id)))
        .take(20)
        .collect();
    Ok(SearchResults { titles })
}

fn parse_result(item: &Value) -> Option<SearchTitle> {
    if item["adult"] == true {
        return None;
    }
    let (title_type, title_key, date_key) = match item["media_type"].as_str()? {
        "movie" => (TitleType::Movie, "title", "release_date"),
        "tv" => (TitleType::Series, "name", "first_air_date"),
        _ => return None,
    };
    let id = item["id"].as_u64()?;
    let tmdb_id = u32::try_from(id).ok()?;
    let title = item[title_key].as_str()?.trim();
    if tmdb_id == 0 || title.is_empty() {
        return None;
    }
    Some(SearchTitle {
        title_type,
        tmdb_id,
        title: title.to_owned(),
        year: item[date_key].as_str().and_then(year),
        overview: item["overview"]
            .as_str()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_owned),
        poster_path: item["poster_path"]
            .as_str()
            .and_then(image_path)
            .map(str::to_owned),
    })
}

fn year(date: &str) -> Option<u16> {
    let (year, _) = date.split_once('-')?;
    if year.len() != 4 || !year.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    year.parse().ok().filter(|&y| y > 0)
}
