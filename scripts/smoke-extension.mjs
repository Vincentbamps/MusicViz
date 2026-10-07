import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { access, readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, '..');
const sourceExtension = path.join(projectRoot, 'public/extension');
const builtExtension = path.join(projectRoot, 'dist/extension');
const archivePath = path.join(projectRoot, 'dist/musicviz-extension.zip');
const checksumPath = `${archivePath}.sha256`;

const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const exists = async (file) => access(file).then(() => true, () => false);
const relative = (file) => path.relative(projectRoot, file);

async function requireFiles(files) {
  for (const file of files) assert.equal(await exists(file), true, `Missing required file: ${relative(file)}`);
}

function assertJavaScriptSyntax(files) {
  for (const file of files) {
    const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    assert.equal(result.status, 0, `JavaScript syntax failed for ${relative(file)}\n${result.stderr}`);
  }
}

async function verifyChecksum() {
  const [archive, checksumFile] = await Promise.all([readFile(archivePath), readFile(checksumPath, 'utf8')]);
  const expected = checksumFile.trim().split(/\s+/)[0];
  const actual = createHash('sha256').update(archive).digest('hex');
  assert.match(expected, /^[a-f0-9]{64}$/);
  assert.equal(actual, expected, 'Release archive SHA-256 does not match its checksum file');
  return actual;
}

try {
  const [packageJson, sourceManifest, builtManifest] = await Promise.all([
    readJson(path.join(projectRoot, 'package.json')),
    readJson(path.join(sourceExtension, 'manifest.json')),
    readJson(path.join(builtExtension, 'manifest.json')),
  ]);

  assert.equal(sourceManifest.manifest_version, 3);
  assert.equal(sourceManifest.version, packageJson.version, 'Manifest and package versions must match');
  assert.deepEqual(builtManifest, sourceManifest, 'Built manifest differs from source manifest');
  assert.equal(sourceManifest.permissions.includes('tabs'), false, 'Broad tabs permission must not return');
  assert.equal(sourceManifest.permissions.includes('declarativeNetRequestWithHostAccess'), true);
  assert.equal(sourceManifest.host_permissions.includes('https://music.youtube.com/*'), true);

  const ruleset = sourceManifest.declarative_net_request?.rule_resources?.find(
    (item) => item.id === 'musicbrainz_client_identification' && item.enabled,
  );
  assert.ok(ruleset, 'Enabled MusicBrainz client-identification ruleset is missing');
  const userAgentRules = await readJson(path.join(sourceExtension, ruleset.path));
  const userAgentHeader = userAgentRules[0]?.action?.requestHeaders?.find(
    (header) => header.header.toLowerCase() === 'user-agent' && header.operation === 'set',
  );
  assert.equal(userAgentHeader?.value, `MusicViz/${packageJson.version} (https://github.com/Vincentbamps/MusicViz)`);
  assert.equal(userAgentRules[0]?.condition?.urlFilter, '||musicbrainz.org/ws/2/');
  assert.deepEqual(userAgentRules[0]?.condition?.resourceTypes, ['xmlhttprequest']);

  await requireFiles([
    path.join(sourceExtension, 'js/background.js'),
    path.join(sourceExtension, 'js/content.js'),
    path.join(sourceExtension, 'icons/icon16.png'),
    path.join(sourceExtension, 'icons/icon48.png'),
    path.join(sourceExtension, 'icons/icon128.png'),
    path.join(builtExtension, 'popup.html'),
    path.join(builtExtension, 'js/popup.js'),
    path.join(projectRoot, 'PRIVACY.md'),
    archivePath,
    checksumPath,
  ]);

  assertJavaScriptSyntax([
    path.join(sourceExtension, 'js/background.js'),
    path.join(sourceExtension, 'js/content.js'),
    path.join(projectRoot, 'scripts/build-extension.mjs'),
    path.join(projectRoot, 'scripts/verify-checksum.mjs'),
  ]);

  const [popupHtml, contentScript, privacyPolicy] = await Promise.all([
    readFile(path.join(builtExtension, 'popup.html'), 'utf8'),
    readFile(path.join(sourceExtension, 'js/content.js'), 'utf8'),
    readFile(path.join(projectRoot, 'PRIVACY.md'), 'utf8'),
  ]);
  const scriptTags = [...popupHtml.matchAll(/<script\b([^>]*)>/gi)];
  assert.ok(scriptTags.length > 0, 'Popup has no script entry');
  assert.equal(scriptTags.every((match) => /\bsrc\s*=/.test(match[1])), true, 'MV3 popup contains inline JavaScript');
  assert.match(contentScript, /ytmusic-player-bar/);
  assert.match(contentScript, /data-testid="context-item-info-title"/);
  assert.match(contentScript, /POLL_INTERVAL_MS/);
  assert.match(contentScript, /\^PL\[\\w-\]\+\$/);
  // October 2026 YouTube Music contract: the player page shell, the class-only
  // transport buttons, and the seek buttons that must never count as skips.
  assert.match(contentScript, /ytmusic-player-controls/);
  assert.match(contentScript, /ytmusic-player-bar \.next-button/);
  assert.match(contentScript, /ytmusic-player-bar \.previous-button/);
  assert.match(contentScript, /SEEK_SUPPRESSION_MS/);
  assert.match(contentScript, /yt-formatted-string\.byline/);
  // Advertisements must never be counted as listening time.
  assert.match(contentScript, /badge-style-type-ad-stark/);
  assert.match(contentScript, /isAdvertisementActive/);
  assert.match(privacyPolicy, /https:\/\/musicviz\.vbweb\.be\/privacy/);
  assert.match(privacyPolicy, /does \*\*not\*\* collect precise or approximate location data/i);

  const checksum = await verifyChecksum();
  console.log(`✓ MusicViz ${packageJson.version} smoke checks passed`);
  console.log('  Manifest, permissions, DNR identification, DOM fallbacks, privacy policy, MV3 popup, and SHA-256 are valid.');
  console.log(`  Archive SHA-256: ${checksum}`);
} catch (error) {
  console.error(`✗ MusicViz smoke check failed: ${error instanceof Error ? error.stack : String(error)}`);
  process.exitCode = 1;
}
