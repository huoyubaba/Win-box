import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { IPC } from '../../shared/ipc-channels';
import type { Logger, PlayResult, SearchAllProgressEvent } from '../../shared/types';
import { registerHandler, type IpcArgumentsValidator } from '../util/ipcGuard';

const validateVodLookup: IpcArgumentsValidator = (args) => {
  const value = args[0];
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '点播查询参数必须是对象';
  const query = value as Record<string, unknown>;
  if (typeof query.key !== 'string' || !query.key.trim() || query.key.length > 256) return '点播源标识无效';
  if (typeof query.wd !== 'string' || !query.wd.trim() || query.wd.length > 512) return '搜索词无效';
  if (query.profileId !== undefined && (typeof query.profileId !== 'string' || query.profileId.length > 256)) return '配置档案标识无效';
  if (query.requestId !== undefined && (typeof query.requestId !== 'string' || query.requestId.length > 160)) return '请求标识无效';
  return undefined;
};

const validateVodHome: IpcArgumentsValidator = (args) => {
  const value = args[0];
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '首页参数必须是对象';
  const query = value as Record<string, unknown>;
  if (typeof query.key !== 'string' || !query.key.trim() || query.key.length > 256) return '点播源标识无效';
  if (query.profileId !== undefined && (typeof query.profileId !== 'string' || query.profileId.length > 256)) return '配置档案标识无效';
  if (query.requestId !== undefined && (typeof query.requestId !== 'string' || query.requestId.length > 160)) return '请求标识无效';
  return undefined;
};

const validateVodCategory: IpcArgumentsValidator = (args) => {
  const value = args[0];
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '分类参数必须是对象';
  const query = value as Record<string, unknown>;
  if (typeof query.key !== 'string' || !query.key.trim() || query.key.length > 256) return '点播源标识无效';
  if (typeof query.tid !== 'string' || query.tid.length > 512 || typeof query.pg !== 'string' || query.pg.length > 64) return '分类或页码参数无效';
  if (query.profileId !== undefined && (typeof query.profileId !== 'string' || query.profileId.length > 256)) return '配置档案标识无效';
  if (query.requestId !== undefined && (typeof query.requestId !== 'string' || query.requestId.length > 160)) return '请求标识无效';
  if (query.extend !== undefined && (!query.extend || typeof query.extend !== 'object' || Array.isArray(query.extend)
    || Object.entries(query.extend as Record<string, unknown>).some(([key, entry]) => key.length > 128 || typeof entry !== 'string' || entry.length > 2048))) return '分类扩展参数无效';
  return undefined;
};

const validateVodDetail: IpcArgumentsValidator = (args) => {
  const value = args[0];
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '影片详情参数必须是对象';
  const query = value as Record<string, unknown>;
  if (typeof query.key !== 'string' || !query.key.trim() || query.key.length > 256) return '点播源标识无效';
  if (!Array.isArray(query.ids) || query.ids.length === 0 || query.ids.length > 100 || query.ids.some((id) => typeof id !== 'string' || !id.trim() || id.length > 4096)) return '影片标识列表无效';
  if (query.profileId !== undefined && (typeof query.profileId !== 'string' || query.profileId.length > 256)) return '配置档案标识无效';
  if (query.requestId !== undefined && (typeof query.requestId !== 'string' || query.requestId.length > 160)) return '请求标识无效';
  return undefined;
};

const validateVodPlay: IpcArgumentsValidator = (args) => {
  const value = args[0];
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '播放参数必须是对象';
  const play = value as Record<string, unknown>;
  for (const field of ['key', 'flag', 'id'] as const) {
    if (typeof play[field] !== 'string' || !play[field].trim() || play[field].length > 4096) return `播放参数 ${field} 无效`;
  }
  if (play.profileId !== undefined && (typeof play.profileId !== 'string' || play.profileId.length > 256)) return '配置档案标识无效';
  if (play.parseOffset !== undefined && (!Number.isInteger(play.parseOffset) || Number(play.parseOffset) < 0 || Number(play.parseOffset) > 100)) return '解析偏移量无效';
  if (play.fastRecovery !== undefined && typeof play.fastRecovery !== 'boolean') return '快速恢复标志无效';
  return undefined;
};

