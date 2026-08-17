# MusicViz

A Manifest V3 browser extension that passively measures **YouTube Music** listening activity and turns it into a fast, local-first analytics dashboard. Listening aggregates stay in local browser storage; when a new song is first played, only its normalized title and artist are sent to MusicBrainz and, when needed, Deezer for genre metadata.

## Highlights

- Live player observation with a `MutationObserver` plus a two-second polling fallback
- Local `chrome.storage.local` analytics state; no account or analytics SDK
- MusicBrainz genre enrichment with normalized multilingual credits, retry/backoff, and a no-key Deezer album-genre fallback
- Hidden-tab/minimized-window accounting using media events, 30-second heartbeats, and an MV3 alarm fallback
- Sub-30-second session flushes, playlist-context attribution, play/skip detection, and 365-day daily history
- Live Playing now panel above Overview with artwork, session progress, playlist, genre source, time, skips, and working previous/play-pause/next controls
- Overview KPIs plus Recharts trend, genre, and artist visualizations
- Newest-first listening history by default, with oldest tracks on the final pages and an explicit history-order selector
- Sortable/searchable/paginated track ledger and filtered CSV export with no horizontal page/table scrolling
- Session-based completion ratios that update live and handle skips, natural endings, and same-song repeats
- A dedicated insight tab for every detected song
- Automatic playlist snapshots, top-artists lists, and familiarity/skip/listening insights after a playlist is opened
- Playlist-shelf isolation: YouTube Music recommendation and suggestion sections are never imported
- Native YouTube Music song thumbnails throughout history, playlist, and track-detail views
- Dark/light themes, WCAG-aware focus/contrast/labels, and a no-horizontal-scroll 800×600 popup layout
- One-click **Full dashboard** mode opens the same live analytics in a wide browser tab
- Dedicated full-page Settings tab with tracking, skip, privacy, appearance, retention, refresh, backup, and reset controls
- Axe-tested keyboard navigation, responsive tables, chart summaries, and 24 px minimum control targets
- Seeded, deterministic demo dashboard when run as a normal web page

## Build

Requirements: Node.js 20 or newer and npm.

```bash
npm install
npm run typecheck
npm run build
```

The detailed standards, remediation list, and viewport/accessibility test matrix are documented in [`UX_AUDIT.md`](./UX_AUDIT.md).

The build creates:

- `dist/index.html` — a self-contained single-file demo dashboard
- `dist/extension/` — the installable MV3 extension
- `dist/extension/popup.html` — popup markup and inlined styling
- `dist/extension/js/popup.js` — the one local dashboard module
- `dist/musicviz-extension.zip` — a compression-level-9 archive

### Why popup.js is a local file

`vite-plugin-singlefile` first bundles the complete dashboard into one `index.html`. Manifest V3 then requires extension JavaScript to come from a packaged, same-origin file and rejects inline scripts; `unsafe-inline` cannot be enabled for an MV3 extension page. The post-build packager therefore extracts the already-bundled module into one local `js/popup.js`. This is the standards-compliant equivalent of the requested single-file popup: there are no remote scripts, dynamic chunks, or CDN code assets. CSS stays inline in `popup.html`; the only optional runtime requests are metadata-only genre lookups to MusicBrainz and its Deezer fallback when a new track is encountered.

## Install in Chromium browsers

1. Run `npm install && npm run build`.
2. Open `chrome://extensions` (or `opera://extensions`, `edge://extensions`, or `brave://extensions`).
3. Enable **Developer mode**.
4. Click **Load unpacked** and choose `dist/extension/`.
   - Some Chromium distributions also accept dragging `dist/musicviz-extension.zip` onto the extensions page. If yours does not, unzip it first or use **Load unpacked**.
