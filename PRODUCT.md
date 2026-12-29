# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Spool is an invite-only service for family and friends. Viewers may arrive with a specific movie in mind, browse for a series together or return days later to finish an episode.

For the pilot, plan for 10–15 accounts and 3–4 simultaneous viewers. Each person signs in to Spool in a browser. The operator manages provider subscriptions and credentials. Viewers need no provider setup or companion app.

## Product Purpose

Help viewers find something to watch, start it quickly and pick up where they left off. A successful session keeps the viewer in the right edition, at the intended position, with captions in sync.

## Positioning

Spool brings discovery and playback together for a small, private audience. It is for personal, noncommercial use.

## Operating Context

The unauthenticated preview runs on loopback. The [roadmap](ROADMAP.md#current-status) separates the sample player, catalog work and approved prototype.

## Capabilities and Constraints

- A catalog result identifies a title. Playback availability depends on a compatible source, and a selected source can still fail before playback advances.
- The library remembers editions, verification evidence and progress. Recheck availability on demand. If a matching copy needs retrieval, offer **Prepare** and let the viewer leave and return to **Preparing**, **Ready** or **Failed**. Never start retrieval just because someone browsed a title.
- Keep personal preferences independent of provider ratings and viewing progress.
- **Privacy and storage.** Keep viewing history, credentials and signed URLs out of logs. Bound temporary media storage and avoid retaining video permanently.

## Brand Commitments

Use Spool for the product name. Follow the [approved visual direction](DESIGN.md).

## Evidence on Hand

See the [preview instructions](README.md), [playback tests](apps/web/tests/playback.spec.ts) and [buffering tests](apps/web/tests/buffering.spec.ts). The [roadmap](ROADMAP.md#current-status) tracks the separate catalog work.

## Product Principles

1. Keep nearby titles visible when a viewer explores one. Preserve their place when they return from details or playback.
2. Prefer a fast start and uninterrupted viewing over a higher quality level that repeatedly stalls.
3. Save the viewer's actual progress. A pause, seek or interruption should never imply completion.
4. Distinguish missing or unverified information from confirmed captions, availability and ratings.

## Accessibility & Inclusion

Avoid autoplaying audio, keyboard traps and unexpected new tabs. Support keyboard, remote and touch interaction, visible focus and predictable focus restoration on Back. Keep English captions aligned to the chosen edition and media clock. If captions fail, tell the viewer and let playback continue.
