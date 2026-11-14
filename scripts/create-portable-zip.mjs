// scripts/create-portable-zip.mjs
// 便携压缩包生成模块 (Portable ZIP Packager)
// 优先使用高效 7-Zip，若环境未安装则自动回退至 PowerShell 原生 Compress-Archive

import { rm, stat } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

export async function createPortableZip({ appDir, outFile }) {
  const resolvedAppDir = resolve(appDir);
  const resolvedOutFile = resolve(outFile);

  await rm(resolvedOutFile, { force: true });

  // 1. 优先使用 7z
  try {
    const res7z = spawnSync('7z', ['a', '-tzip', '-mx5', resolvedOutFile, `${resolvedAppDir}\\*`], {
      stdio: 'pipe',
      windowsHide: true,
      encoding: 'utf8',
    });
    if (res7z.status === 0) {
      const fileStat = await stat(resolvedOutFile);
      if (fileStat.size > 0) {
        return { method: '7z', size: fileStat.size };
      }
    }
  } catch {
    // 回退至系统内置压缩
  }

  // 2. 回退使用 PowerShell Compress-Archive
  const psCommand = `Compress-Archive -Path "${resolvedAppDir}\\*" -DestinationPath "${resolvedOutFile}" -Force`;
  const resPs = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', psCommand], {
    stdio: 'pipe',
    windowsHide: true,
    encoding: 'utf8',
  });

  if (resPs.status !== 0) {
    throw new Error(`Failed to create portable zip archive: ${resPs.stderr || resPs.stdout}`);
  }

  const fileStat = await stat(resolvedOutFile);
  if (fileStat.size === 0) {
    throw new Error(`Created zip archive is empty: ${resolvedOutFile}`);
  }

  return { method: 'powershell', size: fileStat.size };
}
