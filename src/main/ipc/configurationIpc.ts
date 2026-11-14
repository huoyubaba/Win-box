import { IPC } from '../../shared/ipc-channels';
import type {
  Logger,
  SourceBean,
  SourceMoveDirection,
  SourceUpdatePatch,
  ImportReport,
  ConfigImportResult,
  ProfileSitesView,
  SubscriptionImportProgressEvent,
  SubscriptionRefreshResolution,
  UserConfig,
  UserProfile,
  ConfigRuntimeSyncStatus,
  ConfigRuntimeSyncRetryResult,
} from '../../shared/types';
import { registerHandler, type IpcArgumentsValidator } from '../util/ipcGuard';
import { MAX_SOURCE_CONFIGURATION_BATCH_SIZE, MAX_SOURCE_CONFIGURATION_SIGNATURE_LENGTH } from '../../shared/sourceConfigurationSignature';

const requireNonEmptyString = (index: number, label: string): IpcArgumentsValidator => (args) =>
  typeof args[index] === 'string' && args[index].trim().length > 0 && args[index].length <= 256
    ? undefined
    : `${label}必须是 1–256 个字符的文本`;

const validateSourceBean: IpcArgumentsValidator = (args) => {
  const source = args[0];
  if (!source || typeof source !== 'object' || Array.isArray(source)) return '线路配置必须是对象';
  const record = source as Record<string, unknown>;
  if (typeof record.key !== 'string' || !record.key.trim() || record.key.length > 256) return '线路标识无效';
  if (typeof record.name !== 'string' || record.name.length > 512) return '线路名称无效';
  return undefined;
};
const mutableSourceFields = new Set(['name', 'ext', 'jar', 'playUrl', 'searchable', 'quickSearch', 'filterable', 'changeable', 'timeout', 'categories', 'style', 'click']);
const validateSourcePatch: IpcArgumentsValidator = (args) => {
  const value = args[0];
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '线路更新参数必须是对象';
  const record = value as Record<string, unknown>;
  if (typeof record.key !== 'string' || !record.key.trim() || record.key.length > 256) return '线路标识无效';
  if (!record.patch || typeof record.patch !== 'object' || Array.isArray(record.patch)) return '线路更新内容必须是对象';
  const patch = record.patch as Record<string, unknown>;
  for (const [field, fieldValue] of Object.entries(patch)) {
    if (!mutableSourceFields.has(field)) return `不支持更新线路字段 ${field}`;
    if (field === 'categories') {
      if (fieldValue !== null && (!Array.isArray(fieldValue) || fieldValue.some((entry) => typeof entry !== 'string'))) return '线路分类参数无效';
    } else if (['searchable', 'quickSearch', 'filterable', 'changeable', 'timeout'].includes(field)) {
      if (typeof fieldValue !== 'number' || !Number.isFinite(fieldValue)) return `线路字段 ${field} 必须是数字`;
    } else if (typeof fieldValue !== 'string') return `线路字段 ${field} 必须是文本`;
  }
  return undefined;
};
const validateSourceMove: IpcArgumentsValidator = (args) => {
  const value = args[0];
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '线路移动参数必须是对象';
  const record = value as Record<string, unknown>;
  if (typeof record.key !== 'string' || !record.key.trim() || record.key.length > 256) return '线路标识无效';
  return ['up', 'down', 'top', 'bottom'].includes(String(record.direction)) ? undefined : '线路移动方向无效';
};

const validateObjectArgument = (message: string, validate: (value: Record<string, unknown>) => string | undefined): IpcArgumentsValidator => (args) => {
  const value = args[0];
  if (!value || typeof value !== 'object' || Array.isArray(value)) return message;
  return validate(value as Record<string, unknown>);
};
const validateImportConfig: IpcArgumentsValidator = validateObjectArgument('导入参数必须是对象', (value) =>
  ['url', 'json', 'name'].some((field) => value[field] !== undefined && typeof value[field] !== 'string')
    ? '导入内容必须是文本'
    : undefined);
const validateNamedProfile: IpcArgumentsValidator = (args) =>
  typeof args[0] === 'string' && args[0].trim().length > 0 && args[0].length <= 256 ? undefined : '档案名称无效';
