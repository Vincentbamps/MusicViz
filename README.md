# MusicViz

A privacy-first Manifest V3 extension that tracks YouTube Music listening and turns it into a live React analytics dashboard.

Built and maintained by [Vincent Bamps](https://github.com/Vincentbamps).

## Highlights

- Local play, listening-time, skip, completion, and daily-history tracking
- Background-safe sessions when YouTube Music is hidden or minimized
- Live **Playing now** panel with previous, play/pause, and next controls
- Newest-first listening history with search, ordering, CSV export, and track details
- Playlist insights with familiarity, top artists, genre mix, plays, time, and skips
- MusicBrainz metadata with normalized credits, retries, and Deezer genre fallback
- Real YouTube Music artwork, individual song pages, dark/light themes, and full-tab mode
- Dedicated Settings page with privacy controls, backups, retention, and safe data reset

All analytics stay in `chrome.storage.local`. Optional genre enrichment sends only a normalized song title and artist to MusicBrainz or Deezer.

## Install

### Use the packaged extension

1. Go to the [Releases](../../releases) section of this repository.
2. Download and unzip `musicviz-extension.zip` from the latest release assets.
3. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`, `opera://extensions`).
4. Enable **Developer mode** (toggle in the top-right corner).
5. Select **Load unpacked** and choose the extracted `extension` folder.
6. Reload any open YouTube Music tab.
7. Play music and open MusicViz from your browser toolbar.

### Build from source

```bash
npm ci
npm run typecheck
npm run build
```

Build outputs:

```text
dist/extension/               Unpacked extension
dist/musicviz-extension.zip   Release archive
dist/index.html               Standalone demo dashboard
```

## Main features

- **Overview:** live session, KPIs, activity, genres, top artists, and listening history
- **Playlist insights:** playlist-only time, skips, familiarity, leading genre, and top artists
- **Track details:** sessions, completion, skips, history, genre source, and retry controls
- **Settings:** tracking behavior, thresholds, metadata providers, appearance, refresh, backup, and reset

Listening history defaults to **Newest first**, so the oldest tracks appear on the final pages.

## Privacy and permissions

| Permission | Purpose |
| --- | --- |
| `storage` | Store analytics and settings locally |
| `tabs` | Find the YouTube Music tab and send playback controls |
| `alarms` | Keep background timing accurate |
| `music.youtube.com` | Observe playback and playlist pages |
| `musicbrainz.org` | Optional genre lookup |
| `api.deezer.com` | Optional fallback album genre |

No listening totals, playlists, skips, or browser identifiers are sent to metadata providers.

## Development

```bash
npm run dev         # Local demo
npm run typecheck   # Strict TypeScript check
npm run build       # Production build and extension ZIP
npm run package     # Repackage an existing web build
```

See [`UX_AUDIT.md`](./UX_AUDIT.md) for the responsive and accessibility test matrix.

## Discord server

A companion Discord bot lives in [`discord-bot/`](./discord-bot/). A single `/setup` command provisions a full MusicViz-themed community server — roles in the dashboard palette, categories and channels, permission overwrites, and onboarding posts. See its [README](./discord-bot/README.md).

## License

[MIT](./LICENSE)
