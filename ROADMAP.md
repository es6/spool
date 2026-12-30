# Spool roadmap

## Current status

| Surface | What can be exercised |
| --- | --- |
| [Local player](README.md) | Umbra is a generated 24-second sample with chapters, fallback, captions, local resume, bounded reconnects and playback diagnostics. Progress stays in one browser. |
| [Catalog](README.md#featured-catalog) | With TMDB configured, Home shows six featured picks, movie and series filters, title details and [first-page search](README.md#title-search). Featured titles can show [optional MDBList ratings](README.md#optional-ratings) and link to IMDb when an ID is available. Catalog playback and viewing history are still planned. |
| [Approved Cinema design](DESIGN.md) | The standalone prototype demonstrates 32 titles, curated shelves, sample progress and episodes, saved ratings and personal actions. Play and Resume show stills. The prototype has no accounts, persistent history or live playback. |

## Next engineering work

### Catalog and shared components

Define the data needed for the [Cinema design](DESIGN.md#components) before expanding the dialogs. Start with title metadata, credits and artwork, then seasons, episodes and related titles. Decide what to fetch on demand, cache or persist before adding shelves and pagination. Keep browsing usable when playback providers are unavailable.

Identify a catalog title by `titleType` and `tmdbId`. Resolve the episode and edition separately for playback. Only offer Play or Resume when the player can act on that selection.

Build the header, artwork, shelves, showcase and details around live data. Check narrow screens, partial results, missing imagery and retry announcements.

Revisit shared dismissal and focus handling when both dialogs need it. Preserve the existing behavior. Holding Escape closes details and returns focus to the search result. A second press closes Search and focuses its header button. An immediate new selection must survive the previous dialog’s close event. Closing playback details must preserve the video element.

### Playback backend

Use controlled fixtures to verify that startup accepts a current cached link, distinguishes a confirmed miss from a failed lookup and refreshes an expired link only once. Umbra itself uses a local link that never expires. Then test the same audio track against different device capabilities. Distinguish unsupported audio from unknown compatibility and intentional silence. See the [playback implementation order](#playback-implementation-order).

## Milestones

| Stage | Exit evidence |
| --- | --- |
| 1 · One complete viewing session | An invited viewer opens a test title, skips a broken first option, plays with synchronized English captions, seeks, closes and resumes in a second browser. A different profile cannot read that progress. No permanent video remains. |
| 2 · Provider playback | Play a known remote title, then find it through discovery. Compare direct and converted playback on the same edition. Handle expired links, unavailable captions, preparation and outages without losing progress. Run the [paired trial](RESEARCH.md#compare-playback-sources) before committing to annual plans. |
| 3 · Family pilot | Start with one household, then test 3–4 concurrent viewers across 10–15 accounts. Check the least capable living-room browser, phone and desktop. Verify cold boot, access revocation, cleanup and account restoration. Trace a failed play by support ID without recording secrets. |

For 1.0, connect episode selection, Continue Watching, My List and a simple More like this row based on shared genres with completed titles excluded. Keep advanced personalization, social features, watch parties and native integrations for later evaluation.

## Spool player

The unmerged local branch `feat/player-c-controls` implements Player C's custom controls, timeline, English cues and playback details for Umbra. Its Chrome checks use measurements from the approved prototype. The prototype HTML is kept outside the repository. The preview on `main` still uses native controls. Keep the [HTML video element](ARCHITECTURE.md#player-controls-and-state-ownership) in charge of the media clock, buffering and timed cues.

1. **Before merging Player C**, compare playing, paused, seeking and interrupted states with the approved prototype. Review caption legibility on light and dark scenes. Verify the controls hide during viewing and stay visible while someone uses them.
2. **During first remote playback**, repeat the Umbra checks on one known edition with program audio. Check play, pause, skip, buffered ranges, volume, fullscreen, keyboard shortcuts and touch gestures. Record the device and input used.
3. **For the MVP**, connect the controls to real playback. Test audio and English caption menus, missing or unverified captions, loading, retry and recovery. After seeking or reconnecting, verify that playback advances at the intended position and captions follow the same edition.
4. **For the family pilot**, test keyboard, remote and touch on desktop, phone and the least capable living-room browser. Keep native controls available until focus, seeking, fullscreen and captions work on each supported device.
5. **For 1.0**, add chapter navigation, scrub previews, in-player episode selection, a cancellable next-episode countdown and persistent caption and audio choices.

Use these documented interactions as starting points for hands-on review.

| Reference | What to try in the player |
| --- | --- |
| [Netflix keyboard shortcuts](https://help.netflix.com/en/node/24855) | Try ten-second jumps with the arrow keys. Check that moving through a menu never seeks the video. |
| [HBO Max audio and subtitles](https://help.hbomax.com/us/Answer/Detail/000002515) | Try one menu for both tracks. Use Back on a remote and check that the selection sticks and focus returns to the player. |
| [Prime Video keyboard shortcuts](https://www.primevideo.com/help?nodeId=GE4VW9VWJD7FM6DR) | Compare cycling caption languages with C against toggling the viewer's preferred verified track. Check what happens when English timing is unverified. |

## Playback implementation order

The [discovery and delivery design](ARCHITECTURE.md#discovery-and-delivery) is planned. Keep the preview on loopback until authenticated access and profile isolation work.

1. **Before spending**, exercise a replaceable provider interface with controlled media, including a cache miss, an expired link and incompatible audio. Preserve Umbra as the offline regression test.
2. **First remote playback.** Start TorBox Essential monthly when the player can use the adapter. Play one known cached MP4 with H.264 video and AAC audio in Chrome. Verify advancing frames, audible program audio, English cues, two seeks and resume. Bypass discovery to isolate delivery failures.
3. **Connect discovery.** Resolve the same edition through AIOStreams with Comet and MediaFusion. Validate candidates, prefer sustainable direct playback and recover from a broken first option. Cached-only playback is enough here.
4. **Complete the MVP.** Add explicit background preparation, link renewal, device-specific conversion and recovery on a verified timeline. Measure buffer behavior and gaming contention. Test failures before and after the first frame separately.
5. **Compare before expanding.** Once both adapters and the case set are ready, overlap monthly plans for a month. Test Real-Debrid's remote conversion early, before investing in local adaptive encoding. Decide which provider or providers to retain from results.

## Open decisions

- **Playback experiments.** Decide whether a second provider adds coverage or independent recovery, whether remote adaptive delivery works, and whether self-hosted Stremio Server saves work over Rust supervising FFmpeg. Defer proactive preparation, longer temporary caching, dedicated hardware and a VPS until measurements justify them. Leave room for 50 accounts and 12 simultaneous viewers without provisioning for them now.
- **Search.** Revisit search layout and interactions when applying the Cinema design to the live catalog.
- **Personal history.** Decide when to remind someone about an unfinished title, when to mark an item watched and what personal rating scale to offer. Finishing a title never implies liking it.
- **Cast on pause.** Plan a compact panel with actor photos, names and roles. Show who is on screen only with scene timings verified for that edition. Otherwise label title or episode credits “Cast”. Keep captions and controls visible, hide the panel on resume and never delay playback for cast data. Timing coverage and delivery date remain open.
