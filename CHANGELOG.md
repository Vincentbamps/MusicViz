# Changelog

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
