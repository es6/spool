use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Copy, Clone, Debug, Deserialize, Eq, Hash, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) enum Kind {
    Movie,
    Series,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Title {
    kind: Kind,
    tmdb_id: u32,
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
}

pub(super) fn image_path(path: &str) -> Option<&str> {
    let (name, extension) = path.strip_prefix('/')?.split_once('.')?;
    (!name.is_empty()
        && name.bytes().all(|b| b.is_ascii_alphanumeric())
        && matches!(extension, "jpg" | "png"))
    .then_some(path)
}

fn backdrop(image: &Value) -> Option<(u32, &str)> {
    let width = u32::try_from(image["width"].as_u64()?).ok()?;
    if !image.get("iso_639_1")?.is_null()
        || !(1..=3840).contains(&width)
        || !width.is_multiple_of(16)
        || image["height"] != width / 16 * 9
    {
        return None;
    }
    Some((width, image_path(image["file_path"].as_str()?)?))
}

pub(super) fn normalize(kind: Kind, id: u32, bytes: &[u8]) -> Option<Title> {
    let data: TmdbDetails = serde_json::from_slice(bytes).ok()?;
    let title = match kind {
        Kind::Movie => data.title,
        Kind::Series => data.name,
    }?;
    if data.id != id || title.trim().is_empty() {
        return None;
    }

    let best = data.images["backdrops"].as_array().and_then(|items| {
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
        kind,
        tmdb_id: id,
        title: title.trim().to_owned(),
        overview: data.overview,
        poster_path: data
            .poster_path
            .as_deref()
            .and_then(image_path)
            .map(str::to_owned),
        backdrop: best.map(|(width, path)| Backdrop {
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
    fn series_needs_only_its_own_name_and_matching_id() {
        let bytes = br#"{"id":7,"name":" Show "}"#;
        let series = normalize(Kind::Series, 7, bytes).unwrap();
        assert_eq!(series.title, "Show");
        assert!(series.backdrop.is_none() && series.logo_path.is_none());
        assert!(normalize(Kind::Movie, 7, bytes).is_none());
        assert!(normalize(Kind::Series, 8, bytes).is_none());
        assert!(normalize(Kind::Series, 7, br#"{"id":7,"title":"Film"}"#).is_none());
        assert!(normalize(Kind::Movie, 7, br#"{"id":7,"title":"  "}"#).is_none());
    }

    #[test]
    fn selects_first_widest_eligible_backdrop_and_english_logo() {
        let bytes = br#"{"id":1,"title":"Film","overview":"Plot","poster_path":"/A1.jpg",
            "images":{"backdrops":[
                {"iso_639_1":null,"width":1280,"height":720,"file_path":"/small.jpg"},
                {"iso_639_1":"en","width":3840,"height":2160,"file_path":"/text.jpg"},
                {"iso_639_1":null,"width":3840,"height":1600,"file_path":"/wide.jpg"},
                {"iso_639_1":null,"width":3840,"height":2160,"file_path":"//bad.jpg"},
                {"iso_639_1":null,"width":3840,"height":2160,"file_path":"/first.jpg"},
                {"iso_639_1":null,"width":3840,"height":2160,"file_path":"/second.jpg"},
                {"iso_639_1":null,"width":7680,"height":4320,"file_path":"/large.jpg"}
            ],"logos":[
                {"iso_639_1":"fr","file_path":"/fr.png"},
                {"iso_639_1":"en","file_path":"/en.png"}
            ]}}"#;
        let film = normalize(Kind::Movie, 1, bytes).unwrap();
        let backdrop = film.backdrop.unwrap();
        assert_eq!(backdrop.path, "/first.jpg");
        assert_eq!(backdrop.width, 3840);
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
