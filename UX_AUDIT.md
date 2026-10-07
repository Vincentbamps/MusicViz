# MusicViz UI/UX audit — v1.8.2

Initial audit: 2026-08-17  
Production-hardening update: 2026-08-21

## References reviewed

- [WCAG 2.2 — Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html): content must reflow without two-dimensional scrolling at narrow equivalent widths.
- [WCAG 2.2 — Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html): pointer targets should be at least 24 × 24 CSS pixels, subject to documented exceptions.
- [WCAG 2.2 — Contrast (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html): normal text requires 4.5:1 contrast.
- [WCAG 2.2 — Focus Not Obscured](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html): keyboard focus must remain visible.
- [Chrome `action` API](https://developer.chrome.com/docs/extensions/reference/api/action): action popups are constrained to 25×25–800×600 pixels.
- [Nielsen Norman Group — Data Tables: Four Major User Tasks](https://www.nngroup.com/articles/data-tables/): tables should support finding, comparing, opening, and acting on records; important identifiers should come first and filters/sorting must be discoverable.
- [Nielsen Norman Group — Clutter-Free Charts](https://www.nngroup.com/articles/clutter-charts/): remove chartjunk and avoid relying on color alone.
- [Nielsen Norman Group — Contrast in Charts](https://www.nngroup.com/articles/contrast-charts/): use titles, contrast, and annotations to establish hierarchy and communicate the takeaway.
- [Recharts accessibility guidance](https://github.com/recharts/recharts/wiki/Recharts-and-accessibility): use the accessibility layer and keyboard navigation without turning every point into a separate tab stop.

## Defects found and resolved

### Layout and responsive behavior

- Corrected the extension popup from 820 px to Chrome's supported 800 px maximum.
- Fixed a circular `max-width: 100vw` sizing rule that let Chrome's initially narrow popup viewport clamp the dashboard before auto-sizing. Popup-only selectors now advertise an intrinsic fixed 800 px width, while full-tab mode explicitly releases it.
- Added a one-click Full dashboard action for users who want the analytics canvas wider than Chrome permits an action popup.
- Verified `scrollWidth === clientWidth` at 1440, 800, 720, and 320 CSS-pixel viewports.
- Reworked the track table to hide secondary columns at narrow widths without horizontal scrolling.
- Fixed the top-artists chart overflowing its panel at the 800 px popup breakpoint.
- Fixed playlist-row chevrons wrapping onto a second row on 320 px layouts.
- Allowed long playlist titles to wrap on mobile rather than being irreversibly truncated.
- Added resilient min-width and text-ellipsis rules to track, artist, playlist, and navigation labels.

### Navigation and wayfinding

- Removed an inaccessible nested close action from the dynamic track tab.
- Added an independent, labeled, keyboard-accessible track-tab close button.
- Track details now return to the originating playlist when opened from a playlist, and to Overview when opened from history.
- Overview-only range and genre filters are replaced by a clear contextual section label in Playlist and Track views, eliminating controls that appeared global but did not affect those views.
- Added `aria-current` to active navigation sections.

### Tables and search

- Added a real table caption, column scopes, and `aria-sort` state.
- Enlarged sortable header controls to valid pointer targets.
- Replaced focusable table rows with explicit, labeled track-open buttons while retaining whole-row pointer behavior.
- Added a persistent accessible label to search, plus a keyboard-accessible clear-search button.
- Added polite live announcements for result counts, refresh completion, and CSV export.
- CSV download URLs are now revoked after dispatch rather than synchronously, avoiding intermittent cancelled downloads.

### Accessibility and visual clarity

- Raised dark- and light-theme muted text contrast; both themes pass automated WCAG AA contrast checks.
- Increased microcopy, metadata, table, and legend sizes.
- Added a 3 px high-contrast `:focus-visible` treatment.
- Ensured every interactive control has a discernible accessible name, including icon-only install/export/status controls.
- Ensured all visible interactive targets meet or exceed 24 × 24 CSS pixels.
- Added chart accessibility layers, semantic labels, legends, and screen-reader summaries.
- Preserved non-color values for completion, skips, chart series, genres, and recording status.
- Preserved reduced-motion behavior.

### Settings and destructive actions

- Replaced the popup theme toggle with a labeled gear button that opens a dedicated full-width Settings tab.
- Added functional controls for appearance, tracking, background behavior, playlist attribution, skip thresholds, heartbeat frequency, API enrichment, artwork, retention, refresh cadence, and defaults.
- Added a complete JSON backup action before destructive controls.
- Placed Reset listening data at the bottom in a two-pixel red danger frame with an explicit second confirmation; reset preserves settings while deleting analytics.
- Verified the settings layout, target sizes, focus behavior, contrast, persistence, dependent disabled states, and zero horizontal overflow at 1440, 800, and 320 px.

### State and edge cases

- Tested empty history and empty playlist states.
- Tested live search, clear search, sorting, pagination, theme switching, track open/close, playlist-to-track back navigation, and contextual filters.
- Verified no console or page errors in every tested view.
- Existing session-based completion, hidden-tab tracking, API genre enrichment, and suggestion exclusion were retained.

### v1.8.3 advertisement handling

- An end-to-end test (packaged extension loaded in Chromium, real song playing on music.youtube.com, `chrome.storage.local` read from the MV3 service worker) revealed that advertisements were being counted: a 15-second pre-roll produced a stored track duration of 15 seconds and credited its playback time to the song.
- Advertisements are now detected from YouTube Music's player-bar markers and are not tracked; the song is registered again with its real duration once the ad ends.
- Covered by a contract test and by smoke assertions on the packaged content script.

### v1.8.2 chart hover and player-contract fixes

- Recharts tooltips keep a constant style identity, never animate, never transition, and ignore pointer events, which removed the vibration that appeared next to the cursor while a chart entrance animation was running.
- Chart entrance animations run once per mount instead of replaying on every refresh, so an animated series can no longer drag the hovered tooltip along.
- The tooltip stability rules are documented in `src/index.css` next to the `.recharts-*` overrides.
- Chart tooltip stability was measured in Chromium: the published 1.8.1 tooltip kept sliding for 21 frames and another 103 px after the pointer had already stopped (a 400 ms transform transition), while 1.8.2 stops on the frame the pointer stops.
- Playlist rows and the player bar were re-verified against the live YouTube Music DOM on 2026-10-07 (real playlist, real playback, real next-button skip) and are covered by contract tests.

### v1.8.1 production hardening

- Split the complete Settings view and shared settings types out of the main application module.
- Added a visible local-storage budget meter with warnings at 75% and 90%.
- Added a Settings link to the hosted privacy policy.
- Added Node unit tests for play commits, skip deduplication, completion, playlist attribution, imports, and import-size limits.
- Added JSDOM contract tests for primary and fallback YouTube Music player selectors, real playlist rows, artwork, durations, and non-`PL…` rejection.
- Added ESLint, a Manifest V3 package smoke script, checksum validation, and a single `npm run verify` release gate.
- Removed the broad `tabs` permission while retaining narrowly filtered playback controls through `music.youtube.com` host access.

## Automated test matrix

| View | Width × height | Theme | Horizontal overflow | Axe violations | Console errors |
| --- | ---: | --- | ---: | ---: | ---: |
| Overview | 1440×900 | Dark | None | 0 | 0 |
| Overview | 800×600 | Dark | None | 0 | 0 |
| Overview | 720×800 | Dark | None | 0 | 0 |
| Overview | 320×800 | Dark | None | 0 | 0 |
| Overview | 800×600 | Light | None | 0 | 0 |
| Playlist list/detail | 800×600 | Dark | None | 0 | 0 |
| Playlist list/detail | 320×800 | Dark | None | 0 | 0 |
| Track detail | 800×600 | Dark | None | 0 | 0 |
| Track detail | 320×800 | Dark | None | 0 | 0 |
| Settings | 1440×900 | Dark | None | 0 | 0 |
| Settings | 800×700 | Dark | None | 0 | 0 |
| Settings | 320×800 | Dark | None | 0 | 0 |
| Empty profile | 800×600 | Dark | None | 0 | 0 |

The viewport/Axe matrix above was completed for the v1.8 dashboard before the v1.8.1 production-hardening pass; v1.8.1 keeps the same dashboard layouts and moves Settings into its own typed component. Automated accessibility checks used the complete Axe rule set plus WCAG 2 A/AA, WCAG 2.1 AA, and WCAG 2.2 AA tags. Automated testing cannot prove universal accessibility, but all machine-detectable violations in the tested dashboard states were resolved.

The v1.8.1 release gate additionally passed 10 analytics and DOM contract tests, strict TypeScript, ESLint, the production build, MV3 smoke validation, checksum verification, and an npm audit with zero known vulnerabilities.