const validateBatchDelete: IpcArgumentsValidator = (args) => {
  if (!Array.isArray(args[0]) || args[0].length > MAX_SOURCE_CONFIGURATION_BATCH_SIZE || !args[0].every((key) => typeof key === 'string' && key.length <= 256)) {
    return '批量删除线路参数无效';
  }
  if (args[1] !== undefined && (typeof args[1] !== 'string' || args[1].length > 256)) {
    return '配置档案标识无效';
  }
  if (args[2] !== undefined && (typeof args[2] !== 'string' || args[2].length > MAX_SOURCE_CONFIGURATION_SIGNATURE_LENGTH)) {
    return '线路列表版本无效';
  }
  return undefined;
};
const validateGlobalSourceBlock: IpcArgumentsValidator = (args) => {
  const value = args[0];
  return value && typeof value === 'object' && !Array.isArray(value)
    && Array.isArray((value as Record<string, unknown>).keys)
    && ((value as Record<string, unknown>).keys as unknown[]).length <= MAX_SOURCE_CONFIGURATION_BATCH_SIZE
    && ((value as Record<string, unknown>).keys as unknown[]).every((key) => typeof key === 'string' && key.length <= 256)
    && typeof (value as Record<string, unknown>).blocked === 'boolean'
    ? undefined
    : '全局屏蔽参数无效';
};
const validateIndex: IpcArgumentsValidator = (args) => Number.isInteger(args[0]) && Number(args[0]) >= 0 ? undefined : '线路序号无效';
const validateIndices: IpcArgumentsValidator = (args) => Array.isArray(args[0]) && args[0].every((index) => Number.isInteger(index) && Number(index) >= 0) ? undefined : '线路序号列表无效';
const validateJobId = requireNonEmptyString(0, '任务标识');
const validateProfileRename = validateObjectArgument('档案更新参数必须是对象', (value) =>
  typeof value.id === 'string' && value.id.trim() && value.id.length <= 256 && typeof value.name === 'string' && value.name.trim() && value.name.length <= 256
    ? undefined
    : '档案标识或名称无效');
const validateProfileSource = validateObjectArgument('档案线路参数必须是对象', (value) =>
  typeof value.profileId === 'string' && value.profileId.trim() && value.profileId.length <= 256 && typeof value.key === 'string' && value.key.trim() && value.key.length <= 256
    ? undefined
    : '档案或线路标识无效');

/** Consumer-owned contract for source configuration IPC. */
export interface SourceConfigurationIpcPort {
  getSnapshot(): UserConfig;
  addSource(source: SourceBean): SourceBean;
  updateSource(key: string, patch: SourceUpdatePatch): SourceBean;
  deleteSource(key: string): void;
  deleteSources(keys: readonly string[], expectedProfileId?: string, expectedSourceSignature?: string): string[];
  setGlobalSourceBlock(keys: readonly string[], blocked: boolean): void;
  moveSource(key: string, direction: SourceMoveDirection): void;
  selectActiveSource(key: string): void;
}

/** Profile IPC sees profile operations only. */
export interface ProfileIpcPort {
  listProfiles(): Array<{ id: string; name: string; apiUrl: string; sourceCount: number; importedAt: string }>;
  saveCurrentAsProfile(name: string): UserProfile;
  activateProfile(id: string): void;
  deleteProfile(id: string): void;
  renameProfile(id: string, name: string): void;
  getProfileSites(): ProfileSitesView;
  getProfileSources(id: string): SourceBean[];
  switchProfileSource(id: string, key: string): void;
}

/** Subscription-group decisions are separate from subscription job lifecycle. */
export interface SubscriptionGroupIpcPort {
  removeMember(groupId: string, memberId: string): void;
  resolveRefresh(groupId: string, memberId: string, resolution: SubscriptionRefreshResolution): void;
}

/** Live-channel configuration is independent from VOD-source configuration. */
export interface LiveChannelConfigurationIpcPort {
  select(index: number): void;
  delete(index: number): void;
  deleteMany(indices: readonly number[]): void;
  rename(index: number, name: string): void;
}

/** Source lists and imports are runtime capabilities, separate from config mutations. */
export interface SourceConfigurationReadPort {
  importConfig(source: { url?: string; json?: string; name?: string }): Promise<ConfigImportResult>;
  readonly sites: SourceBean[];
  readonly importReport: ImportReport | null;
  driveBindLearned(): string[];
}

/** Runtime projection recovery is independent from durable configuration mutations. */
export interface ConfigRuntimeSyncIpcPort {
  status(): ConfigRuntimeSyncStatus;
  retry(): ConfigRuntimeSyncRetryResult;
}

/** Consumer-owned contract for subscription-import IPC. */
export interface SubscriptionImportIpcPort {
  start(url: string, name?: string): SubscriptionImportProgressEvent;
  cancel(jobId: string): SubscriptionImportProgressEvent;
  retryFailed(jobId: string): SubscriptionImportProgressEvent;
  continuePending(jobId: string): SubscriptionImportProgressEvent;
  get(jobId: string): SubscriptionImportProgressEvent | null;
  list(): SubscriptionImportProgressEvent[];
  resumeInterrupted(jobId: string): SubscriptionImportProgressEvent;
}

