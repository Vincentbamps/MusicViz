import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const archivePath = path.resolve(process.argv[2] || 'dist/musicviz-extension.zip');
const checksumPath = path.resolve(process.argv[3] || `${archivePath}.sha256`);

try {
  const [archive, checksumFile] = await Promise.all([
    readFile(archivePath),
    readFile(checksumPath, 'utf8'),
  ]);
  const expected = checksumFile.trim().split(/\s+/)[0]?.toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(expected || '')) {
    throw new Error(`Invalid SHA-256 file: ${checksumPath}`);
  }
  const actual = createHash('sha256').update(archive).digest('hex');
  if (actual !== expected) {
    throw new Error(`Checksum mismatch\nExpected: ${expected}\nActual:   ${actual}`);
  }
  console.log(`✓ SHA-256 verified: ${path.basename(archivePath)}`);
  console.log(`  ${actual}`);
} catch (error) {
  console.error(`✗ Checksum verification failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
