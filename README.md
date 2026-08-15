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