/** Registers source mutations and current configuration queries. */
export function registerSourceConfigurationIpc(
  config: SourceConfigurationIpcPort,
  reads: SourceConfigurationReadPort,
  logger: Logger,
  runtimeSync: ConfigRuntimeSyncIpcPort,
): void {
  registerHandler(IPC.CONFIG_IMPORT, async (_event: unknown, args: { url?: string; json?: string; name?: string }) => {
    const result = await reads.importConfig(args || {});
    return { config: result.config, report: result.report, warnings: result.warnings, urls: result.urls };
  }, logger, validateImportConfig);
  registerHandler(IPC.CONFIG_LIST_SITES, () => reads.sites, logger);
  registerHandler(IPC.CONFIG_DIAGNOSE, () => reads.importReport, logger);

  registerHandler(IPC.CFG_GET, () => config.getSnapshot(), logger);
  registerHandler(IPC.CFG_RUNTIME_SYNC_STATUS, () => runtimeSync.status(), logger);
  registerHandler(IPC.CFG_RUNTIME_SYNC_RETRY, () => runtimeSync.retry(), logger);
  registerHandler(IPC.DRIVE_BIND_KEYS, () => reads.driveBindLearned(), logger);
  registerHandler(IPC.CFG_ADD_SOURCE, (_event: unknown, bean: SourceBean) => config.addSource(bean), logger, validateSourceBean);
  registerHandler(IPC.CFG_UPDATE_SOURCE, (_event: unknown, args: { key: string; patch: SourceUpdatePatch }) =>
    config.updateSource(args.key, args.patch), logger, validateSourcePatch);
  registerHandler(IPC.CFG_DELETE_SOURCE, (_event: unknown, key: string) => config.deleteSource(key), logger, requireNonEmptyString(0, '线路标识'));
  registerHandler(IPC.CFG_DELETE_SOURCES, (_event: unknown, keys: string[], expectedProfileId?: string, expectedSourceSignature?: string) =>
    config.deleteSources(keys, expectedProfileId, expectedSourceSignature), logger, validateBatchDelete);
  registerHandler(IPC.CFG_GLOBAL_SOURCE_BLOCK, (_event: unknown, args: { keys: string[]; blocked: boolean }) => {
    config.setGlobalSourceBlock(args.keys, args.blocked);
  }, logger, validateGlobalSourceBlock);
  registerHandler(IPC.CFG_MOVE_SOURCE, (_event: unknown, args: { key: string; direction: SourceMoveDirection }) =>
    config.moveSource(args.key, args.direction), logger, validateSourceMove);
  registerHandler(IPC.CFG_SET_ACTIVE_SOURCE, (_event: unknown, key: string) => config.selectActiveSource(key), logger, requireNonEmptyString(0, '线路标识'));
  registerHandler(IPC.CFG_IMPORT_URL, async (_event: unknown, args: { url: string; name?: string }) => {
    const result = await reads.importConfig({ url: args.url, name: args.name });
    return { config: result.config, report: result.report, warnings: result.warnings, urls: result.urls };
  }, logger, validateObjectArgument('订阅地址参数必须是对象', (value) =>
    typeof value.url === 'string' && value.url.trim().length > 0 && value.url.length <= 8192
      && (value.name === undefined || (typeof value.name === 'string' && value.name.length <= 256)) ? undefined : '订阅地址无效'));
}

