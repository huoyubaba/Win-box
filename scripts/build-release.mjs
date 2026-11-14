import { spawn } from 'node:child_process';
import { dirname, resolve, join } from 'node:path';
import { once } from 'node:events';
import { readdir, rm, readFile } from 'node:fs/promises';
import { assertReleaseAssets } from './verify-release-assets.mjs';
import { rebuildJvmStubs } from './build-jvm-stubs.mjs';

const root = resolve(dirname(import.meta.filename), '..');

async function run(args) {
  const child = spawn(process.execPath, args, { cwd: root, stdio: 'inherit', windowsHide: true });
  const [code, signal] = await once(child, 'close');
  if (code !== 0) throw new Error(`Release step ${args.join(' ')} failed (${signal ?? `exit ${code ?? 'unknown'}`}).`);
}

// 1. 往期产物自动清理（原则一）
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const currentReleaseDirName = `release${pkg.version}`;
for (const entry of await readdir(root, { withFileTypes: true })) {
  if (entry.isDirectory() && entry.name.startsWith('release') && entry.name !== currentReleaseDirName) {
    console.log(`[cleanup] 清理往期产物目录: ${entry.name}`);
    await rm(join(root, entry.name), { recursive: true, force: true });
  }
}

// SpiderRunner is compiled into stubs.jar. Rebuild it from the checked-in Java
// source before validating/copying release assets so the packaged runner cannot
// silently lag behind the TypeScript-to-JVM argument contract.
await rebuildJvmStubs(root);
await assertReleaseAssets(root, { phase: 'pre-build' });
await run(['scripts/build-main.mjs']);
await run(['node_modules/vite/bin/vite.js', 'build']);

// 2. 打包便携包、压缩包与安装版本（原则二）
await run(['scripts/package-app.mjs', '--all', ...process.argv.slice(2)]);
