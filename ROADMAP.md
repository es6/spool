# Spool roadmap

## Current status

| Surface | What can be exercised |
| --- | --- |
| [Local player](README.md) | Umbra is a generated 24-second sample with chapters, fallback, captions, local resume, bounded reconnects and playback diagnostics. Progress stays in one browser. |
| [Catalog](README.md#featured-catalog) | With TMDB configured, Home shows six featured picks, movie and series filters, title details and [first-page search](README.md#title-search). Featured titles can show [optional MDBList ratings](README.md#optional-ratings) and link to IMDb when an ID is available. Catalog playback and viewing history are still planned. |
| [Approved Cinema design](DESIGN.md) | The standalone prototype demonstrates 32 titles, curated shelves, sample progress and episodes, saved ratings and personal actions. Play and Resume show stills. The prototype has no accounts, persistent history or live playback. |

## Next engineering work

### Shared components

Start with **dialog dismissal and focus return**. Share the native behavior in title and playback details. Keep Search as a page section. Preserve the existing keyboard behavior. Holding Escape closes details and returns focus to the result. A second press closes Search and focuses the header button. An immediate new selection must survive the previous dialog’s close event. Closing playback details must preserve the video element.

Then apply the [component guidance](DESIGN.md#components) to the catalog. Consolidate repeated text, status and loading behavior where it improves announcements and recovery. Build the header, artwork, shelves and showcase around live data. Check narrow screens, partial results, missing imagery and keyboard return before expanding the catalog.

### Frontend linting

Open a separate PR for the following checks. Keep formatting in Prettier.

- Use `UPPER_SNAKE_CASE` for fixed module-level configuration constants such as `MAX_QUERY_LENGTH` and `SEARCH_DEBOUNCE_MS`. Migrate existing limits and timeouts together. Scope ESLint naming checks to configuration values so components, functions, schemas and local variables retain their usual names.
- Enforce type-only imports and flag unhandled promises. Enable `rules-of-hooks` and `exhaustive-deps` from `eslint-plugin-react-hooks`.
- Add Stylelint checks for invalid CSS, duplicate declarations, selector complexity and class naming in CSS Modules.
- Verify that `.\web.ps1 check` and CI reject a misnamed configuration constant, a missing effect dependency and a duplicate CSS declaration.

## Milestones

| Stage | Exit evidence |
| --- | --- |
| 1 · One complete viewing session | An invited viewer opens a test title, skips a broken first option, plays with synchronized English captions, seeks, closes and resumes in a second browser. A different profile cannot read that progress. No permanent video remains. |
| 2 · Provider playback | Play a known remote title, then find it through discovery. Compare direct and converted playback on the same edition. Handle expired links, unavailable captions, preparation and outages without losing progress. Run the [paired trial](RESEARCH.md#compare-playback-sources) before committing to annual plans. |
| 3 · Family pilot | Start with one household, then test 3–4 concurrent viewers across 10–15 accounts. Check the least capable living-room browser, phone and desktop. Verify cold boot, access revocation, cleanup and account restoration. Trace a failed play by support ID without recording secrets. |

For 1.0, connect episode selection, Continue Watching, My List and a simple More like this row based on shared genres with completed titles excluded. Plan a cancellable next-episode countdown and persistent caption and audio choices. Keep advanced personalization, social features, watch parties and native integrations for later evaluation.

## Playback implementation order

The [discovery and delivery design](ARCHITECTURE.md#discovery-and-delivery) is planned. Keep the preview on loopback until authenticated access and profile isolation work.

1. **Before spending**, exercise a replaceable provider interface with controlled media, including a cache miss, an expired link and incompatible audio. Preserve Umbra as the offline regression test.
2. **First remote playback.** Start TorBox Essential monthly when the player can use the adapter. Play one known cached MP4 with H.264 video and AAC audio in Chrome. Verify advancing frames, audible program audio, English cues, two seeks and resume. Bypass discovery to isolate delivery failures.
3. **Connect discovery.** Resolve the same edition through AIOStreams with Comet and MediaFusion. Validate candidates, prefer sustainable direct playback and recover from a broken first option. Cached-only playback is enough here.
4. **Complete the MVP.** Add explicit background preparation, link renewal, device-specific conversion and recovery on a verified timeline. Measure buffer behavior and gaming contention. Test failures before and after the first frame separately.
5. **Compare before expanding.** Once both adapters and the case set are ready, overlap monthly plans for a month. Test Real-Debrid's remote conversion early, before investing in local adaptive encoding. Decide which provider or providers to retain from results.

## Open decisions

- **Playback experiments.** Decide whether a second provider adds coverage or independent recovery, whether remote adaptive delivery works, and whether self-hosted Stremio Server saves work over Rust supervising FFmpeg. Defer proactive preparation, longer temporary caching, dedicated hardware and a VPS until measurements justify them. Leave room for 50 accounts and 12 simultaneous viewers without provisioning for them now.
- **Search and player controls.** Revisit search layout and interactions when applying the Cinema design to the live catalog. Review branded controls and the timeline separately for keyboard, remote, touch, captions and fullscreen.
- **Personal history.** Decide when to remind someone about an unfinished title, when to mark an item watched and what personal rating scale to offer. Finishing a title never implies liking it.
- **Cast on pause.** Plan a compact panel with actor photos, names and roles. Show who is on screen only with scene timings verified for that edition. Otherwise label title or episode credits “Cast”. Keep captions and controls visible, hide the panel on resume and never delay playback for cast data. Timing coverage and delivery date remain open.
