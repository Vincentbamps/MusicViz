# Known limitations

MusicViz 1.8.3 is an open-source Chromium beta. These limits are documented so testers and store reviewers can distinguish intentional behavior from defects.

## Advertisements

- MusicViz does not count advertising playback as listening time and does not store an ad's duration as a track duration; ads are detected from YouTube Music's own player-bar markers.

## Distribution

- MusicViz is not yet listed in the Chrome Web Store or Microsoft Edge Add-ons.
- GitHub releases therefore require Developer mode and **Load unpacked**. Verify the published SHA-256 file before installation.
- A signed store install cannot be produced by the source repository alone; each browser store must review and sign the submitted package.

## Browser support

- Chrome, Edge, Opera GX, Brave, and other current Chromium browsers are supported.
- Firefox is not currently supported. MusicViz uses Chromium Manifest V3 APIs and is tested against Chromium behavior.

## YouTube Music DOM changes

- YouTube Music does not expose a stable public playback analytics API. MusicViz observes the player and playlist DOM.
- Selector fallbacks, media events, polling, and versioned DOM contract tests reduce silent failures, but a future YouTube Music redesign can still require a MusicViz update.
- If plays, skips, completion, or playlist scans stop updating, open a bug report and include the browser version, MusicViz version, page type, and reproduction steps. Do not post private listening data unless it is necessary and intentionally shared.

## Local storage

- Chromium normally gives an extension about 10 MiB of `chrome.storage.local` space.
- MusicViz shows approximate usage in Settings and warns at 75% and 90%.
- Very large playlist collections, long artwork URLs, and years of aggregate track data can approach this budget. Export a backup before resetting old data.
- Imports larger than 9 MiB are rejected so a write does not fail halfway through.

## Metadata

- MusicBrainz and Deezer can have incomplete or ambiguous genre information.
- MusicViz rate-limits and identifies MusicBrainz requests, caches successful results, and allows manual title, artist, and genre corrections.
- Disabling online genre enrichment leaves listening analytics functional but may reduce genre coverage.

## Playlists

- Playlist Insights accepts real `PL…` playlist IDs only. Radios, mixes, albums, queues, and recommendations are intentionally excluded.
- YouTube Music virtualizes long playlists. Scrolling through a playlist lets MusicViz see more rows and improve snapshot coverage.

## Diagnostics and telemetry

- MusicViz contains no crash telemetry or behavioral telemetry.
- Failures are not uploaded automatically. Support depends on voluntary GitHub issue reports and the automated test suite included in this repository.

## Accounts and sync

- MusicViz has no account system, cloud sync, or remote analytics database.
- Use JSON export and import to move data between browser profiles or devices.