const validateVodSearchAll: IpcArgumentsValidator = (args) => {
  const value = args[0];
  if (typeof value === 'string') return value.trim() && value.length <= 512 ? undefined : '搜索词无效';
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '聚合搜索参数必须是对象';
  const query = value as Record<string, unknown>;
  if (typeof query.wd !== 'string' || !query.wd.trim() || query.wd.length > 512) return '搜索词无效';
  if (query.refresh !== undefined && typeof query.refresh !== 'boolean') return '刷新标志无效';
  if (query.profileId !== undefined && (typeof query.profileId !== 'string' || query.profileId.length > 256)) return '配置档案标识无效';
  if (query.profileIds !== undefined && (!Array.isArray(query.profileIds) || query.profileIds.length > 256 || query.profileIds.some(id => typeof id !== 'string' || !id.trim() || id.length > 256))) return '配置档案列表无效';
  if (query.sourceRefs !== undefined && (!Array.isArray(query.sourceRefs) || query.sourceRefs.length > 5000 || query.sourceRefs.some(ref => {
    if (!ref || typeof ref !== 'object' || Array.isArray(ref)) return true;
    const source = ref as Record<string, unknown>;
    return typeof source.profileId !== 'string' || !source.profileId.trim() || source.profileId.length > 256
      || typeof source.key !== 'string' || !source.key.trim() || source.key.length > 256;
  }))) return '搜索来源列表无效';
  if (query.requestId !== undefined && (typeof query.requestId !== 'string' || query.requestId.length > 160)) return '请求标识无效';
  return undefined;
};

/** Consumer-owned VOD contract; the IPC adapter does not depend on SpiderHost. */
export interface VodIpcPort {
  home(key: string, profileId?: string, signal?: AbortSignal): Promise<unknown>;
  category(key: string, tid: string, pg: string, extend: Record<string, string>, profileId?: string, signal?: AbortSignal): Promise<unknown>;
  detail(key: string, ids: string[], profileId?: string, signal?: AbortSignal): Promise<unknown>;
  search(key: string, wd: string, profileId?: string, signal?: AbortSignal): Promise<unknown>;
  searchAll(
    wd: string,
    options?: { refresh?: boolean; profileId?: string; profileIds?: string[]; sourceRefs?: Array<{ profileId: string; key: string }> },
    onProgress?: (event: SearchAllProgressEvent) => void,
    signal?: AbortSignal,
  ): Promise<unknown>;
  play(key: string, flag: string, id: string, profileId?: string, parseOffset?: number, fastRecovery?: boolean): Promise<PlayResult>;
  prewarm(key: string, flag: string, id: string, profileId?: string, signal?: AbortSignal): Promise<PlayResult | null>;
  reportPlaybackHealth?(key: string, ok: boolean): void;
}
interface ProgressWindow {
  webContents: { send(channel: string, payload: unknown): void };
}

export interface VodIpcPorts {
  windowForEvent(event: IpcMainInvokeEvent): ProgressWindow | null;
  writeClipboard(text: string): void;
}

