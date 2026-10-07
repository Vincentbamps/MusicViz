# Release and open-beta checklist

Use this checklist for MusicViz 1.8.2. Repository automation can prepare and verify files, but browser-store signing, website deployment, GitHub pinning, and community posts require the maintainer's accounts.

## Automated release gate

```bash
npm ci
npm run verify
```

Do not publish if lint, TypeScript, tests, build, smoke validation, or checksum verification fails.

## GitHub release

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
