# Release and open-beta checklist

Use this checklist for MusicViz 1.8.2. Repository automation can prepare and verify files, but browser-store signing, website deployment, GitHub pinning, and community posts require the maintainer's accounts.

## Automated release gate

```bash
npm ci
npm run verify
```

Do not publish if lint, TypeScript, tests, build, smoke validation, or checksum verification fails.

## GitHub release

Release published on 7 October 2026: <https://github.com/Vincentbamps/MusicViz/releases/tag/v1.8.2>

- [x] Push `main` and the annotated `v1.8.2` tag. *(tag object `bb6b8af`, commit `700dd95`)*
- [x] Create a `v1.8.2` GitHub release from that tag.
- [x] Upload `musicviz-extension.zip`.
- [x] Upload `musicviz-extension.zip.sha256`.
- [x] Copy the SHA-256 value into the release notes. *(listed in the download table)*
- [x] Link the privacy policy and known limitations.
- [x] Release channel decided: published as a normal release so `releases/latest` resolves to v1.8.2, which is what the website download links rely on. Use `gh release edit v1.8.2 --prerelease` if it should be marked as a pre-release after all.
- [ ] Pin the release or its announcement where GitHub provides that control.

## Browser stores

- [x] Confirm the hosted privacy-policy URL returns HTTP 200. *(`https://musicviz.vbweb.be/privacy` returns 200)*
- [ ] Submit the exact tested ZIP to Opera Add-ons.
- [ ] Submit to the Chrome Web Store and/or Microsoft Edge Add-ons when the listing assets and privacy URL are ready.
- [ ] Do not describe a local CRX as equivalent to a store-signed install. Signing and trusted updates belong to the store.
- [ ] Confirm the listing explains `storage`, `alarms`, the three host permissions, and the MusicBrainz-only header rule.
- [ ] Retest the store-provided build after signing.

## Release verification performed (7 October 2026)

- [x] `npm ci`, ESLint, strict TypeScript, 15 tests, production build, MV3 smoke check and checksum verification passed in the release commit.
- [x] GitHub Actions on `700dd95` completed successfully.
- [x] The uploaded asset was downloaded again and its SHA-256 matched both the sidecar and the GitHub-reported digest (`ca420eb…`).
- [x] Every release URL used by the website returns HTTP 200.
- [x] The published v1.8.1 release was corrected to match its own instructions (see below).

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

## Historical corrections

The published v1.8.1 release originally shipped only `musicviz-extension-v1.8.1.zip` while its own README instructed users to download `musicviz-extension.zip` and `musicviz-extension.zip.sha256`, and its release body was truncated after the macOS/Linux verification command. On 7 October 2026 the correctly named ZIP and its checksum sidecar were added (identical bytes, SHA-256 `5fc9ebfa…`), the original file name was kept so existing links keep working, and the body was replaced with the complete notes. v1.8.1 is superseded by v1.8.2.
