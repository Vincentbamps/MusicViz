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

