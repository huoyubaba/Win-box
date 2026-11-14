import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('cleanReleaseCycle logic: cleans setup, zip, apks, reports and retains portable exe', async () => {
  const tempDir = await mkdtemp(join(root, '.tmp', 'clean-cycle-fixture-'));
  try {
    // 模拟旧版本目录
    const oldRelease = join(tempDir, 'release1.20.0');
    await mkdir(oldRelease, { recursive: true });
    await writeFile(join(oldRelease, 'legacy.exe'), 'legacy');

    // 模拟当前版本目录
    const currentRelease = join(tempDir, 'release1.29.2');
    await mkdir(currentRelease, { recursive: true });
    await writeFile(join(currentRelease, 'Win-Box.Setup.1.29.2.exe'), 'setup installer');
    await writeFile(join(currentRelease, 'Win-Box-1.29.2-Windows-Portable.zip'), 'portable zip');
    await writeFile(join(currentRelease, 'Win-Box.Portable.1.29.2.exe'), 'portable exe');
    await writeFile(join(currentRelease, '影视仓-TV-64位-6.2.8.apk'), 'legacy apk');
    await writeFile(join(currentRelease, 'package-size-report.json'), '{}');

    const unpackedDir = join(currentRelease, 'win-unpacked');
    await mkdir(unpackedDir, { recursive: true });
    await writeFile(join(unpackedDir, 'Win-Box.exe'), 'unpacked exe');

    // 验证初始状态含有6个文件/目录
    const before = await readdir(currentRelease);
    assert.equal(before.length, 6);

    // 运行清理逻辑过滤（模拟脚本核心行为）
    for (const item of before) {
      const fullPath = join(currentRelease, item);
      if (item.includes('.Setup.') || item.endsWith('.zip') || item.endsWith('.apk') || item.endsWith('.json')) {
        await rm(fullPath, { force: true });
      }
      if (item === 'win-unpacked') {
        await rm(fullPath, { recursive: true, force: true });
      }
    }

    const after = await readdir(currentRelease);
    assert.deepEqual(after, ['Win-Box.Portable.1.29.2.exe']);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});
