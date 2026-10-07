# Release and open-beta checklist

Use this checklist for MusicViz 1.8.3. Repository automation can prepare and verify files, but browser-store signing, website deployment, GitHub pinning, and community posts require the maintainer's accounts.

## Automated release gate

```bash
npm ci
npm run verify
```

Do not publish if lint, TypeScript, tests, build, smoke validation, or checksum verification fails.

## v1.8.3 — advertisement handling (7 October 2026)

- [x] Reproduce with a real end-to-end run: packaged extension loaded in Chromium, real YouTube Music playback, storage read back from the service worker.
- [x] Fix the content script and cover it with a contract test (`isAdvertisementActive`) plus smoke assertions.
- [x] `npm ci`, ESLint, strict TypeScript, 16 tests, build, MV3 smoke and checksum verification pass.
- [x] Re-run the end-to-end test against the fixed build and confirm the stored duration matches the song, not the ad.
- [ ] Manual clean-profile check on Opera GX and Chrome with the released ZIP.

## GitHub release — v1.8.2 (published 7 October 2026)

- [ ] Push `main` and the annotated `v1.8.2` tag.
- [ ] Create a `v1.8.2` GitHub release from that tag.
- [ ] Upload `dist/musicviz-extension.zip`.
- [ ] Upload `dist/musicviz-extension.zip.sha256`.
- [ ] Copy the SHA-256 value into the release notes.
- [ ] Link the privacy policy and known limitations.
- [ ] Mark the release as a pre-release while installation still requires Developer mode.
- [ ] Pin the release or its announcement where GitHub provides that control.

## Browser stores

- [ ] Confirm the hosted privacy-policy URL returns HTTP 200.
- [ ] Submit the exact tested ZIP to Opera Add-ons.
- [ ] Submit to the Chrome Web Store and/or Microsoft Edge Add-ons when the listing assets and privacy URL are ready.
- [ ] Do not describe a local CRX as equivalent to a store-signed install. Signing and trusted updates belong to the store.
- [ ] Confirm the listing explains `storage`, `alarms`, the three host permissions, and the MusicBrainz-only header rule.
- [ ] Retest the store-provided build after signing.

## Manual browser checks

Run on at least one clean Opera/Opera GX profile and one Chrome or Edge profile:

- [ ] Fresh install and permission review.
- [ ] Play, pause, background timing, track change, early skip, Next-button skip, and natural completion.
- [ ] Real `PL…` playlist scan and recommendation exclusion.
- [ ] Previous, play/pause, and next controls without the broad `tabs` permission.
- [ ] MusicBrainz enrichment and Deezer fallback.
- [ ] JSON export/import and oversize-import rejection.
- [ ] Storage budget meter and privacy-policy link.
- [ ] Dashboard at 800×600, 1020 px, 720 px, and 320 px without horizontal overflow.

## Suggested first Reddit positioning

Use an honest beta framing rather than a polished-store claim:

> Open-source, local-first YouTube Music analytics for Chromium. The beta is currently sideloaded from a checksum-verified GitHub release, and I am looking for testers before wider store distribution.

Recommended first communities: `r/youtubemusic`, `r/DataHoarder`, `r/selfhosted`, and `r/SideProject`. Clearly disclose Developer mode, local storage, optional title/artist metadata lookups, and the possibility that a future YouTube Music DOM change may require an update.
