import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { access, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZipArchive } from 'archiver';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, '..');
const distDirectory = path.join(projectRoot, 'dist');
const sourceHtml = path.join(distDirectory, 'index.html');
const extensionDirectory = path.join(distDirectory, 'extension');
const popupHtml = path.join(extensionDirectory, 'popup.html');
const popupScript = path.join(extensionDirectory, 'js', 'popup.js');
const zipPath = path.join(distDirectory, 'musicviz-extension.zip');
const checksumPath = `${zipPath}.sha256`;

async function exists(file) {
  try {
    await access(file, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: projectRoot, stdio: 'inherit', shell: process.platform === 'win32' });
    child.once('error', reject);
    child.once('exit', (code) => code === 0 ? resolve() : reject(new Error(`${command} exited with code ${code}`)));
  });
}

/**
 * `vite-plugin-singlefile` produces one portable web dashboard. MV3 extension
 * pages, however, forbid inline JavaScript (there is no legal `unsafe-inline`
 * escape hatch), so the packager extracts the already-bundled module to one
 * local popup.js file. CSS remains inline and no remote asset is loaded.
 */
function makeMv3Popup(singleFileHtml) {
  const popupSizing = `
<style data-musicviz-popup>
  html:not(.musicviz-full) { width: 800px; min-width: 800px; max-width: 800px; }
  html:not(.musicviz-full) body,
  html:not(.musicviz-full) #root { width: 800px; min-width: 800px; max-width: 800px; }
  html:not(.musicviz-full),
  html:not(.musicviz-full) body { height: 600px; min-height: 600px; margin: 0; }
  html.musicviz-full,
  html.musicviz-full body,
  html.musicviz-full #root { width: 100%; min-width: 0; max-width: none; }
  body { overflow-x: hidden; overflow-y: auto; scrollbar-width: none; -ms-overflow-style: none; }
  html::-webkit-scrollbar, body::-webkit-scrollbar { width: 0; height: 0; display: none; }
</style>`;
  let html = singleFileHtml.replace('</head>', `${popupSizing}\n</head>`);
  let bundledModule = '';

  html = html.replace(/<script\b([^>]*)\btype=["']module["']([^>]*)>([\s\S]*?)<\/script>/i, (_match, before, after, code) => {
    const attributes = `${before} ${after}`;
    // Ignore an unexpected external entry; Vite's singlefile plugin normally
    // leaves exactly one inline module here.
    if (/\bsrc\s*=/.test(attributes)) return _match;
    bundledModule = code;
    return '<script type="module" src="js/popup.js"></script>';
  });

  if (!bundledModule.trim()) {
    throw new Error('Could not find the inlined Vite module in dist/index.html.');
  }
  return { html, bundledModule };
}

async function createZip() {
  await rm(zipPath, { force: true });
  return new Promise((resolve, reject) => {
    const output = createWriteStream(zipPath);
    const archive = new ZipArchive({ zlib: { level: 9 } });
    output.on('close', () => resolve(archive.pointer()));
    output.on('error', reject);
    archive.on('warning', (error) => error.code === 'ENOENT' ? console.warn(error.message) : reject(error));
    archive.on('error', reject);
    archive.pipe(output);
    archive.directory(extensionDirectory, false);
    void archive.finalize();
  });
}

async function main() {
  if (!(await exists(sourceHtml))) {
    console.log('dist/index.html is missing; building the web dashboard first…');
    // Use the non-recursive web target rather than `npm run build`, which also
    // invokes this packager.
    await run('npm', ['run', 'build:web']);
  }

  await mkdir(path.dirname(popupScript), { recursive: true });
  const singleFileHtml = await readFile(sourceHtml, 'utf8');
  const { html, bundledModule } = makeMv3Popup(singleFileHtml);
  await writeFile(popupHtml, html, 'utf8');
  await writeFile(popupScript, bundledModule, 'utf8');
  const bytes = await createZip();
  const checksum = createHash('sha256').update(await readFile(zipPath)).digest('hex');
  await writeFile(checksumPath, `${checksum}  ${path.basename(zipPath)}\n`, 'utf8');

  console.log(`\n✓ MusicViz extension packaged (${(bytes / 1024).toFixed(1)} KiB)`);
  console.log(`  Unpacked: ${path.relative(projectRoot, extensionDirectory)}`);
  console.log(`  Archive:  ${path.relative(projectRoot, zipPath)}`);
  console.log(`  SHA-256:  ${path.relative(projectRoot, checksumPath)} (${checksum})`);
  console.log('\nInstall:');
  console.log('  1. Open chrome://extensions (or opera://extensions).');
  console.log('  2. Enable Developer mode.');
  console.log('  3. Choose “Load unpacked” and select dist/extension/.');
  console.log('     If your browser accepts zip installs, use dist/musicviz-extension.zip.\n');
}

main().catch((error) => {
  console.error('\nMusicViz packaging failed:', error);
  process.exitCode = 1;
});