/** Registers subscription import jobs and refresh decisions. */
export function registerSubscriptionImportIpc(
  imports: SubscriptionImportIpcPort,
  groups: SubscriptionGroupIpcPort,
  logger: Logger,
): void {
  registerHandler(IPC.CFG_IMPORT_JOB_START, (_event: unknown, args: { url: string; name?: string }) =>
    imports.start(args.url, args.name), logger, validateObjectArgument('订阅任务参数必须是对象', (value) =>
      typeof value.url === 'string' && value.url.trim().length > 0 && value.url.length <= 8192
        && (value.name === undefined || (typeof value.name === 'string' && value.name.length <= 256)) ? undefined : '订阅地址无效'));
  registerHandler(IPC.CFG_IMPORT_JOB_CANCEL, (_event: unknown, jobId: string) =>
    imports.cancel(jobId), logger, validateJobId);
  registerHandler(IPC.CFG_IMPORT_JOB_RETRY, (_event: unknown, jobId: string) =>
    imports.retryFailed(jobId), logger, validateJobId);
  registerHandler(IPC.CFG_IMPORT_JOB_CONTINUE, (_event: unknown, jobId: string) =>
    imports.continuePending(jobId), logger, validateJobId);
  registerHandler(IPC.CFG_IMPORT_JOB_GET, (_event: unknown, jobId: string) =>
    imports.get(jobId), logger, validateJobId);
  registerHandler(IPC.CFG_IMPORT_JOB_LIST, () => imports.list(), logger);
  registerHandler(IPC.CFG_IMPORT_JOB_RESUME, (_event: unknown, jobId: string) =>
    imports.resumeInterrupted(jobId), logger, validateJobId);
  registerHandler(IPC.CFG_SUBSCRIPTION_GROUP_REMOVE_MEMBER, (_event: unknown, args: { groupId: string; memberId: string }) =>
    groups.removeMember(args.groupId, args.memberId), logger, validateObjectArgument('订阅组参数必须是对象', (value) =>
      typeof value.groupId === 'string' && value.groupId.trim() && value.groupId.length <= 256
        && typeof value.memberId === 'string' && value.memberId.trim() && value.memberId.length <= 256 ? undefined : '订阅组或成员标识无效'));
  registerHandler(IPC.CFG_SUBSCRIPTION_GROUP_RESOLVE_REFRESH, (_event: unknown, args: { groupId: string; memberId: string; resolution: SubscriptionRefreshResolution }) => {
    const resolution = args?.resolution;
    if (resolution !== 'keep-current' && resolution !== 'use-upstream') throw new Error('首次刷新处理方式无效');
    return groups.resolveRefresh(String(args?.groupId || ''), String(args?.memberId || ''), resolution);
  }, logger, validateObjectArgument('订阅刷新参数必须是对象', (value) =>
    typeof value.groupId === 'string' && value.groupId.trim() && value.groupId.length <= 256
      && typeof value.memberId === 'string' && value.memberId.trim() && value.memberId.length <= 256
      && (value.resolution === 'keep-current' || value.resolution === 'use-upstream') ? undefined : '订阅刷新参数无效'));
}

/** Registers profile selection and metadata routes. */
export function registerProfileIpc(profiles: ProfileIpcPort, logger: Logger): void {
  registerHandler(IPC.CFG_PROFILES, () => profiles.listProfiles(), logger);
  registerHandler(IPC.CFG_PROFILE_SAVE, (_event: unknown, name: string) => profiles.saveCurrentAsProfile(name), logger, validateNamedProfile);
  registerHandler(IPC.CFG_PROFILE_ACTIVATE, (_event: unknown, id: string) => profiles.activateProfile(id), logger, requireNonEmptyString(0, '档案标识'));
  registerHandler(IPC.CFG_PROFILE_DELETE, (_event: unknown, id: string) => profiles.deleteProfile(id), logger, requireNonEmptyString(0, '档案标识'));
  registerHandler(IPC.CFG_PROFILE_UPDATE_NAME, (_event: unknown, args: { id: string; name: string }) => profiles.renameProfile(args.id, args.name), logger, validateProfileRename);
  registerHandler(IPC.CFG_PROFILE_SITES, () => profiles.getProfileSites(), logger);
  registerHandler(IPC.CFG_PROFILE_SOURCES, (_event: unknown, profileId: string) => profiles.getProfileSources(profileId), logger, requireNonEmptyString(0, '档案标识'));
  registerHandler(IPC.CFG_SWITCH_PROFILE_SOURCE, (_event: unknown, args: { profileId: string; key: string }) =>
    profiles.switchProfileSource(args.profileId, args.key), logger, validateProfileSource);
}

/** Registers live-channel selection and maintenance routes. */
export function registerLiveChannelConfigurationIpc(live: LiveChannelConfigurationIpcPort, logger: Logger): void {
  registerHandler(IPC.CFG_SET_ACTIVE_LIVE, (_event: unknown, index: number) => live.select(index), logger, validateIndex);
  registerHandler(IPC.CFG_DELETE_LIVE, (_event: unknown, index: number) => live.delete(index), logger, validateIndex);
  registerHandler(IPC.CFG_DELETE_LIVES, (_event: unknown, indices: number[]) =>
    live.deleteMany(indices), logger, validateIndices);
  registerHandler(IPC.CFG_UPDATE_LIVE, (_event: unknown, args: { index: number; name: string }) =>
    live.rename(args.index, args.name), logger, validateObjectArgument('直播线路参数必须是对象', (value) =>
      Number.isInteger(value.index) && Number(value.index) >= 0 && typeof value.name === 'string' && value.name.trim() && value.name.length <= 256
        ? undefined : '直播线路序号或名称无效'));
}
