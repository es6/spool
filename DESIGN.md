---
name: Spool Cinema
description: Approved visual direction for browsing, resuming and inspecting movies and series.
---

<!-- SEED: established with the user before implementation; re-run $impeccable document once there's code to capture the actual tokens and components. -->

# Spool Cinema

## Overview

Let viewers recognize titles from the artwork and keep their place as they explore. Give the featured title room, keep neighboring titles visible and reveal detail when someone asks for it. The [roadmap](ROADMAP.md) distinguishes this approved prototype from the running app.

## Colors

Use the prototype's warm charcoal canvas (`#171414`), slightly lighter details surface (`#201d1c`), warm white text (`#fffaf4`) and muted secondary text (`#c9c2bd`). Reserve coral (`#ff996e`) for the reel and selected personal actions. Use the same thin white line over a translucent track for hero, card and episode progress.

## Typography

Use DM Sans for the catalog. Pair [Print](apps/web/public/brand/print.svg) on desktop with [Hub](apps/web/public/brand/hub.svg) in compact headers. Keep [Leader](apps/web/public/brand/leader.svg) for the sample player. Use original title lettering where available. Keep inactive tabs regular (400) and the current tab bold (700) on a subtle rounded highlight.

## Layout

- Home, Movies and Series each open with a full-width, rotating showcase. Align the title, actions, row headings and first card to a common inset, roughly 5% of the viewport. On phones, move the tabs below the brand and search controls.
- Start discovery with a wide feature and portrait posters (2:3). Put Continue Watching second when there is progress. Omit an empty row. Keep its cards at 16:9 even with only one or two titles.
- Vary the shelves below it. A short collection name and three wide stills can carry a theme. Keep the next card partly visible where a row scrolls. Avoid repeated promotional banners.

## Elevation & Depth

Let the hero fade into the page. Dim the page behind details and extend the backdrop to the dialog's top edge. Overlay a white close control with enough contrast on bright images. Keep the title legible over a lower gradient. Use spacing to group the synopsis, credits and episodes.

## Shapes

Keep corners modest on artwork and actions. Use the pill for the current tab. Use small circular showcase dots and light edge chevrons with larger hit areas. Focus outlines must remain visible without displacing other cards.

## Components

Build on [Button and IconButton](apps/web/src/ui/Button.tsx) and [Heading](apps/web/src/ui/Heading.tsx). The catalog work introduces `TitleArt` for artwork. The boundaries below describe intended responsibilities as behavior is shared.

| Surface | Behavior to preserve |
| --- | --- |
| Catalog header | Keep the active destination clear. Preserve the selected filter and scroll position when returning from details. |
| Showcase controls | Rotate every eight seconds. Support pause and reduced motion. Suspend rotation while focus is inside or details are open. Respect an explicit pause across filters. Show only available directions, even without hover. When an arrow disappears, move keyboard focus to the selected dot. |
| Title shelf and card | Support touch scrolling, keyboard movement and both directions on desktop. Keep hover and focus within the card footprint. Reveal episode and time remaining on hover or focus. On touch, make them available in details. Give every card an accessible title. |
| Native dialog | Share labeling, dismissal and focus return. Escape closes the current layer. A second press can exit Search. Return to the opener or a nearby visible title if the opener disappeared. |
| Title details | Share the width across titles. Let content determine the height up to 92svh on desktop and 93svh on phones. Scroll the interior only when needed. Show the title, facts, provider marks with verified scores, actions, short synopsis and aligned credit labels and names. Omit missing scores. Keep watched status separate from liking a title. |
| Series and movies | For series, use an understated season selector with a chevron and spaced episode rows with stills, titles and durations. For movies, use that area for related titles. Keep the title type out of a separate top bar. |

## Do's and Don'ts

- Prefer artwork with integrated title lettering for wide cards. Review the crop at actual size. Where lettering is missing, use a suitable logo with a clear area or place readable text beneath the still. Keep a text fallback if images fail.
- Leave one bottom inset after the last visible section (24px on desktop, 18px on phones). Omit absent sections and their spacing. Test short and long summaries, missing scores and credits, and both movie and series endings. At the end of scrolling, check that the remaining gap equals the inset, the close control is reachable and the dialog fits horizontally.
- Choose clean, text-free backdrops for details. Inspect faces, grain, contrast and the space behind controls at desktop and phone sizes. Choose delivery size by rendered width and pixel density. A large source can still be visibly grainy.
- Render the first feature before offscreen artwork and episode data. Reserve layout space so the footer cannot flash above the catalog. Handle slow, missing and partial data without blocking browsing.
- Keep sample progress, prototype settings and demonstration playback out of the product UI. Offer Play or Resume only when the app can perform that action.