export function registerVodIpc(host: VodIpcPort, ports: VodIpcPorts, logger: Logger): void {
  const activeRequests = new Map<string, AbortController>();
  const requestKey = (senderId: number, requestId: unknown): string | null =>
    typeof requestId === 'string' && requestId.length > 0 && requestId.length <= 160
      ? `${senderId}:${requestId}`
      : null;
  const cancelRequest = (event: IpcMainEvent, requestId: unknown, message: string): void => {
    const key = requestKey(event.sender.id, requestId);
    if (key) activeRequests.get(key)?.abort(new Error(message));
  };
  const withRequestCancellation = async <T>(
    event: IpcMainInvokeEvent,
    requestId: unknown,
    operation: string,
    run: (signal?: AbortSignal) => Promise<T>,
  ): Promise<T> => {
    const key = requestKey(event.sender.id, requestId);
    if (!key) return run();

    const controller = new AbortController();
    const previous = activeRequests.get(key);
    previous?.abort(new Error(`${operation}请求标识重复`));
    activeRequests.set(key, controller);
    const cancelWhenSenderDestroyed = (): void => controller.abort(new Error(`${operation}窗口已关闭`));
    event.sender.once('destroyed', cancelWhenSenderDestroyed);
    try {
      return await run(controller.signal);
    } finally {
      if (activeRequests.get(key) === controller) activeRequests.delete(key);
      event.sender.removeListener('destroyed', cancelWhenSenderDestroyed);
    }
  };

  ipcMain.on(IPC.VOD_HOME_CANCEL, (event, requestId) => cancelRequest(event, requestId, '首页浏览已由调用窗口取消'));
  ipcMain.on(IPC.VOD_CATEGORY_CANCEL, (event, requestId) => cancelRequest(event, requestId, '分类浏览已由调用窗口取消'));
  ipcMain.on(IPC.VOD_SEARCH_CANCEL, (event, requestId) => cancelRequest(event, requestId, '搜索已由调用窗口取消'));
  ipcMain.on(IPC.VOD_SEARCH_ALL_CANCEL, (event, requestId) => cancelRequest(event, requestId, '搜索已由调用窗口取消'));
  ipcMain.on(IPC.VOD_DETAIL_CANCEL, (event, requestId) => cancelRequest(event, requestId, '影片详情请求已取消'));
  ipcMain.on(IPC.VOD_PLAY_PREWARM_CANCEL, (event, requestId) => cancelRequest(event, requestId, '下一集预解析已取消'));

  registerHandler(IPC.VOD_HOME, (event, args: { key: string; profileId?: string; requestId?: string }) =>
    withRequestCancellation(event, args.requestId, '首页浏览', (signal) =>
      host.home(args.key, args.profileId, signal)), logger, validateVodHome);
  registerHandler(IPC.VOD_CATEGORY, (event, args: {
    key: string;
    tid: string;
    pg: string;
    extend?: Record<string, string>;
    profileId?: string;
    requestId?: string;
  }) => withRequestCancellation(event, args.requestId, '分类浏览', (signal) =>
    host.category(args.key, args.tid, args.pg, args.extend || {}, args.profileId, signal)), logger, validateVodCategory);
  registerHandler(IPC.VOD_DETAIL, (event, args: { key: string; ids: string[]; profileId?: string; requestId?: string }) =>
    withRequestCancellation(event, args.requestId, '影片详情', (signal) =>
      host.detail(args.key, args.ids, args.profileId, signal)), logger, validateVodDetail);
  registerHandler(IPC.VOD_SEARCH, (event, args: { key: string; wd: string; profileId?: string; requestId?: string }) =>
    withRequestCancellation(event, args.requestId, '搜索', (signal) => signal
      ? host.search(args.key, args.wd, args.profileId, signal)
      : host.search(args.key, args.wd, args.profileId)), logger, validateVodLookup);
  registerHandler(IPC.VOD_SEARCH_ALL, async (event, value: {
    wd: string;
    refresh?: boolean;
    profileId?: string;
    profileIds?: string[];
    sourceRefs?: Array<{ profileId: string; key: string }>;
    requestId?: string;
  } | string) => {
    const args: { wd: string; refresh?: boolean; profileId?: string; profileIds?: string[]; sourceRefs?: Array<{ profileId: string; key: string }>; requestId?: string } =
      typeof value === 'string' ? { wd: value, refresh: false } : value || { wd: '', refresh: false };
    const window = ports.windowForEvent(event);
    const onProgress = (progress: SearchAllProgressEvent): void => {
      try {
        window?.webContents.send(IPC.VOD_SEARCH_ALL_PROGRESS, progress);
      } catch {
        // The initiating window may close while the search continues.
      }
    };
    const options = {
      refresh: !!args.refresh,
      profileId: typeof args.profileId === 'string' ? args.profileId : undefined,
      profileIds: Array.isArray(args.profileIds) ? args.profileIds : undefined,
      sourceRefs: Array.isArray(args.sourceRefs) ? args.sourceRefs : undefined,
    };
    return withRequestCancellation(event, args.requestId, '搜索', (signal) => signal
      ? host.searchAll(args.wd, options, onProgress, signal)
      : host.searchAll(args.wd, options, onProgress));
  }, logger, validateVodSearchAll);
  registerHandler(IPC.VOD_PLAY, async (_event, args: { key: string; flag: string; id: string; profileId?: string; parseOffset?: number; fastRecovery?: boolean }) => {
    const result = await host.play(args.key, args.flag, args.id, args.profileId, args.parseOffset, args.fastRecovery);
    if (result.externalLink) {
      try {
        ports.writeClipboard(result.externalLink);
      } catch {
        // Clipboard failure must not discard the playback result.
      }
    }
    return result;
  }, logger, validateVodPlay);
  registerHandler(IPC.VOD_PLAY_PREWARM, (event, args: {
    key: string;
    flag: string;
    id: string;
    profileId?: string;
    requestId?: string;
  }) => withRequestCancellation(event, args.requestId, '下一集预解析', (signal) =>
    host.prewarm(args.key, args.flag, args.id, args.profileId, signal)), logger, (values) => {
      const playbackError = validateVodPlay(values);
      if (playbackError) return playbackError;
      const value = values[0] as Record<string, unknown>;
      return value.requestId !== undefined && (typeof value.requestId !== 'string' || value.requestId.length > 160) ? '请求标识无效' : undefined;
    });
  registerHandler(IPC.VOD_REPORT_PLAYBACK_HEALTH, (_event, args: { key: string; ok: boolean }) => {
    host.reportPlaybackHealth?.(args.key, args.ok);
    return true;
  }, logger, (values) => {
    const value = values[0];
    return value && typeof value === 'object' && !Array.isArray(value)
      && typeof (value as Record<string, unknown>).key === 'string' && Boolean((value as Record<string, unknown>).key) && ((value as Record<string, unknown>).key as string).length <= 256
      && typeof (value as Record<string, unknown>).ok === 'boolean'
      ? undefined : '播放健康状态参数无效';
  });
}
