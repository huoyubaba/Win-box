import { IPC } from '../../shared/ipc-channels';
import type { Logger } from '../../shared/types';
import type {
  SubtitleCandidate,
  SubtitleFetchResult,
  SubtitleProviderView,
  SubtitleSearchReport,
  SubtitleSettings,
} from '../../shared/subtitle';
import { registerHandler, type IpcArgumentsValidator } from '../util/ipcGuard';

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const validateSubtitleSettings: IpcArgumentsValidator = ([patch]) => isRecord(patch)
  && Object.keys(patch).every((key) => ['assrtToken', 'providers', 'enabled', 'activeFile', 'fontSize', 'bottom'].includes(key))
  && (patch.assrtToken === undefined || (typeof patch.assrtToken === 'string' && patch.assrtToken.length <= 4096))
  && (patch.providers === undefined || (isRecord(patch.providers) && Object.keys(patch.providers).length <= 128
    && Object.entries(patch.providers).every(([key, value]) => key.length <= 128 && typeof value === 'boolean')))
  && (patch.enabled === undefined || typeof patch.enabled === 'boolean')
  && (patch.activeFile === undefined || (typeof patch.activeFile === 'string' && patch.activeFile.length <= 4096))
  && (patch.fontSize === undefined || (typeof patch.fontSize === 'number' && Number.isFinite(patch.fontSize) && patch.fontSize >= 8 && patch.fontSize <= 200))
  && (patch.bottom === undefined || (typeof patch.bottom === 'number' && Number.isFinite(patch.bottom) && Math.abs(patch.bottom) <= 10000))
  ? undefined : '字幕设置参数无效';
const validateSubtitleName: IpcArgumentsValidator = ([name]) => typeof name === 'string' && name.trim().length > 0 && name.length <= 512 ? undefined : '字幕搜索名称无效';
const validateSubtitleCandidate: IpcArgumentsValidator = ([candidate]) => isRecord(candidate)
  && typeof candidate.file === 'string' && candidate.file.length > 0 && candidate.file.length <= 16384
  && typeof candidate.subname === 'string' && candidate.subname.length <= 1024
  && (candidate.provider === undefined || (typeof candidate.provider === 'string' && candidate.provider.length <= 128))
  ? undefined : '字幕候选参数无效';

/** Consumer-owned subtitle capability required by the IPC adapter. */
export interface SubtitleIpcPort {
  getSettings(): SubtitleSettings;
  updateSettings(patch: Partial<SubtitleSettings>): SubtitleSettings;
  providerView(): Promise<SubtitleProviderView[]>;
  search(resourceName: string): Promise<SubtitleSearchReport>;
  fetch(candidate: SubtitleCandidate): Promise<SubtitleFetchResult>;
}

export function registerSubtitleIpc(subtitles: SubtitleIpcPort, logger: Logger): void {
  registerHandler(IPC.SUBTITLE_GET, () => subtitles.getSettings(), logger);
  registerHandler(IPC.SUBTITLE_SET, (_e: unknown, patch: unknown) => subtitles.updateSettings(patch as Partial<SubtitleSettings>), logger, validateSubtitleSettings);
  registerHandler(IPC.SUBTITLE_PROVIDERS, () => subtitles.providerView(), logger);
  registerHandler(IPC.SUBTITLE_SEARCH, (_e: unknown, name: string) => subtitles.search(name), logger, validateSubtitleName);
  registerHandler(IPC.SUBTITLE_FETCH, (_e: unknown, candidate: SubtitleCandidate) => subtitles.fetch(candidate), logger, validateSubtitleCandidate);
}