5. Open [https://music.youtube.com](https://music.youtube.com) and play music.
6. Click the MusicViz toolbar icon to open the live dashboard.

When developing, run `npm run build` again and press **Reload** on the extension card. Reload the already-open YouTube Music tab too, because content scripts from the previous extension context cannot reconnect after an extension reload.

## Dashboard behavior

### Overview

The global range and genre controls apply to all KPIs and charts. Newer records include per-track daily buckets, making range-and-genre combinations exact. Older compatible state is migrated defensively and shown using all-time fallback fields where needed.

### Background listening

Tracking is based on playback, not focus. Switching tabs, minimizing the window, or moving focus to another app does not end a session. Media `play`, `pause`, and `ended` events control the session; a 30-second content heartbeat and a repeating `chrome.alarms` tick account for elapsed time even when Chromium throttles hidden pages. A browser restart explicitly marks an old session inactive so offline/sleep time is never added.

### Genre enrichment and preferences

The first time a song is played, the worker removes localized YouTube Music credit/noise text such as `met`, `en`, official-video labels, and clean-edit labels, then tries multiple title/artist candidates in MusicBrainz. Transient 429/503 responses use throttled backoff. If MusicBrainz has no usable community genre, MusicViz searches Deezer and reads the matched album genre. Provider IDs, normalized genres, confidence, lookup version, and status are cached locally. Errors can retry after ten minutes, misses can refresh later, and Settings includes **Retry missing genres** for existing records. If both providers lack metadata, the local heuristic remains as a fallback. Preference scores weight listened minutes and completed plays, subtract a small skip penalty, and are stored under `preferences`. Playlist leading genre uses the songs actually identified and shows API coverage rather than pretending unknown tracks are classified.

### Playlist insights

Open any URL with a YouTube Music `list` parameter. The content script records currently materialized rows from the page's primary `ytmusic-playlist-shelf-renderer` only. Separate Suggestions, recommendation shelves, carousels, the queue, and automix content are excluded; results are also capped to the song count declared in the playlist header. YouTube Music virtualizes long lists, so scrolling through a long playlist lets MusicViz incrementally improve its snapshot. While that playlist plays, session time, plays, and skips are attributed to its own `byTrack` ledger. If YTM begins recommendations while retaining the old list URL, a complete snapshot is used to reject those songs from playlist analytics. Select **Playlist insights** for familiarity, listening time, skip rate, dominant genre, and song-by-song data.

### Skip measurement

A session receives at most one skip. MusicViz reports one when (1) the player changes songs before 30 seconds, (2) the YouTube Music **Next** button is clicked before the final five seconds, or (3) playback position drops by more than 15 seconds between observations, with a three-second cooldown. A normal position reset in the final five seconds is treated as a natural completion, not a skip. The service worker deduplicates overlapping signals with a per-session `skipCounted` flag.

### Completion tracking

Completion is no longer inferred from `listenTime ÷ ((plays + skips) × duration)`. Every session is registered when it starts and owns a live 0–1 completion ratio based on the greater of credited listening time and the highest observed media position. Only positive ratio deltas are accumulated, so heartbeats and alarms cannot double count. Natural `ended` events force 100%, reaching 90% increments `completedSessions`, skips preserve the percentage actually reached, and a same-track replay creates a fresh session. Daily and playlist `byTrack` ledgers store `sessions` and `completionTotal`, making filtered averages mathematically stable while a track is still playing.

### Individual track tabs

Click a history row or a playlist song. MusicViz opens a track tab with minutes listened, non-skipped plays, skips, session-based average completion, 90%-completion count, a 30-day chart, first/last played dates, and an automatic behavioral read. Playlist songs that have not been heard yet get a zero-state detail tab.

## Settings

The gear button replaces the old theme toggle and opens `popup.html?mode=settings` in a full browser tab. Settings are stored inside the existing `musicviz_data` object and update open YouTube Music/dashboard tabs immediately.

Available controls include the master tracking switch, hidden-tab tracking, playlist attribution, skip detection, early-skip/position-jump/natural-end thresholds, heartbeat interval, MusicBrainz/Deezer enrichment and missing-genre retries, YouTube Music artwork, theme/system theme, animations, compact rows, album details, retention, default range, refresh speed, complete JSON backup, and a two-step red-framed data reset. Resetting removes listening and playlist analytics while preserving the configuration choices in the Settings panel itself.

## Privacy and permissions

| Permission | Why it is needed |
| --- | --- |
| `storage` | Persists the single `musicviz_data` object locally. |
| `tabs` | Supports extension tab awareness and future-safe Chromium behavior. |
| `alarms` | Keeps active-session time accurate when a background page's JavaScript timer is throttled. |
| `https://music.youtube.com/*` | Lets the content observer run only on YouTube Music. |
| `https://musicbrainz.org/*` | Looks up community artist and release genre metadata. |
| `https://api.deezer.com/*` | Falls back to a matched album genre when MusicBrainz has no usable genre. |

Listening events, timestamps, playlist snapshots, preferences, and aggregates remain in `chrome.storage.local`. For optional genre enrichment, MusicViz sends a normalized song title and artist to MusicBrainz and, only when needed, Deezer, then stores the returned public metadata locally. It does not send listening time, play/skip totals, playlist contents, browser identifiers, or credentials. Removing the extension removes its browser-profile data.

## Data model

The canonical key is `musicviz_data`:

```text
tracks[trackId]       Per-song metadata and all-time aggregates
daily[YYYY-MM-DD]     Daily totals plus per-track buckets
playlists[id]         Playlist snapshots plus playlist-specific time/plays/skips
preferences           Stored genre scores, leading genre, and API coverage
currentSession        Active track, playlist context, timing, skip, and playback state
lastUpdated           Last successful state write
totalPlays            All-time completed plays
totalListenTime       All-time listened seconds
totalSkips            All-time skips
```

Track IDs are stable base-36 hashes of `lowercase(title) + "|||" + lowercase(artist)`. Genre comes from MusicBrainz community metadata or a Deezer album-genre fallback when available, with a local title/artist/album heuristic as the final offline/no-match fallback.

## Project structure

```text
public/extension/
  manifest.json
  js/background.js
  js/content.js
  icons/icon16.png
  icons/icon48.png
  icons/icon128.png
src/
  App.tsx
  main.tsx
  index.css
scripts/build-extension.mjs
vite.config.ts
```

## Useful scripts

```bash
npm run dev         # demo dashboard at a local Vite URL
npm run typecheck   # strict TypeScript check
npm run build:web   # single-file web dashboard only
npm run build       # web build + MV3 popup + zip
npm run package     # repackage an existing dist/index.html
```
