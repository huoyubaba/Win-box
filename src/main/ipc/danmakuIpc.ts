import { IPC } from '../../shared/ipc-channels';
import type { Logger } from '../../shared/types';
import type { DanmakuAnime, DanmakuCandidate, DanmakuSettings } from '../../shared/danmaku';
import { registerHandler, type IpcArgumentsValidator } from '../util/ipcGuard';

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const validateSettingsPatch: IpcArgumentsValidator = ([patch]) => {
  if (!isRecord(patch)) return '弹幕设置必须是对象';
  if (patch.enabled !== undefined && typeof patch.enabled !== 'boolean') return '弹幕开关无效';
  if (patch.region !== undefined && !['full', 'half', 'quarter'].includes(String(patch.region))) return '弹幕区域无效';
  for (const key of ['fontSize', 'opacity', 'density', 'speed', 'offset'] as const) {
    const value = patch[key];
    if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value))) return `弹幕${key}必须是有限数字`;
  }
  if (patch.endpoints !== undefined && (!Array.isArray(patch.endpoints) || patch.endpoints.length > 128
    || patch.endpoints.some((item) => !isRecord(item) || typeof item.name !== 'string' || item.name.length > 256
      || typeof item.url !== 'string' || item.url.length > 4096 || typeof item.enabled !== 'boolean'))) return '弹幕接口列表无效';
  return undefined;
};
const validateKeyword: IpcArgumentsValidator = ([name, season]) =>
  typeof name === 'string' && name.trim().length > 0 && name.length <= 256
    && (season === undefined || (typeof season === 'number' && Number.isFinite(season) && season > 0 && season <= 100))
    ? undefined : '弹幕搜索参数无效';
const validateBangumi: IpcArgumentsValidator = ([id, title, source]) =>
  typeof id === 'number' && Number.isSafeInteger(id) && id > 0
    && (title === undefined || (typeof title === 'string' && title.length <= 256))
    && (source === undefined || (typeof source === 'string' && source.length <= 4096))
    ? undefined : '弹幕番剧参数无效';
const validateEpisode: IpcArgumentsValidator = ([id, source]) =>
  typeof id === 'number' && Number.isSafeInteger(id) && id > 0
    && (source === undefined || (typeof source === 'string' && source.length <= 4096))
    ? undefined : '弹幕剧集参数无效';

/** Consumer-owned danmaku capability required by the IPC adapter. */
export interface DanmakuIpcPort {
  getSettings(): DanmakuSettings;
  updateSettings(patch: Partial<DanmakuSettings>): DanmakuSettings;
  search(keyword: string, season?: number): Promise<DanmakuAnime[]>;
  episodes(bangumiId: number, animeTitle: string | undefined, source: string): Promise<DanmakuCandidate[]>;
  fetch(episodeId: number, source: string): Promise<string>;
}

export function registerDanmakuIpc(danmaku: DanmakuIpcPort, logger: Logger): void {
  registerHandler(IPC.DANMAKU_GET, () => danmaku.getSettings(), logger);
  registerHandler(IPC.DANMAKU_SET, (_e: unknown, patch: unknown) => danmaku.updateSettings(patch as Parameters<DanmakuIpcPort['updateSettings']>[0]), logger, validateSettingsPatch);
  registerHandler(IPC.DANMAKU_SEARCH, (_e: unknown, name: string, season?: number) =>
    danmaku.search(name, season), logger, validateKeyword);
  registerHandler(IPC.DANMAKU_EPISODES, (_e: unknown, bangumiId: number, animeTitle?: string, source?: string) =>
    danmaku.episodes(bangumiId, animeTitle, source || ''), logger, validateBangumi);
  registerHandler(IPC.DANMAKU_FETCH, (_e: unknown, episodeId: number, source?: string) =>
    danmaku.fetch(episodeId, source || ''), logger, validateEpisode);
}
