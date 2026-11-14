import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPortableScript } from './portable-script.mjs';
import { createPortableZip } from './create-portable-zip.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('buildPortableScript generates NSIS script with AppContainer ACL and portable data dir redirect', () => {
  const script = buildPortableScript({
    appDir: 'C:/test/app',
    outFile: 'C:/test/Win-Box.Portable.1.0.0.exe',
    version: '1.0.0',
    icon: 'C:/test/icon.ico',
  });

  assert.ok(script.includes('!define PRODUCT_NAME "Win-Box"'));
  assert.ok(script.includes('!define PRODUCT_VERSION "1.0.0"'));
  assert.ok(script.includes('PORTABLE_EXECUTABLE_DIR'));
  assert.ok(script.includes('*S-1-15-2-1:(OI)(CI)(RX)'));
  assert.ok(script.includes('InitPluginsDir'));
  assert.ok(script.includes('$PLUGINSDIR\\app\\Win-Box.exe'));
  assert.ok(script.includes('/x "data"'));
});

test('createPortableZip packages directory fixture into a non-empty zip', async () => {
  const tempDir = await mkdtemp(join(root, '.tmp', 'zip-fixture-'));
  const targetZip = join(tempDir, 'output.zip');
  try {
    const fixtureDir = join(tempDir, 'payload');
    await mkdir(fixtureDir, { recursive: true });
    await writeFile(join(fixtureDir, 'test.txt'), 'portable packaging test payload', 'utf8');

    const result = await createPortableZip({ appDir: fixtureDir, outFile: targetZip });
    assert.ok(result.size > 0);
    assert.ok(result.method === '7z' || result.method === 'powershell');
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});
