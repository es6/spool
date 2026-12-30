use serde::{Deserialize, Serialize};
use serde_json::Value;

const MAX_BACKDROP_WIDTH: u32 = 3840;

#[derive(Copy, Clone, Debug, Deserialize, Eq, Hash, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) enum TitleType {
    Movie,
    Series,
}

impl TitleType {
    pub(super) fn tmdb_resource(self) -> &'static str {
        match self {
            Self::Movie => "movie",
            Self::Series => "tv",
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Title {
    title_type: TitleType,
    tmdb_id: u32,
    imdb_id: Option<String>,
    title: String,
    overview: Option<String>,
    poster_path: Option<String>,
    backdrop: Option<Backdrop>,
    logo_path: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
struct Backdrop {
    path: String,
    width: u32,
}

#[derive(Deserialize)]
struct TmdbDetails {
    id: u32,
    title: Option<String>,
    name: Option<String>,
    overview: Option<String>,
    poster_path: Option<String>,
    #[serde(default)]
    images: Value,
    #[serde(default)]
    external_ids: Value,
}

pub(super) fn imdb_id(ids: &Value) -> Option<String> {
    let id = ids["imdb_id"].as_str()?;
    let digits = id.strip_prefix("tt")?;
    if digits.len() < 7 || !digits.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    Some(id.to_owned())
}

pub(super) fn image_path(path: &str) -> Option<&str> {
    let (name, extension) = path.strip_prefix('/')?.split_once('.')?;
    (!name.is_empty()
        && name.bytes().all(|b| b.is_ascii_alphanumeric())
        && matches!(extension, "jpg" | "png"))
    .then_some(path)
}

fn backdrop(image: &Value) -> Option<(u32, &str)> {
    if !image.get("iso_639_1")?.is_null() {
        return None;
    }
    let raw_width = image["width"].as_u64()?;
    let width = u32::try_from(raw_width).ok()?;
    if !(1..=MAX_BACKDROP_WIDTH).contains(&width) {
        return None;
    }
    if !width.is_multiple_of(16) || image["height"] != width / 16 * 9 {
        return None;
    }
    let raw_path = image["file_path"].as_str()?;
    let path = image_path(raw_path)?;
    Some((width, path))
}

pub(super) fn normalize(title_type: TitleType, id: u32, bytes: &[u8]) -> Option<Title> {
    let data: TmdbDetails = serde_json::from_slice(bytes).ok()?;
    let title = match title_type {
        TitleType::Movie => data.title,
        TitleType::Series => data.name,
    }?;
    if data.id != id || title.trim().is_empty() {
        return None;
    }

    let best_backdrop = data.images["backdrops"].as_array().and_then(|items| {
        // max_by_key keeps the last tie, so visit the provider's first choice last.
        items
            .iter()
            .rev()
            .filter_map(backdrop)
            .max_by_key(|(width, _)| *width)
    });
    let logo = data.images["logos"].as_array().and_then(|items| {
        items
            .iter()
            .filter(|item| item["iso_639_1"] == "en")
            .find_map(|item| image_path(item["file_path"].as_str()?))
    });
    Some(Title {
        title_type,
        tmdb_id: id,
        imdb_id: imdb_id(&data.external_ids),
        title: title.trim().to_owned(),
        overview: data.overview,
        poster_path: data
            .poster_path
            .as_deref()
            .and_then(image_path)
            .map(str::to_owned),
        backdrop: best_backdrop.map(|(width, path)| Backdrop {
            width,
            path: path.to_owned(),
        }),
        logo_path: logo.map(str::to_owned),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn series_without_artwork_keeps_its_trimmed_name() {
        let series = normalize(TitleType::Series, 7, br#"{"id":7,"name":" Show "}"#).unwrap();
        assert_eq!(series.title, "Show");
        assert!(series.backdrop.is_none() && series.logo_path.is_none());
    }

    #[test]
    fn rejects_the_wrong_id_or_title_field() {
        let bytes = br#"{"id":7,"name":"Show"}"#;
        assert!(normalize(TitleType::Movie, 7, bytes).is_none());
        assert!(normalize(TitleType::Series, 8, bytes).is_none());
        assert!(normalize(TitleType::Series, 7, br#"{"id":7,"title":"Film"}"#).is_none());
    }

    #[test]
    fn imdb_links_require_a_title_id() {
        for id in ["tt0073195", "tt15239678", "tt123456789"] {
            let parsed = imdb_id(&serde_json::json!({"imdb_id":id}));
            assert_eq!(parsed.as_deref(), Some(id));
        }
        for id in ["nm0073195", "tt123456", "tt123456/", "tt0073195?foo"] {
            assert_eq!(imdb_id(&serde_json::json!({"imdb_id":id})), None);
        }
    }

    #[test]
    fn rejects_blank_titles() {
        assert!(normalize(TitleType::Movie, 7, br#"{"id":7,"title":"  "}"#).is_none());
    }

    #[test]
    fn skips_invalid_backdrops_without_losing_the_title() {
        let bytes = br#"{"id":1,"title":"Film","images":{"backdrops":[
            {"iso_639_1":null,"width":"3840","height":2160,"file_path":"/bad.jpg"},
            {"iso_639_1":"en","width":3840,"height":2160,"file_path":"/text.jpg"},
            {"iso_639_1":null,"width":3840,"height":1600,"file_path":"/wide.jpg"},
            {"iso_639_1":null,"width":3840,"height":2160,"file_path":"//bad.jpg"},
            {"iso_639_1":null,"width":7680,"height":4320,"file_path":"/large.jpg"}
        ]}}"#;
        let film = normalize(TitleType::Movie, 1, bytes).unwrap();
        assert!(film.backdrop.is_none());
    }

    #[test]
    fn selects_the_first_of_the_widest_backdrops() {
        let bytes = br#"{"id":1,"title":"Film","images":{"backdrops":[
            {"iso_639_1":null,"width":1280,"height":720,"file_path":"/small.jpg"},
            {"iso_639_1":null,"width":3840,"height":2160,"file_path":"/first.jpg"},
            {"iso_639_1":null,"width":3840,"height":2160,"file_path":"/second.jpg"}
        ]}}"#;
        let film = normalize(TitleType::Movie, 1, bytes).unwrap();
        let backdrop = film.backdrop.unwrap();
        assert_eq!(backdrop.path, "/first.jpg");
        assert_eq!(backdrop.width, 3840);
    }

    #[test]
    fn keeps_the_poster_and_overview_and_selects_the_first_valid_english_logo() {
        let bytes = br#"{"id":1,"title":"Film","overview":"Plot","poster_path":"/A1.jpg",
            "images":{"logos":[
                {"iso_639_1":"fr","file_path":"/fr.png"},
                {"iso_639_1":"en","file_path":"//bad.png"},
                {"iso_639_1":"en","file_path":"/en.png"},
                {"iso_639_1":"en","file_path":"/later.png"}
            ]}}"#;
        let film = normalize(TitleType::Movie, 1, bytes).unwrap();
        assert_eq!(film.logo_path.as_deref(), Some("/en.png"));
        assert_eq!(film.poster_path.as_deref(), Some("/A1.jpg"));
        assert_eq!(film.overview.as_deref(), Some("Plot"));
    }

    #[test]
    fn rejects_non_tmdb_paths() {
        for path in [
            "https://host/a.jpg",
            "/.jpg",
            "/a/b.jpg",
            "/a.svg",
            "/a.jpg?q",
        ] {
            assert_eq!(image_path(path), None);
        }
    }
}
