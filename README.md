# Spool

Open [Home](http://127.0.0.1:5173/) to browse six featured titles with [TMDB configured](#featured-catalog). Movies and Series filter that selection. Open a poster or **More info** for a synopsis and [available ratings](#optional-ratings). Featured titles rotate every eight seconds unless paused or reduced motion is enabled.

**Play sample** opens [Umbra](http://127.0.0.1:5173/umbra), a silent 24-second eclipse animation that works without TMDB. Select **Totality**. Open **Playback details** to see which source Chrome selected and how long it took to reach the first playing frame. Go back, reload and resume.

**Startup** includes the wait for playback options and fallback. The time appears once a later frame confirms playback advanced. If timing is unavailable, you can still watch the clip. Back clears the display and Retry starts a new measurement.

After a confirmed start, **Buffering** counts waits, including any wait in progress. **Total wait** and **Longest wait** include completed waits in milliseconds. A pause or seek stops the timer. Counting starts again once the video is playing, so any delay while resuming is excluded.

## Run locally

In two PowerShell terminals at the project root, run `.\web.ps1 api` for Rust and `.\web.ps1` for React. Leave both running and use Ctrl+C to stop each. Restart the API after editing Rust. The launcher uses the current user's Rust installation and chooses a compatible Node installation without changing your system PATH.

Run `.\web.ps1 check` for formatting, ESLint, Stylelint, TypeScript, bundling and automated Chrome checks for the player, Home and search. Run `.\web.ps1 test` for the full suite including controlled playback failures. Both commands start fresh loopback servers on separate ports and leave your open preview alone.

The [player comparisons](apps/web/tests/player.prototype.spec.ts) use measurements from the approved Player C prototype at 1280, 402 and 320px. To drive the original alongside Umbra, place the trusted standalone export in `.local/Spool-Player.html` or set `SPOOL_PLAYER_PROTOTYPE` to its absolute path. Failure screenshots go to `apps/web/test-results`. Fix the discrepancy and rerun the check. Only change reference values when a new design is approved.

On a fresh machine use Rust stable, Node 24 with npm, Chrome and FFmpeg with libx264. Set `FFMPEG_PATH` to the executable if needed. Run `cargo run --locked` from `apps/server`. In `apps/web`, run `npm ci` once, then `npm run dev`, `npm run build` or `npm test`. The Vite development and preview servers generate the sample at startup, read it into memory and remove the temporary files. The static bundle alone has no video endpoint.

### Automatic Codex verification on Windows

Run `node .codex/install-web-hooks.cjs` once per repository. Review both Spool commands in Codex with `/hooks` or Settings → Hooks, then use a fresh session. Until trusted they are skipped. See [the verification hook](.codex/README.md) for scope, retry limits and removal.

## T3 Code on Windows

In **Settings → Projects → Spool → Actions**, use **Import scripts** if an action from [t3.json](t3.json) is missing. These actions run manually. In a new checkout, run **Set up fresh checkout** once to install the locked web dependencies. It skips an existing `node_modules` folder. After a lockfile change, run `npm ci` in `apps/web` with Node 24 to refresh an existing checkout.

Run **Start Rust API** and **Start web preview** in the same checkout. **Check web** runs `.\web.ps1 check`. **Check Rust** runs rustfmt, Clippy and tests. **Test playback in Chrome** runs the playback suite. The manual preview actions still use fixed ports.

Use the model preferences in [AGENTS.md](AGENTS.md) and the [frontend conventions](CONTRIBUTING.md#frontend-conventions) when handing off work. [CLAUDE.md](CLAUDE.md) imports the same guidance for Claude Code. Review changes on GitHub.

## Featured catalog

`GET /api/catalog/featured` returns six curated movies and series in display order. The response contains `titles` and `partial`. Identify a title by both `titleType` (`movie` or `series`) and `tmdbId`. Artwork paths are optional [TMDB image paths](https://developer.themoviedb.org/docs/image-basics). The preferred backdrop includes its width. A catalog entry says nothing about playback availability.

Use a [TMDB API Read Access Token](https://www.themoviedb.org/settings/api) on the server only. Set `SPOOL_TMDB_TOKEN` in the API process environment, or save it once under your Windows account for `.\web.ps1 api` in PowerShell:

```powershell
$folder = Join-Path $env:LOCALAPPDATA 'Spool'
New-Item -ItemType Directory -Force -Path $folder | Out-Null
Read-Host 'TMDB read token' -AsSecureString | ConvertFrom-SecureString |
    Set-Content -LiteralPath (Join-Path $folder 'tmdb.token') -Encoding Ascii -NoNewline
```

Restart the API and [check featured titles](http://127.0.0.1:3817/api/catalog/featured). The server shares a complete response for 15 minutes. If a lookup fails, the remaining titles are available with `partial: true`. Incomplete results expire after 30 seconds. Missing configuration or no valid titles returns HTTP 503. The browser loads artwork from TMDB's image CDN. Catalog playback and viewing history are planned.

This product uses the TMDB API but is not endorsed or certified by TMDB.

### Title search

Select **Search** to find movies and series beyond the six featured titles. Open a result for its synopsis. Press Escape once to return to that result and again to close search. Ratings are currently limited to featured titles. Search results describe the catalog and do not guarantee a playable source.

Send `{"query":"Dune"}` as JSON to `POST /api/catalog/search`. The server forwards the phrase to [TMDB multi search](https://developer.themoviedb.org/reference/search-multi). The request body keeps search terms out of Spool URLs. Spool does not save searches. The API accepts 1–100 characters after trimming, rejects control characters and allows four simultaneous searches.

The response contains up to 20 movies and series from the first page, in TMDB order. People and titles flagged as adult are excluded. Each result includes `titleType`, `tmdbId` and `title`. Year, synopsis and poster can be missing. An empty `titles` array means no matches on that page. HTTP 503 indicates an unavailable search.

### Optional ratings

Opening title details requests available scores while showing the synopsis immediately. If a source has no verified score, its label stays hidden. The IMDb score links to the movie or series when the title has a valid `imdbId`.

Featured titles include external IDs in the existing TMDB artwork request. Opening a search result reuses a known IMDb ID or requests `GET /api/catalog/{titleType}/{tmdbId}/external-ids` for that result alone. Closing details cancels pending browser requests. If the lookup fails, the IMDb score remains visible without a link.

`GET /api/catalog/{titleType}/{tmdbId}/ratings` looks up a single featured movie or series independently of Home. The API reports Letterboxd out of 5, IMDb out of 10 and the Rotten Tomatoes critics percentage. Each available source includes `value` and `votes`. A missing or inconsistent score, or one without a positive vote count, is `null`. The server shares results for six hours and caches failures for 15 minutes.

Set `SPOOL_MDBLIST_KEY` in the API process environment or save an [MDBList API key](https://mdblist.com/preferences/#api) for the Windows launcher. Keep the key on the server. MDBList authenticates with a query parameter, so avoid logging outbound URLs.

```powershell
$folder = Join-Path $env:LOCALAPPDATA 'Spool'
New-Item -ItemType Directory -Force -Path $folder | Out-Null
Read-Host 'MDBList API key' -AsSecureString | ConvertFrom-SecureString |
    Set-Content -LiteralPath (Join-Path $folder 'mdblist.key') -Encoding Ascii -NoNewline
```

Restart the API and [check a movie](http://127.0.0.1:3817/api/catalog/movie/693134/ratings). An unlisted title returns HTTP 404. Missing configuration and provider failures return HTTP 503. The catalog and player work without MDBList.

## Review the Rust API

1. Read [the HTTP tests](apps/server/tests/playback.rs). Predict what should happen when a title is unknown.
2. Follow [the handler](apps/server/src/lib.rs). Axum gives it an owned title string for this request. The reply borrows fixed paths that live for the lifetime of the program. Real dynamically generated paths will need owned data.
3. Follow [the browser request](apps/web/src/playbackPlan.ts) and [player](apps/web/src/Player.tsx). Click Play with the API stopped, then start it and retry. A failed lookup and a bad video have different recovery paths.

The Rust API listens on loopback port 3817 by default. Vite proxies `/api` to it. To override the port, set `SPOOL_API_PORT` in both terminals before starting. The API, Vite and Playwright still accept `FREE_FLOW_API_PORT` when `SPOOL_API_PORT` is unset. Check [health](http://127.0.0.1:3817/health) or inspect [the plan through Vite](http://127.0.0.1:5173/api/playback/umbra). Logs show the lookup outcome without the requested title or media URLs. Keep this unauthenticated preview local.

From `apps/server` with Cargo on PATH, run `cargo fmt --check`, `cargo clippy --locked --all-targets -- -D warnings` and `cargo test --locked`. For this PowerShell session only, use `$env:Path = "$HOME\.cargo\bin;$env:Path"` if needed.

## First code review

Predict what will happen if a server returns HTTP 200 and labels an HTML error page as video. Read [the first browser test](apps/web/tests/playback.spec.ts), then [the player](apps/web/src/Player.tsx) and [the two test sources](apps/web/vite.config.ts).

The browser tries the sources in order. The test checks that the media clock advances on the backup and the active English cue changes after two seeks. This catches failures that a check of HTTP status alone misses. It covers initial source selection. A stream stalling halfway through needs separate recovery logic.

The [buffering tests](apps/web/tests/buffering.spec.ts) hold the next byte range until Chrome runs out of frames. If delivery resumes, the same video element continues with the expected English cue. If Chrome reports a network failure after playback has advanced, the player can reconnect to the same source once per interruption, up to twice in five minutes. If playback cannot recover, choose **Back to title**, then **Resume** when delivery is available again. Automatic source switching during playback remains planned.

The preview saves one timestamp in this browser. It keeps the original bookmark key so existing viewers can resume after the rename. It has no accounts or external playback providers. The sample checks timed descriptions on a known timeline. Testing real speech, edition mismatches, long-term drift and other devices remains open.

The [playback plan for the MVP](ARCHITECTURE.md#discovery-and-delivery) and [40-case trial](RESEARCH.md#compare-playback-sources) describe future work. No playback subscription is needed to run the preview or its tests.

## Brand assets

[Logo usage and typography](DESIGN.md#typography) · [Brand assets](apps/web/public/brand)

## Project notes

- [Product](PRODUCT.md) and [design guide](DESIGN.md)
- [Current status and milestones](ROADMAP.md)
- [Architecture](ARCHITECTURE.md)
- [Review and testing guide](CONTRIBUTING.md)
- [Playback experiments and trial template](RESEARCH.md)
