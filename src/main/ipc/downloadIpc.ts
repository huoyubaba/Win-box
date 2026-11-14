// src/main/ipc/downloadIpc.ts
// 离线下载管理 IPC 适配器：向渲染层暴露下载列表、启动、暂停、恢复、取消与实时进度推送。
import { BrowserWindow } from 'electron';
import { IPC } from '../../shared/ipc-channels';
import type { DownloadJobCoordinator } from '../download/DownloadJobCoordinator';
import type { Logger } from '../../shared/types';
import { registerHandler, type IpcArgumentsValidator } from '../util/ipcGuard';

const validateDownloadStart: IpcArgumentsValidator = (args) => {
  const value = args[0];
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '下载参数必须是对象';
  const request = value as Record<string, unknown>;
  if (typeof request.url !== 'string' || request.url.length > 8192) return '下载地址无效';
  try {
    const protocol = new URL(request.url).protocol;
    if (protocol !== 'http:' && protocol !== 'https:') return '仅支持 HTTP 或 HTTPS 下载地址';
  } catch { return '下载地址格式无效'; }
  if (typeof request.title !== 'string' || !request.title.trim() || request.title.length > 512) return '下载标题无效';
  if (request.savePath !== undefined && (typeof request.savePath !== 'string' || !request.savePath.trim() || request.savePath.length > 4096)) return '保存路径无效';
  if (request.headers !== undefined && (!request.headers || typeof request.headers !== 'object' || Array.isArray(request.headers)
    || Object.entries(request.headers as Record<string, unknown>).length > 64
    || Object.entries(request.headers as Record<string, unknown>).some(([key, value]) => !key.trim() || key.length > 256 || typeof value !== 'string' || value.length > 8192))) return '下载请求头无效';
  return undefined;
};
const validateDownloadId: IpcArgumentsValidator = (args) =>
  typeof args[0] === 'string' && args[0].trim().length > 0 && args[0].length <= 128 ? undefined : '下载任务标识无效';

export function registerDownloadIpc(downloads: DownloadJobCoordinator, logger: Logger): void {
  downloads.onProgress((event) => {
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed()) {
        try {
          w.webContents.send(IPC.DOWNLOAD_PROGRESS, event);
        } catch {
          /* ignore */
        }
      }
    }
  });

  registerHandler(IPC.DOWNLOAD_LIST, () => downloads.list(), logger);
  registerHandler(IPC.DOWNLOAD_START, async (_e: unknown, options: { url: string; title: string; headers?: Record<string, string>; savePath?: string }) => {
    const task = downloads.createTask(options);
    await downloads.start(task.id);
    return task;
  }, logger, validateDownloadStart);
  registerHandler(IPC.DOWNLOAD_PAUSE, (_e: unknown, id: string) => downloads.pause(id), logger, validateDownloadId);
  registerHandler(IPC.DOWNLOAD_RESUME, async (_e: unknown, id: string) => downloads.resume(id), logger, validateDownloadId);
  registerHandler(IPC.DOWNLOAD_CANCEL, async (_e: unknown, id: string, deleteFile?: boolean) => downloads.cancel(id, deleteFile), logger, (args) =>
    validateDownloadId(args) ?? (args[1] === undefined || typeof args[1] === 'boolean' ? undefined : '删除文件参数无效'));
}
