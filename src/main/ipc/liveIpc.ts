import { IPC } from '../../shared/ipc-channels';
import type { EpgChannelRef, LiveBean, LiveEpgResult, LiveGroup, Logger } from '../../shared/types';
import type { LiveTemplateView } from '../../shared/plugin';
import type { LiveLoadResult } from '../live/LivePlaybackService';
import { registerHandler, type IpcArgumentsValidator } from '../util/ipcGuard';

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const validGroups = (value: unknown): boolean => value === undefined || (Array.isArray(value) && value.length <= 500
  && value.every((group) => isRecord(group) && typeof group.group === 'string' && group.group.length <= 256
    && Array.isArray(group.channels) && group.channels.length <= 20000
    && group.channels.every((channel) => isRecord(channel) && typeof channel.name === 'string' && channel.name.length <= 512
      && Array.isArray(channel.urls) && channel.urls.length <= 128 && channel.urls.every((url) => typeof url === 'string' && url.length <= 8192))));
const validateIndex: IpcArgumentsValidator = ([index]) => {
  const numeric = typeof index === 'number' ? index : (typeof index === 'string' && /^\d+$/.test(index.trim()) ? Number(index) : NaN);
  return Number.isSafeInteger(numeric) && numeric >= 0 && numeric <= 100000 ? undefined : '直播线路索引无效';
};
const validateEpg: IpcArgumentsValidator = ([args]) => {
  if (!isRecord(args)) return 'EPG 请求参数无效';
  const numericIndex = typeof args.index === 'number' ? args.index : (typeof args.index === 'string' && /^\d+$/.test(args.index.trim()) ? Number(args.index) : NaN);
  return Number.isSafeInteger(numericIndex) && numericIndex >= 0 && numericIndex <= 100000
    && Array.isArray(args.channels) && args.channels.length <= 2000
    && args.channels.every((channel) => isRecord(channel)
      && ['tvgId', 'tvgName', 'name'].every((key) => typeof channel[key] === 'string' && String(channel[key]).length <= 512)
      && (channel.epg === undefined || (typeof channel.epg === 'string' && channel.epg.length <= 8192)))
    ? undefined : 'EPG 请求参数无效';
};
const validateRender: IpcArgumentsValidator = ([args]) =>
  isRecord(args) && (args.templateId === undefined || (typeof args.templateId === 'string' && args.templateId.length <= 128))
    && validGroups(args.groups) ? undefined : '直播导出参数无效';
const validateExport: IpcArgumentsValidator = ([args]) =>
  validateRender([args]) ?? (isRecord(args) && (args.defaultName === undefined
    || (typeof args.defaultName === 'string' && args.defaultName.trim().length > 0 && args.defaultName.length <= 256))
    ? undefined : '导出文件名无效');

/** Consumer-owned live service contract; the IPC adapter does not depend on SpiderHost. */
export interface LiveIpcServicePort {
  load(index: number): Promise<LiveLoadResult>;
  readonly lives: LiveBean[];
  loadEpg(index: number, channels: EpgChannelRef[]): Promise<LiveEpgResult>;
  templates(): Promise<LiveTemplateView[]>;
  renderExport(templateId: string, groups: LiveGroup[]): Promise<LiveTemplateView & { content: string }>;
}

export interface LiveExportRequest {
  title: string;
  defaultName: string;
  extension: string;
}

/** Electron dialog and filesystem effects stay in the composition root. */
export interface LiveIpcPorts {
  chooseExportPath(event: unknown, request: LiveExportRequest): Promise<string | null>;
  writeExportFile(path: string, content: string): void;
}

export function registerLiveIpc(
  live: LiveIpcServicePort,
  ports: LiveIpcPorts,
  logger: Logger,
): void {
  registerHandler(IPC.LIVE_LOAD, (_event, index: number | string) => live.load(Number(index) || 0), logger, validateIndex);
  registerHandler(
    IPC.LIVE_EPG,
    (_event, args: { index: number | string; channels: EpgChannelRef[] }) =>
      live.loadEpg(Number(args.index) || 0, args.channels),
    logger,
    validateEpg,
  );
  registerHandler('live:meta', () => live.lives, logger);
  registerHandler(IPC.LIVE_TEMPLATES, () => live.templates(), logger);
  registerHandler(
    IPC.LIVE_RENDER,
    (_event, args: { templateId?: string; groups?: LiveGroup[] }) =>
      live.renderExport(args.templateId || '', args.groups || []),
    logger,
    validateRender,
  );
  registerHandler(
    IPC.LIVE_EXPORT,
    async (event, args: { templateId?: string; groups?: LiveGroup[]; defaultName?: string }) => {
      const rendered = await live.renderExport(
        args.templateId || '',
        args.groups || [],
      );
      const path = await ports.chooseExportPath(event, {
        title: '导出直播线路',
        defaultName: args?.defaultName || `live.${rendered.ext}`,
        extension: rendered.ext,
      });
      if (!path) return { saved: false, path: '' };
      ports.writeExportFile(path, rendered.content);
      return { saved: true, path };
    },
    logger,
    validateExport,
  );
}
