# MusicViz Privacy Policy

**Effective date:** August 21, 2026  
**Applies to:** MusicViz 1.8.1 and later

MusicViz is a local-first browser extension that provides listening analytics for YouTube Music. This policy explains what MusicViz processes, where it is stored, when limited information is sent to metadata providers, and which controls are available to users.

## 1. Data processed by MusicViz

While a user listens on `music.youtube.com`, MusicViz may process:

- Track title, artist, album, duration, and artwork URL;
- Playback position and whether playback is active or paused;
- Play counts, listening time, skips, and completion percentages;
- First-played and last-played timestamps;
- Daily listening aggregates;
- Real playlist identifiers, titles, URLs, loaded track lists, and playlist-specific analytics;
- Estimated or manually entered genre metadata;
- MusicViz preferences and settings.

MusicViz does **not** collect precise or approximate location data, account passwords, payment information, private messages, form contents, or general browsing history.

## 2. Local storage and retention

Listening history, playlist analytics, preferences, settings, and manual metadata overrides are stored locally in the user's browser through `chrome.storage.local`. MusicViz does not operate a remote analytics server and does not upload the user's complete listening history.

Daily records are retained according to the user's selected retention setting, from 30 to 365 days. Track-level aggregate statistics remain available until the user resets MusicViz data or removes the extension. MusicViz shows the approximate use of the browser's local extension-storage budget in Settings and warns as that budget becomes full.

## 3. Optional metadata enrichment

When online genre enrichment is enabled, MusicViz sends only a normalized track title and artist name to MusicBrainz. If MusicBrainz does not provide a usable genre, the same normalized title and artist may be sent to the Deezer API to retrieve an album genre.

MusicViz does not send listening time, skip counts, completion data, playlists, MusicViz settings, browser identifiers, or complete listening history to MusicBrainz or Deezer.

MusicBrainz and Deezer receive the network information normally required to process an internet request, such as the user's IP address, and process requests under their own privacy policies. Genre enrichment can be disabled at any time in MusicViz Settings.

MusicViz identifies MusicBrainz requests with the application name, version, and public project URL, and rate-limits those requests to respect the MusicBrainz API requirements.

## 4. Artwork

MusicViz can display artwork URLs already supplied by YouTube Music. Loading these images may request the image from YouTube or Google image infrastructure. Artwork loading can be disabled in MusicViz Settings.

## 5. Browser permissions

MusicViz uses the following permissions and host access:

- `storage`: store analytics and settings locally;
- `alarms`: keep active-session timing accurate when background pages are throttled;
- `declarativeNetRequestWithHostAccess`: add the identifying MusicViz User-Agent required by MusicBrainz, only on MusicBrainz API requests;
- `music.youtube.com` host access: observe the YouTube Music player and real playlist pages, locate a matching YouTube Music tab, and deliver user-initiated previous, play/pause, and next commands;
- `musicbrainz.org` host access: optional public genre lookup;
- `api.deezer.com` host access: optional fallback album-genre lookup.

MusicViz does not request the broad `tabs` permission and does not collect or store general browsing history.

## 6. Data sharing, sale, advertising, and telemetry

MusicViz does not sell personal data. MusicViz does not contain advertising, analytics SDKs, tracking pixels, crash telemetry, or behavioral telemetry. Data is not shared with third parties except for the limited, optional metadata requests described above.

Because MusicViz does not transmit crash reports automatically, users may voluntarily report problems through the public GitHub Issues page. Users should remove personal listening details from screenshots or logs before posting them publicly.

## 7. User controls

Users can:

- Disable listening tracking;
- Disable background tracking;
- Disable playlist attribution;
- Disable online genre enrichment;
- Disable artwork loading;
- Choose daily-data retention;
- Export all MusicViz data as JSON;
- Import a MusicViz JSON backup;
- Manually override track title, artist, and genre;
- Reset all listening and playlist data from the red **Reset listening data** section.

Resetting data removes stored tracks, sessions, playlists, daily aggregates, and listening preferences while retaining configuration settings. Removing the extension removes its browser-managed local storage according to the browser's extension-data behavior.

## 8. Security

MusicViz minimizes data transmission by performing analytics locally. It does not require a MusicViz account, authentication token, or API key. Only HTTPS endpoints are used for optional metadata requests.

No local browser extension can guarantee absolute security. Users should keep their browser updated and install MusicViz only from its official browser-store listing or the verified release files published by the MusicViz GitHub repository.

## 9. Children

MusicViz is not designed to collect personal information from children and does not operate a user-registration service.

## 10. Changes to this policy

Material changes to this policy will be documented with a new extension version and reflected in the public source repository. The effective date at the top of this page will be updated.

## 11. Contact and support

- Privacy policy: <https://musicviz.vbweb.be/privacy>
- Support and privacy questions: <https://github.com/Vincentbamps/MusicViz/issues>
- Source code: <https://github.com/Vincentbamps/MusicViz>
