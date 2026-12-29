# Playback experiments

Only the generated sample plays in the [preview](README.md). The [MVP design](ARCHITECTURE.md#discovery-and-delivery) is planned. No discovery add-on or delivery provider has been benchmarked in Spool. The [desktop measurements](#internet-throughput) are synthetic network checks.

## Compare playback sources

Freeze **40 permitted test cases** before searching. Use 8 recent movies, 6 older mainstream movies, 6 obscure or independent movies, 8 episodes including specials, 4 international titles, 4 multiple-cut cases and 4 difficult HDR or subtitle cases. Assign one primary category per case. Record the expected identity, cut, audio, runtime and reference English cues privately. Include remakes, alternate titles, non-English names, season packs and ambiguous episode numbering.

### Where does a title disappear?

1. **Catalog.** Once [catalog search](ROADMAP.md#current-status) is available, search by the names a viewer would use. Record whether the right movie or series appears on the first page. Check episode and special mapping separately. Continue the remaining tests with the known identity even after a search miss.
2. **File discovery.** Run Comet alone, MediaFusion alone and both through AIOStreams with the same time budget and filters. Record versions, hosts and enabled upstreams. [Comet](https://github.com/g0ldyy/comet/blob/main/.env-sample) can query MediaFusion, and [MediaFusion](https://github.com/mhdzumair/MediaFusion) can use overlapping indexes. Disable cross-querying for isolated runs where possible. Document any shared dependencies. Compare raw, deduplicated and eligible results, including candidates discarded by filters. Count wrong episodes and cuts separately.
3. **Delivery.** Give both providers the same candidate set. Check initial cache status before any retrieval. Keep unknown, uncached, expired, unavailable and rate-limited results distinct. Time explicit Prepare separately from immediate starts. Test slow, failed and stalled requests.
4. **Viewing.** A full pass requires the right edition, advancing playback, acceptable picture and program audio, two successful seeks and accurate full English cues. Record playable video without verified English separately. Re-run the complete viewer journey from search so failures bypassed in isolated tests count against end-to-end coverage.

Repeat morning and evening over three days. Keep client, network and downstream provider fixed when comparing discovery. Rotate order, separate cold and warm runs and retain the original cache observations. Test each add-on timing out, both losing a common upstream and AIOStreams itself being unavailable. An empty result, rejected match and lookup failure need different diagnoses.

### How to decide

- For each of the 40 cases record whether Comet alone, MediaFusion alone, both or neither found the right edition. Repeat for actual playback. If either found it but the combined search lost it, inspect mapping, timeouts, deduplication and filters first. If both found it and neither provider can serve it, investigate delivery. Add a discovery source only for a reproducible gap or independent outage recovery.
- Report coverage out of 40 for each matched run and client, broken down by category. Show which cases pass consistently across repeats. Track repeated attempts separately so one frequently tested title cannot inflate coverage.
- For each device and route report median and p95 Play-to-first-frame time confirmed by advancement, failed starts, successful seeks and resumes, preparation time and failures by stage. After startup measure uninterrupted sessions, involuntary wait count, total and longest wait, and recovery success. Exclude intentional pauses and seeks.
- **Proposed pilot thresholds.** Aim for 36/40 immediately playable and 38/40 after explicit preparation with verified English. Reconsider the TorBox default if Real-Debrid delivers at least three more immediate full passes on the same 40 without worse startup, caption sync or continuity. Keep both only for measured incremental coverage or resilience. These are decision aids. This sample cannot establish the [reliability targets](ARCHITECTURE.md#playback-reliability-targets).

### Recording paired results

Copy [TRIALS.example.csv](TRIALS.example.csv) to the ignored `TRIALS.csv` in the project root. Give each source the same case alias, run number and client for a paired comparison. Keep titles, account details, manifests and signed links out of the file.

- Use `pass` or `fail` for each attempted trial and leave untested rows blank. Record startup seconds and a short failure stage when applicable.
- Run `node score.mjs` from the project root. It reads `TRIALS.csv` when present and otherwise uses the empty example. The first source is the baseline. To select a different file and baseline, run `node score.mjs path/to/trials.csv candidate`.
- The [scorer](score.mjs) counts a gain when the candidate passes and the baseline fails. A loss means the reverse. It computes the 95th percentile from timed successes only. Score one comparison at a time. Use separate run labels for cold, warm and prepared cases. The scorer counts attempts. Summarize distinct titles, median times and interruption data separately.

## Provider trial notes

Documentation checked 29 December 2026. Recheck pricing and limits at purchase. Wait until the [first remote test](ROADMAP.md#playback-implementation-order) is ready.

| Option | Evidence and budget | What to test |
|---|---|---|
| [TorBox Essential](https://torbox.app/pricing) | $3/month or $33/year. [Cached items](https://support.torbox.app/en/articles/9836418-account-restrictions) do not consume its three active retrieval slots. [Cache checks](https://api-docs.torbox.app/operations/get_torrent_cached_availability_batch) can be stale. | Verify [cached-only behavior](https://api-docs.torbox.app/operations/create_torrent) without queueing on a miss. Check four simultaneous starts, same-file sessions, uncached queues and the 200 GB per-download limit. |
| [Real-Debrid](https://api.real-debrid.com/) | [Reported prices](https://koditips.com/real-debrid/) of €4/30 days or €16/180 days. Two longer purchases cover 360 days before any loyalty credit. Checkout unverified. | Verify a lookup can distinguish a hit from an unknown without starting retrieval. Inspect HLS and DASH outputs for synchronized qualities, browser access, startup delay, conversion concurrency and actual switching. |

Allow $3 plus €4 for an overlapping trial month. Keeping both would cost roughly $33 plus €32 for about a year before fees, based on the longer plans. No subscriptions or hosting purchases are assumed.

- **Usage.** Track actual transfer volume, API throttling and token rotation. [TorBox's usage policy](https://support.torbox.app/en/articles/10336778-the-torbox-abuse-system) lists 10 TB/month as the Essential threshold floor with rolling checks. Include outgoing streams and uncached retrieval. Four viewers at 12 Mbps for four hours daily would consume about 2.59 TB over 30 days in playback alone.
- **Operational risk.** [TorBox](https://torbox.app/policies/terms) restricts shared capacity and [Real-Debrid](https://real-debrid.com/terms) restricts account and generated-link sharing. A relay does not eliminate suspension risk. Test losing an account without losing sign-in, progress or lists. Assess content rights separately from provider terms.
- **Compatibility.** A provider's web player does not establish third-party adaptive delivery. The [TorBox v9.3 changelog](https://api-docs.torbox.app/docs/changelog) reported one conversion at a time. Verify current limits and API access before counting on remote conversion. Distinguish a quality menu from [aligned streams](https://datatracker.ietf.org/doc/html/rfc8216#section-6.2.4) that switch during playback.

## Check English captions

Use the following as reference techniques for controlled media. A local Jellyfin library, imports and subtitle automation are optional experiments outside the MVP.

1. **Inventory at import.** Use [ffprobe](https://ffmpeg.org/ffprobe.html) to read streams, language and disposition flags, duration, codecs and color metadata. Inspect the actual content of unknown tracks. Confirm the audio is the intended program and the English track contains the full feature. Check timecodes and that cues still exist late in the movie.
2. **Preserve good originals.** Prefer a professionally authored, matching embedded or external track. Keep the original PGS or styled ASS when significant for placement, signs or overlapping speakers. Add a portable UTF-8 English SRT alongside it when possible. Converting ASS to plain text sacrifices styling. Bitmap subtitles require OCR or another text source.
3. **Automate one writer.** For a simple library use [Jellyfin's Open Subtitles and Subtitle Extract plugins](https://jellyfin.org/docs/general/server/plugins/) where compatible. Extraction can reduce startup delay for embedded tracks. For managed libraries use [Bazarr](https://wiki.bazarr.media/Getting-Started/Setup-Guide/) with Radarr and Sonarr, mount the same paths and grant the worker appropriate write access in staging. Jellyfin can stay read-only. Avoid simultaneous sidecar writers. If using Jellyfin to download files, verify that its configured destination is writable.
4. **Set the right policy.** In [Bazarr settings](https://wiki.bazarr.media/Additional-Configuration/Settings/Subtitles/), assign an English language profile to existing and new items, retain language suffixes, request full dialogue and keep SDH as a distinct option. If PGS or VobSub presence stops the text search, ignore those formats when evaluating coverage. Use a provider account such as [OpenSubtitles.com](https://wiki.bazarr.media/Troubleshooting/OpenSubtitles-migration/) plus an independent provider allowed for your use if tests show gaps. Watch quotas and authentication failures. Prefer release or hash matches and review low-confidence results.
5. **Fix timing deliberately.** A constant error can take a simple offset. Increasing drift suggests a speed or frame-rate difference. A sudden jump after a recap, ad break or alternate scene suggests another edit. Try [ffsubsync](https://github.com/smacke/ffsubsync) or Bazarr's supported alignment engine on a copy, using the intended audio. A different cut usually needs a different subtitle file. Preserve the original until checked.
6. **Recover genuine gaps.** If good bitmap subtitles exist, try [Subtitle Edit OCR](https://github.com/SubtitleEdit/subtitleedit/blob/main/docs/features/ocr.md) with manual review. If no suitable track exists, local [Whisper](https://github.com/openai/whisper/blob/main/model-card.md) transcription for English or speech translation for other languages can draft one. Review names, silences, songs, overlaps and translations. Automatic dialogue transcription does not provide complete SDH descriptions. Never give an unchecked draft a verified badge.
7. **Revalidate when the file changes.** Store the file identity, runtime, cut, audio language, subtitle origin, last review and client test. Invalidate approval after a replacement, changed edit or caption revision. Account for episodes with different cuts or season numbering. A shared title ID is insufficient.

Use the [Jellyfin external file and version conventions](https://jellyfin.org/docs/general/server/media/shows/). For example, in a folder named `Harbor (2026)` use these filenames for a hypothetical film.

~~~text
Harbor (2026) - 2160p.mkv
Harbor (2026) - 2160p.en.srt
Harbor (2026) - 2160p.en.sdh.srt
Harbor (2026) - 2160p.en.forced.srt
Harbor (2026) - 1080p.mp4
Harbor (2026) - 1080p.en.srt
~~~

**Full English** contains the dialogue. **SDH** can add speaker identification and sound cues. **Forced** usually covers selected dialogue or signs. Never count a forced-only file as full coverage. Set each interested user's preferred subtitle language to English and [playback mode](https://typescript-sdk.jellyfin.org/variables/generated-client.SubtitlePlaybackMode.html) to Always. Check the actual selected track with both English and non-English audio. Verify previously remembered choices on the target player.

### A practical inspection command

~~~sh
ffprobe -v error -show_format -show_streams -of json "Harbor (2026) - 2160p.mkv"
~~~

Look for subtitle streams and each stream's language, title, default, forced and hearing-impaired flags. Sidecars are separate files, so probing the movie alone will miss them. Inspect their names and contents as well. A successful probe cannot establish the language's accuracy or prove sync. Review three dialogue points and a seek. My suggested acceptance target is within about half a second at all three points without worsening drift. Flag tough cases for full review.

## Picture, audio and client strategy

Aim for **Direct Play** when the client, display, audio chain and connection support it. A remux changes the container while preserving video. Audio conversion alone can also leave the original picture intact. Video transcoding re-encodes the picture. Burning subtitles into the image can force that expensive step. [Jellyfin's codec and HDR matrix](https://jellyfin.org/docs/general/clients/codec-support/) explains why two players can give different results for exactly the same file.

| Situation | Preferred path | Practical fallback |
|---|---|---|
| 4K HDR TV with compatible player | Original 2160p HEVC Main 10 and supported HDR format, compatible audio and full English | HDR10-compatible edition where available, or tested SDR conversion |
| 1440p monitor | Play a good 2160p original and scale locally if possible, or a native 1440p source | Test a 1440p encode only if bandwidth and the client justify it. A strong 1080p source can be the better option |
| Browser, mobile or constrained remote link | Original if supported, otherwise 1080p SDR H.264 8-bit, AAC stereo, external English text | Lower bitrate or resolution with an explicit label when the link cannot sustain 1080p |
| Lossless multichannel track on a basic TV | Preserve original audio and provide a compatible alternate track | Convert audio only when possible. Check speech clarity and sync after downmix |
| Animation with styled ASS or bitmap PGS | Native rendering on a tested player | Alternate SRT or burn in when visual meaning requires it and capacity permits |

**Ranking rule.** Check identity, correct edit, usable source, full English and device support first. Among passing files, prefer the best actual source with adequate bandwidth. Compare encode quality, grain, banding, motion, color, sound and dynamic range. A resolution label, file size or bitrate alone cannot establish quality. Avoid making 1440p a required intermediate copy. Do not upscale an older source and label it as new detail. For material only available below the stated floor, choose between excluding it and offering a clearly labeled exception.

**Browser matrix.** Start with Chrome on the desktop, then test Edge, Firefox, Safari, a phone and the least capable living-room device. Record browser and OS versions, display, audio path and route. Check MP4 and MKV, H.264 and HEVC, AAC and unsupported audio, HDR-to-SDR conversion, captions on and off and surround playback. Compare remux, audio-only conversion and full conversion of the same edition. Report unavailable devices as untested.

## Internet throughput

**Observed 29 December 2026, around 00:30 Eastern.** Windows desktop, Ryzen 7 9850X3D, RTX 4090, wired 2.5 Gbps Ethernet. Three HTTPS transfer rounds against Cloudflare used six parallel downloads (120 MB total per round) and four parallel uploads (32 MB total per round).

| Round | Download (Mbps) | Upload (Mbps) |
|---|---:|---:|
| 1 | 876.9 | 75.4 |
| 2 | 912.2 | 101.8 |
| 3 | 1,062.3 | 108.4 |

A separate 20-second synthetic check sent and received four 3 MB transfers every two seconds (48 Mbps in each direction). All ten rounds finished within their deadlines. No provider, viewer device, video decoding or conversion was involved. At 70% of the lowest upload result, a provisional 52.8 Mbps budget fits four 12 Mbps relays on average. Four 40 Mbps originals would need 160 Mbps outbound before overhead.

For direct delivery measure the provider-to-viewer path. For a home relay measure incoming and outgoing rates separately. The desktop receives the original bitrate and sends the output bitrate. A VPS relay would carry that traffic instead. Compare its egress and conversion costs only if measured home limits warrant it.

For home relays, divide 70% of sustained evening upload by the simultaneous remote viewers using the relay. This extends [Jellyfin's guidance for slower links](https://jellyfin.org/docs/general/administration/hardware-selection/) as a planning assumption. Leave room for bitrate peaks, protocol overhead and other household traffic.

| Sustained upload | 70% media budget | Each of 3 remote viewers | Planning implication |
|---|---:|---:|---|
| 20 Mbps | 14 Mbps | 4.7 Mbps | A strict high-quality 1080p floor for three people is doubtful |
| 50 Mbps | 35 Mbps | 11.7 Mbps | Test efficient 1080p versions and stagger demanding sessions |
| 100 Mbps | 70 Mbps | 23.3 Mbps | Three 40 Mbps originals exceed capacity. One 40 and two 10 Mbps streams fit on average |
| 300 Mbps | 210 Mbps | 70 Mbps | Several high-quality streams are plausible if routes and devices cooperate |
| 1,000 Mbps | 700 Mbps | 233.3 Mbps | Check home network, destination, disk throughput and conversions next |

Three relayed 40 Mbps originals call for about **172 Mbps measured upload** at this budget. Test peak scenes before committing. Each 40 Mbps stream uses approximately 18 GB per hour of outbound traffic.

## Test operations and recovery

| Scenario | Expected outcome |
|---|---|
| Misleading HTTP 200, truncated media, expired access before startup or wrong audio | Skip unusable options within the startup deadline. Count a start only after playback advances. |
| Expiry after a long pause or seek, rate limiting or dropped connection after the first frame | Renew access or reconnect within a retry budget. Check advancement at the intended time, same edition, audio and English cues. Count any interruption. Repeat without a backup and with a different cut that must be rejected. |
| Direct delivery in another household | Test byte ranges, cross-origin access to manifests, segments and captions, concurrent sessions, link reuse and revocation. [TorBox recommends one device per link](https://support.torbox.app/en/articles/15315517-why-are-my-download-links-not-working). Inspect actual expiry and renewal after idle time. Confirm no account secret reaches the browser. |
| Throughput drops mid-scene | Measure buffer depth, time to first frame, stalls and quality switches on the same edition. Compare progressive playback with aligned adaptive renditions. Verify no shift in dialogue or cues. |
| Multiple viewers request the same missing edition, close the page or restart the service | One retrieval survives navigation and restart. Each requester can see its state. A timeout becomes Failed. A stale Ready result triggers a fresh check. |
| Conversion interrupted, disk nearly full or desktop restarted | Release resources, reclaim only owned temporary files, preserve progress and prevent a late result from replacing the active session. Verify account restoration and revocation. |

Check periodic playback and a seek with a known short sample. A healthy API can still serve no playable media. Drill cold boot and restore accounts, progress, captions and settings from an independent encrypted backup. Exclude temporary video. If testing Jellyfin separately, verify media mounts before cleanup and follow its [monitoring](https://jellyfin.org/docs/general/networking/monitoring/) and [backup guidance](https://jellyfin.org/docs/general/administration/backup-and-restore/).

## Rollout and acceptance tests

1. **Local controls.** Use generated clips for playback and conversion failures in CI. Test missing, forced-only, offset and drifting captions. Confirm profile isolation, cross-browser resume and redaction of URLs, credentials and viewing history.
2. **One remote title.** Follow the [implementation order](ROADMAP.md#playback-implementation-order). Check the same edition over direct and relayed delivery. Compare a private Stremio Server with Rust supervising FFmpeg only if it simplifies compatibility or recovery without compromising viewer isolation.
3. **Sustained load.** Repeat over three evenings from a second household. Test one and then four simultaneous full sessions, including mixed routes, bitrate peaks, a weak connection and gaming on the desktop. Record GPU, CPU, upload, download, temporary bytes, startup and interruption metrics. Test whether one slow session affects others.
4. **Provider comparison and pilot.** Run the paired trial. Invite one household after authentication and revocation work. Have them search, prepare, play, seek, resume and report a failure by support ID without operator help. Track interventions and interruptions for a month. Review the evidence before adding services, longer caching or hardware.

For an optional local GPU test, run `node desktop-test.mjs <path-to-ffmpeg>` with a compatible NVIDIA GPU and FFmpeg build. The [experiment](desktop-test.mjs) generates temporary synthetic media, checks loopback range reads and compares conversion with and without burned-in captions. Keep raw machine reports outside the checkout.
