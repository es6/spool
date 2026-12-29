# Spool roadmap

## Current status

| Surface | What can be exercised |
| --- | --- |
| [Local player](README.md) | Umbra is a generated 24-second sample with chapters, fallback, captions, local resume, bounded reconnects and playback diagnostics. Progress stays in one browser. |
| Catalog work in review | The catalog changes add six featured titles, type filters, details and first-page TMDB search. MDBList scores are optional. This work is separate from the local player preview. A catalog match does not establish playback availability. |
| [Approved Cinema design](DESIGN.md) | The standalone prototype demonstrates 32 titles, curated shelves, sample progress and episodes, saved ratings and personal actions. Play and Resume show stills. The prototype has no accounts, persistent history or live playback. |

## Next engineering work

Once the catalog work lands, start with **dialog dismissal and focus return**. Share the native behavior in title and playback details. Search remains a page section. From a search result, opening details and holding Escape should return focus to that result. A second press should close Search and focus its header button. Preserve the playback element when closing playback details.

Then apply the [component guidance](DESIGN.md#components) to the catalog. Consolidate repeated text, status and loading behavior where it improves announcements and recovery. Build the header, artwork, shelves and showcase around live data. Check narrow screens, partial results, missing imagery and keyboard return before expanding the catalog.

## Milestones

| Stage | Exit evidence |
| --- | --- |
| 1 · One complete viewing session | An invited viewer opens a test title, skips a broken first option, plays with synchronized English captions, seeks, closes and resumes in a second browser. A different profile cannot read that progress. No permanent video remains. |
| 2 · One authorized provider | Compare direct and converted playback on the same edition. Show missing captions honestly. Handle expired URLs and outages without losing progress. Measure household bandwidth and GPU contention during gaming. |
| 3 · Family pilot | Check the least capable living-room device, phone and desktop. Verify cold boot, access revocation, cache cleanup and account restoration. Trace a failed play by support ID without recording secrets. |

For 1.0, connect episode selection, Continue Watching, My List and a simple More like this row based on shared genres with completed titles excluded. Plan a cancellable next-episode countdown and persistent caption and audio choices. Keep advanced personalization, social features, watch parties, native integrations and additional providers for later evaluation.

## Open decisions

- **Source selection and delivery.** Reserve a separate architecture discussion for the first provider, source eligibility and ordering, quality, conversion and recovery. Before automatic switching, verify the edition, timeline and English cues using the [caption requirements](ARCHITECTURE.md#english-in-sync-is-a-release-condition).
- **Search and player controls.** Revisit search layout and interactions when implementing the new catalog. Review branded controls and the timeline separately for keyboard, remote, touch, captions and fullscreen.
- **Personal history.** Decide when to remind someone about an unfinished title, when to mark an item watched and what personal rating scale to offer. Finishing a title never implies liking it.
- **Cast on pause.** Plan a compact panel with actor photos, names and roles. Show who is on screen only with scene timings verified for that edition. Otherwise label title or episode credits “Cast”. Keep captions and controls visible, hide the panel on resume and never delay playback for cast data. Timing coverage and delivery date remain open.
