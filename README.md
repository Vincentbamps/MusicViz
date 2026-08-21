# MusicViz

[![Build and test](https://github.com/Vincentbamps/MusicViz/actions/workflows/build.yml/badge.svg)](https://github.com/Vincentbamps/MusicViz/actions/workflows/build.yml)

A privacy-first Manifest V3 extension that turns YouTube Music listening into a live, local analytics dashboard.

Built and maintained by [Vincent Bamps](https://github.com/Vincentbamps). MusicViz is independent and is not affiliated with YouTube or Google.

> **Distribution status:** MusicViz 1.8.1 is an open Chromium beta. Browser-store review is in progress; GitHub installation currently requires Developer mode. See [Known limitations](./KNOWN_LIMITATIONS.md).

## Highlights

- Local play, listening-time, skip, completion, and daily-history tracking
- Background-safe sessions when YouTube Music is hidden or minimized
- Live **Playing now** panel with previous, play/pause, and next controls
- Newest-first listening history with search, ordering, CSV export, and track details
- Real-playlist insights with familiarity, top artists, clickable genre filters, plays, time, and skips
- Rate-limited MusicBrainz metadata, Deezer fallback, and saved manual corrections
- Settings for privacy, retention, storage budget, JSON backup, appearance, and safe reset
- Automated analytics unit tests, YouTube Music DOM contract tests, linting, and release smoke checks

All analytics stay in `chrome.storage.local`. Optional genre enrichment sends only a normalized song title and artist to MusicBrainz or Deezer.

## Install the GitHub beta

MusicViz is not yet available in the Chrome Web Store or Microsoft Edge Add-ons. Until a store signs the package, treat the GitHub ZIP as a transparent beta build.

1. Open the [latest release](../../releases/latest).
2. Download both `musicviz-extension.zip` and `musicviz-extension.zip.sha256`.
3. Verify the archive before extracting it.

   macOS or Linux:

   ```bash
   shasum -a 256 -c musicviz-extension.zip.sha256
   ```

   Windows PowerShell:

   ```powershell
   $expected = (Get-Content .\musicviz-extension.zip.sha256).Split()[0].ToLower()
   $actual = (Get-FileHash .\musicviz-extension.zip -Algorithm SHA256).Hash.ToLower()
   if ($actual -ne $expected) { throw "MusicViz checksum mismatch" } else { "MusicViz checksum verified" }
   ```

4. Extract `musicviz-extension.zip`.
5. Open `chrome://extensions`, `edge://extensions`, `brave://extensions`, or `opera://extensions`.
6. Enable **Developer mode**.
7. Select **Load unpacked** and choose the extracted folder containing `manifest.json`.
8. Reload open YouTube Music tabs, play a song, and open MusicViz from the browser toolbar.

Developer mode and **Load unpacked** are expected for this beta. A signed store install can only be issued after the relevant browser store reviews the submitted package.

## Build and verify from source

Tested release builds use Node.js 20.20.2 and npm 10.8.2.

```bash
npm ci
npm run verify
```

`npm run verify` runs linting, strict TypeScript, analytics tests, DOM contract tests, the production build, packaging, and release smoke checks.

Build outputs:

```text
dist/extension/                        Unpacked extension
dist/musicviz-extension.zip            Release archive
dist/musicviz-extension.zip.sha256     SHA-256 checksum
dist/index.html                        Standalone demo dashboard
```

Verify an existing local package again with:

```bash
npm run verify:checksum
```

## Main features

- **Overview:** live session, KPIs, activity, genres, top artists, and listening history
- **Playlist Insights:** playlist-only time, skips, familiarity, leading genre, and top artists
- **Track details:** sessions, completion, skips, history, genre source, and manual corrections
- **Settings:** tracking behavior, thresholds, metadata providers, appearance, storage, backup, and reset

Playlist Insights accepts actual `PL…` playlists only. Radios, mixes, albums, queues, and recommendation rows are excluded. Listening history defaults to **Newest first**, so the oldest records appear on the final pages.

## Privacy and permissions

Read the hosted [MusicViz Privacy Policy](https://musicviz.vbweb.be/privacy) or the versioned repository copy in [`PRIVACY.md`](./PRIVACY.md).

| Permission or host | Purpose |
| --- | --- |
| `storage` | Store analytics and settings locally |
| `alarms` | Keep background timing accurate |
| `declarativeNetRequestWithHostAccess` | Identify only MusicBrainz API requests with the required MusicViz User-Agent |
| `music.youtube.com` | Observe playback and playlists, find a matching YouTube Music tab, and send requested player controls |
| `musicbrainz.org` | Optional, rate-limited genre lookup |
| `api.deezer.com` | Optional fallback album-genre lookup |

MusicViz does not request the broad `tabs` permission. Matching `music.youtube.com` host access is sufficient for the narrowly filtered `chrome.tabs.query({ url })` call used by playback controls.

No listening totals, playlists, skips, completion values, or browser identifiers are sent to metadata providers. MusicViz contains no advertising, analytics SDK, crash telemetry, or behavioral telemetry.

## Tests and development

```bash
npm run dev               # Local demo dashboard
npm run lint              # ESLint for TypeScript, React, extension JS, scripts, and tests
npm run typecheck         # Strict TypeScript check
npm test                  # Analytics unit tests and YTM DOM contract tests
npm run build             # Production web build, extension ZIP, and SHA-256
npm run smoke             # Manifest, MV3, selectors, privacy, and package checks
npm run check             # Lint + typecheck + tests
npm run verify            # Full release gate
```

The test suite covers play commits, skip deduplication, completion, playlist attribution, import validation, storage-budget rejection, primary/fallback player selectors, real playlist parsing, and exclusion of radio/mix contexts.

## Support and scope

- Report problems through the structured [GitHub Issues](../../issues) templates.
- Read [`KNOWN_LIMITATIONS.md`](./KNOWN_LIMITATIONS.md) before reporting YouTube Music DOM, browser, storage, or metadata limitations.
- See [`UX_AUDIT.md`](./UX_AUDIT.md) for the responsive and accessibility matrix.
- Follow [`RELEASE_CHECKLIST.md`](./RELEASE_CHECKLIST.md) for GitHub, website, store, browser, and open-beta launch checks.
- Current support is intentionally limited to Chromium browsers: Chrome, Edge, Opera GX, Brave, and compatible Chromium forks.

## License

[MIT](./LICENSE)
