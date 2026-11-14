// scripts/clean-release-cycle.mjs
// 发布周期收尾清理脚本 (Release Cycle Finalizer & Cleanup)
// 契约原则：
//   原则一：往期的旧版本 release 产物全部删除，杜绝混淆；
//   原则二：打包发布阶段产出并发布便携包 (Portable.exe)、压缩包 (Portable.zip) 与安装包 (Setup.exe)；
//   原则三：发布完成后彻底清理安装包、压缩包及一切中间产物，本地只保留唯一一个干净独立的绿色便携版本。

import { readdir, rm, readFile, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export async function cleanReleaseCycle({ keepUnpacked = false } = {}) {
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  const version = pkg.version;
  const currentReleaseDirName = `release${version}`;
  const currentReleaseDir = join(root, currentReleaseDirName);

  console.log(`[clean-cycle] 开始执行发布周期收尾清理 (当前版本: v${version})...`);

  // 原则一：清理所有往期历史 release 产物目录
  const rootEntries = await readdir(root, { withFileTypes: true });
  for (const entry of rootEntries) {
    if (entry.isDirectory() && entry.name.startsWith('release') && entry.name !== currentReleaseDirName) {
      console.log(`[clean-cycle] 清理往期产物目录: ${entry.name}`);
      await rm(join(root, entry.name), { recursive: true, force: true });
    }
  }

  // 清理临时构建目录
  const tmpDir = join(root, '.tmp');
  try {
    const tmpEntries = await readdir(tmpDir, { withFileTypes: true });
    for (const sub of tmpEntries) {
      if (sub.name.startsWith('packager-') || sub.name.startsWith('test-') || sub.name.endsWith('.nsi')) {
        await rm(join(tmpDir, sub.name), { recursive: true, force: true });
      }
    }
  } catch {
    // 忽略 tmp 不存在的情况
  }

  // 原则三：发布收尾清理，只保留唯一一个干净的绿色便携版本
  try {
    const releaseEntries = await readdir(currentReleaseDir, { withFileTypes: true });
    const hasPortableExe = releaseEntries.some(
      (e) => e.isFile() && e.name.toLowerCase().includes('.portable.') && e.name.endsWith('.exe')
    );

    for (const item of releaseEntries) {
      const fullPath = join(currentReleaseDir, item.name);

      // 清理安装包
      if (item.isFile() && item.name.includes('.Setup.')) {
        console.log(`[clean-cycle] 清理安装程序: ${item.name}`);
        await rm(fullPath, { force: true });
        continue;
      }

      // 清理便携压缩包（已完成发布上传，本地无需冗余占用）
      if (item.isFile() && item.name.endsWith('.zip')) {
        console.log(`[clean-cycle] 清理已发布的压缩包: ${item.name}`);
        await rm(fullPath, { force: true });
        continue;
      }

      // 清理往期或外部遗留包（例如旧版 APK 等）
      if (item.isFile() && item.name.endsWith('.apk')) {
        console.log(`[clean-cycle] 清理遗留 APK 产物: ${item.name}`);
        await rm(fullPath, { force: true });
        continue;
      }

      // 清理构建临时报告、日志与元数据
      if (item.isFile() && (item.name.endsWith('.json') || item.name.endsWith('.log') || item.name.endsWith('.tmp'))) {
        console.log(`[clean-cycle] 清理临时报表/日志: ${item.name}`);
        await rm(fullPath, { force: true });
        continue;
      }

      // 清理打包临时备份目录
      if (item.isDirectory() && item.name.startsWith('.win-unpacked.backup')) {
        console.log(`[clean-cycle] 清理打包备份目录: ${item.name}`);
        await rm(fullPath, { recursive: true, force: true });
        continue;
      }

      // 若已有单文件便携 exe 且未指定 keepUnpacked，则清理 win-unpacked 目录，仅保留唯一的单文件绿色便携版
      if (item.isDirectory() && item.name === 'win-unpacked' && hasPortableExe && !keepUnpacked) {
        console.log(`[clean-cycle] 清理中间解包目录，保留单文件便携版: ${item.name}`);
        await rm(fullPath, { recursive: true, force: true });
        continue;
      }
    }
  } catch (err) {
    console.warn(`[clean-cycle] release 目录扫描警告:`, err.message);
  }

  // 统计并展示最终唯一保留的绿色便携版本
  console.log('------------------------------------------------------------');
  try {
    const finalEntries = await readdir(currentReleaseDir, { withFileTypes: true });
    console.log(`[clean-cycle] 发布周期结束，当前 ${currentReleaseDirName} 中保留的纯净绿色便携产物：`);
    for (const entry of finalEntries) {
      const st = await stat(join(currentReleaseDir, entry.name));
      const sizeMb = (st.size / (1024 * 1024)).toFixed(1);
      console.log(`  - ${entry.name} ${entry.isFile() ? `(${sizeMb} MB)` : '[便携目录]'}`);
    }
  } catch {
    // ignore
  }
  console.log('------------------------------------------------------------');
  console.log('[clean-cycle] 流程结束：已严格落实“全格式发布 + 纯净单便携版收尾”。');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const keepUnpacked = process.argv.includes('--keep-unpacked');
  await cleanReleaseCycle({ keepUnpacked });
}
