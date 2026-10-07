# Changelog

## 1.8.3 — 2026-10-07

- Do not count advertisements as listening time. YouTube Music serves pre-roll and mid-roll ads from the same media element as the song, so the ad's 15-30 second duration was stored as the track duration and the ad's playback time was credited to the song. Ad playback is now detected from the player bar's own ad markers ("Sponsored" badge visible, metadata block hidden); tracking pauses, and the song is registered again with its real duration and position once the ad ends.
- Correct a track duration that was captured too short: while a track is still in its first twenty seconds, a materially longer duration re-registers the track so the session keeps the true length instead of the ad's.
- Found and fixed with a new end-to-end test that loads the packaged extension in Chromium, plays a real song on music.youtube.com, and reads `chrome.storage.local` back from the MV3 service worker.

## 1.8.2 — 2026-10-07

- Ship a player observer that follows the October 2026 YouTube Music player rewrite. Transport buttons are now class-only `yt-icon-button` elements (`ytmusic-player-bar .next-button`), and the previous ids are kept only as fallbacks.
- Support the modernized `ytmusic-player-controls` shell on the player page: separate `current-time` / `total-time` elements, hidden legacy play buttons, and the shared `#progress-bar` slider.
- Read the player byline from its current `yt-formatted-string.byline` elements (artist, album, year), keeping anchor-based bylines and `•`-separated subtitles as fallbacks.
- Read playlist-row artists from the new `div.flex-column` structure so collaborative artists are no longer truncated, and prefer the `m:ss` fixed column with the accessibility label ("2 minutes, 54 seconds") as the duration fallback.
- Stop counting rewind and fast-forward clicks (and progress-bar drags) as skips: deliberate seeks suppress the position-jump detector for four seconds.
- Fix the chart tooltip that vibrated next to the cursor while a chart animation was running: tooltips no longer animate or transition, never accept pointer events, and chart series animate once instead of replaying on every 30-second refresh.
- Keep chart series identity stable across refreshes so a hovered tooltip is not dragged along by re-animated geometry.
- Keep view counters out of the artist name when YouTube Music joins every byline value into one element ("ROSÉ & Bruno Mars • 2.7B views • 18M likes"), which previously produced polluted artists and broke genre lookups.
- Read the session playlist name from the queue header ("Playing from …") while watching from a playlist; the removed `#playlist-title` selector no longer exists.
- Add YouTube Music DOM contract tests for the new player bar, the modernized controls, hidden/disabled control handling, the combined byline, and the new playlist-row layout.
- Verified against the live site on 2026-10-07 in Chromium: player metadata, the class-based transport buttons, a real 200-song `PL…` playlist, next-button skip detection, and heartbeats while the tab was in the background.

## 1.8.1 — 2026-08-21

- Add unit tests for play commits, skips, completion, playlist attribution, and imports.
- Add YouTube Music player and playlist DOM contract tests plus a packaged-extension smoke gate.
- Add ESLint and run lint, typecheck, tests, build, and smoke validation in CI.
- Identify rate-limited MusicBrainz requests with a narrowly scoped Manifest V3 header rule.
- Remove the broad `tabs` permission and rely on existing `music.youtube.com` host access.
- Add a repository privacy policy and the hosted privacy-policy link.
- Add a local-storage budget meter, 75%/90% warnings, and a 9 MiB import ceiling.
- Generate a SHA-256 file for every packaged extension and document verification.
- Add structured issue templates and document store, browser, DOM, storage, and telemetry limitations.

## 1.8.0 — 2026-08-19

- Rank Overview top artists from most played to least played.
- Reuse the custom dashboard dropdown for listening-history order.
- Exclude radio, mixes, albums, and queue contexts from Playlist insights.
- Use a YouTube Music-style list/video icon for playlists.
- Add MusicViz JSON import alongside complete data export in Settings.
- Add persistent manual title, artist, and genre overrides for unrecognized tracks.
- Make donut slices and genre legend entries filter the dashboard.

## 1.7.0 — 2026-08-18

- Replace native range and genre selects with accessible custom dashboard menus.
- Make the playlist familiarity favorite track open its detail page.
- Hide popup scrollbars while keeping wheel, keyboard, and touch scrolling available.
- Clamp Playing now progress labels to the detected track duration.

## 1.6.0 — 2026-08-18

- Sort listening history newest-first with explicit order controls.
- Keep the oldest listening records on the final pagination pages.
- Add previous, play/pause, and next controls to Playing now.
- Route player commands safely to the audible YouTube Music tab.
- Improve MusicBrainz matching for localized credits and noisy video titles.
- Add retry/backoff plus Deezer album-genre fallback.
- Add bulk and per-track missing-genre retry controls.
- Add the Playing now panel with live session progress and metadata.

## 1.5.0 — 2026-08-17 (internal milestone)

- Rework session completion around explicit session counters and accumulated ratios.
- Add background-safe heartbeat accounting and natural-end handling.
- Expand YouTube Music selector fallbacks before the public 1.6.0 release.

## 1.4.0

- Add a dedicated Settings tab and data-reset danger zone.

## 1.3.0

- Complete the responsive and accessibility audit.
- Add full-dashboard mode.

## 1.0.0

- Initial Manifest V3 extension, local state machine, content observer, and analytics dashboard.
