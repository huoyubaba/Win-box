import { app, BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron';
import type { EngineLaunchSpec } from '../player/PlayerEngineController';
import { isPlayerWindow, onPlayerWindowClosed } from '../player/PlayerWindow';
import { noteMediaState } from '../util/mediaDiag';
import { startPlayMemWatch } from '../util/memProbe';
import { registerHandler, type IpcArgumentsValidator } from '../util/ipcGuard';
import type { Logger } from '../../shared/types';
import { IPC } from '../../shared/ipc-channels';
import type { PlayerEngineView } from '../../shared/plugin';
import { isSrMode } from '../../shared/player';
import type {
  MediaRuntimeId,
  MediaRuntimeStatus,
  MpvCommand,
  MpvCommandResult,
  MpvShaderRenderStatus,
  MpvStartOptions,
  MpvStatus,
  PlayerSettings,
  SrMode,
} from '../../shared/player';

interface PlaybackPluginPort {
  srShaders(mode: unknown): Promise<string[]>;
  playerEngines(): Promise<PlayerEngineView[]>;
  playerEngineSpec(id: string): Promise<EngineLaunchSpec | null>;
}

interface PlaybackSettingsPort {
  readonly settings: Pick<PlayerSettings, 'srMode' | 'engineEnabled'>;
  update(patch: Pick<Partial<PlayerSettings>, 'engineEnabled'>): PlayerSettings;
}

interface MpvRuntimePort {
  status(): MpvStatus;
  start(window: BrowserWindow, options: MpvStartOptions): Promise<{ session: number; path: string }>;
  command(command: MpvCommand): boolean;
  replaceShaders?(paths: readonly string[]): Promise<boolean>;
  readShaderRenderStatus?(paths: readonly string[]): Promise<MpvShaderRenderStatus>;
  stop(): void;
  dispose(): void;
  onPlaybackStarted?: () => void;
}

interface MediaRuntimePort {
  status(): MediaRuntimeStatus;
  install(runtime: MediaRuntimeId): Promise<MediaRuntimeStatus>;
  cancel(): boolean;
}

interface PlayerEnginePort {
  readonly running: boolean;
  readonly currentId: string;
  start(window: BrowserWindow, spec: EngineLaunchSpec, options: MpvStartOptions): Promise<{ session: number }>;
  command(command: MpvCommand): boolean;
  stop(): void;
  dispose(): void;
  onPlaybackStarted?: () => void;
}

export interface PlayerRuntimeIpcDependencies {
  logger: Logger;
  mpv: MpvRuntimePort;
  mediaRuntimes: MediaRuntimePort;
  plugins: PlaybackPluginPort;
  settings: PlaybackSettingsPort;
  engines: PlayerEnginePort;
  onPlaybackStarted(): void;
  notifyPlayerWindowState(open: boolean): void;
  onMediaState?(state: unknown, isPlayer: boolean): void;
}

function windowOf(event: IpcMainInvokeEvent): BrowserWindow | null {
  return BrowserWindow.fromWebContents(event.sender);
}

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const validateRuntime: IpcArgumentsValidator = ([runtime]) => runtime === 'mpv' || runtime === 'ffmpeg' ? undefined : '不支持的媒体组件';
const validatePlayerStart: IpcArgumentsValidator = ([value]) => {
  if (!isRecord(value) || typeof value.url !== 'string' || !value.url.trim() || value.url.length > 16384) return '播放器启动地址无效';
  for (const key of ['reuseSession', 'live', 'paused'] as const) {
    if (value[key] !== undefined && typeof value[key] !== 'boolean') return `播放器${key}参数无效`;
  }
  if (value.startTime !== undefined && (typeof value.startTime !== 'number' || !Number.isFinite(value.startTime) || value.startTime < 0 || value.startTime > 1e9)) return '起播位置无效';
  if (value.volume !== undefined && (typeof value.volume !== 'number' || !Number.isFinite(value.volume) || value.volume < 0 || value.volume > 1)) return '音量参数无效';
  if (value.rate !== undefined && (typeof value.rate !== 'number' || !Number.isFinite(value.rate) || value.rate < 0.25 || value.rate > 4)) return '播放速度无效';
  for (const key of ['spdif', 'fit'] as const) if (value[key] !== undefined && (typeof value[key] !== 'string' || value[key].length > 128)) return `${key}参数无效`;
  if (value.shaders !== undefined && (!Array.isArray(value.shaders) || value.shaders.length > 64 || value.shaders.some((path) => typeof path !== 'string' || !path.trim() || path.length > 4096))) return '着色器列表无效';
  return undefined;
};
const validateEngineStart: IpcArgumentsValidator = ([value]) =>
  validatePlayerStart([value]) ?? (isRecord(value) && (value.engineId === undefined || (typeof value.engineId === 'string' && value.engineId.length <= 128))
    ? undefined : '播放器内核标识无效');
const validateEngineId: IpcArgumentsValidator = ([id]) =>
  typeof id === 'string' && id.trim().length > 0 && id.length <= 128 ? undefined : '播放器内核标识无效';
const validateEngineEnable: IpcArgumentsValidator = ([value]) =>
  isRecord(value) && typeof value.id === 'string' && value.id.trim().length > 0 && value.id.length <= 128
    && typeof value.enabled === 'boolean' ? undefined : '播放器内核开关参数无效';
const validatePlayerCommand: IpcArgumentsValidator = ([command]) => {
  if (!isRecord(command) || typeof command.type !== 'string') return '播放器命令无效';
  const type = command.type;
  if (type === 'play' || type === 'pause' || type === 'sub-clear') return undefined;
  if (type === 'sr-mode' || type === 'sr-render-status') return isSrMode(command.value) ? undefined : '超分档位无效';
  if (type === 'glsl-shaders') return Array.isArray(command.value) && command.value.length <= 64
    && command.value.every((path) => typeof path === 'string' && path.length <= 4096) ? undefined : '着色器列表无效';
  if (type === 'fit' || type === 'audio-spdif') return typeof command.value === 'string' && command.value.length <= 128 ? undefined : '播放器选项无效';
  if (type === 'sub-add') return typeof command.text === 'string' && command.text.length <= 5_000_000
    && (command.fileName === undefined || (typeof command.fileName === 'string' && command.fileName.length <= 256)) ? undefined : '字幕内容无效';
  if (['seek', 'volume', 'rate', 'sub-font', 'sub-pos', 'aid', 'sid'].includes(type)) {
    if (typeof command.value !== 'number' || !Number.isFinite(command.value)) return '播放器数值参数无效';
    const [min, max] = type === 'volume' ? [0, 1] : type === 'rate' ? [0.25, 4]
      : type === 'sub-pos' ? [0, 100] : type === 'sub-font' ? [1, 200]
      : type === 'seek' ? [-1e9, 1e9] : [-1, 10000];
    return command.value >= min && command.value <= max ? undefined : '播放器数值参数超出范围';
  }
  return '未知播放器命令';
};

/** Playback-runtime IPC adapter. Policies and state transitions remain in the runtime services. */
export function registerPlayerRuntimeIpc({
  logger,
  mpv,
  mediaRuntimes,
  plugins,
  settings,
  engines,
  onPlaybackStarted,
  notifyPlayerWindowState,
  onMediaState,
}: PlayerRuntimeIpcDependencies): void {
  app.on('before-quit', () => mediaRuntimes.cancel());

  const notifyPlaybackStarted = () => {
    startPlayMemWatch();
    try { onPlaybackStarted(); } catch { /* ignore */ }
  };
  mpv.onPlaybackStarted = notifyPlaybackStarted;
  engines.onPlaybackStarted = notifyPlaybackStarted;

  registerHandler(IPC.MEDIA_RUNTIME_STATUS, () => mediaRuntimes.status(), logger);
  registerHandler(IPC.MEDIA_RUNTIME_INSTALL, async (_event: unknown, runtime: unknown) => {
    if (runtime !== 'mpv' && runtime !== 'ffmpeg') throw new Error('不支持的媒体组件');
    return mediaRuntimes.install(runtime);
  }, logger, validateRuntime);
  registerHandler(IPC.MEDIA_RUNTIME_CANCEL, () => mediaRuntimes.cancel(), logger);
  registerHandler(IPC.MPV_STATUS, () => mpv.status(), logger);
  registerHandler(IPC.MPV_START, async (event: IpcMainInvokeEvent, options: MpvStartOptions) => {
    const window = windowOf(event);
    if (!window) throw new Error('播放器窗口不存在（mpv 无法嵌入）');
    const base = options || ({ url: '' } as MpvStartOptions);
    const shaders = await plugins.srShaders(settings.settings.srMode);
    return mpv.start(window, shaders.length ? { ...base, shaders } : base);
  }, logger, validatePlayerStart);
  registerHandler(IPC.MPV_CMD, async (_event: unknown, command: MpvCommand) => {
    if (command?.type === 'sr-render-status') {
      if (command.value === 'off') return { ok: true, renderStatus: { state: 'disabled' } } satisfies MpvCommandResult;
      const shaders = await plugins.srShaders(command.value as SrMode);
      if (!shaders.length) {
        return { ok: false, renderStatus: { state: 'unavailable', detail: '当前档位没有可加载的着色器文件。' } } satisfies MpvCommandResult;
      }
      if (!mpv.readShaderRenderStatus) {
        return { ok: false, renderStatus: { state: 'unsupported', detail: '当前播放器适配器不支持渲染 pass 查询。' } } satisfies MpvCommandResult;
      }
      const renderStatus = await mpv.readShaderRenderStatus(shaders);
      return { ok: true, renderStatus } satisfies MpvCommandResult;
    }
    if (command?.type === 'sr-mode') {
      const shaders = await plugins.srShaders(command.value as SrMode);
      if (mpv.replaceShaders) {
        const acknowledged = await mpv.replaceShaders(shaders);
        return { ok: acknowledged, acknowledged } satisfies MpvCommandResult;
      }
      // Legacy adapters can write the command but cannot confirm MPV accepted it.
      return { ok: mpv.command({ type: 'glsl-shaders', value: shaders }), acknowledged: false } satisfies MpvCommandResult;
    }
    return { ok: mpv.command(command) } satisfies MpvCommandResult;
  }, logger, validatePlayerCommand);
  registerHandler(IPC.MPV_STOP, () => {
    mpv.stop();
    return { ok: true };
  }, logger);

  const listEngines = async (): Promise<PlayerEngineView[]> => {
    const status = mpv.status();
    const builtIn: PlayerEngineView[] = [
      {
        id: 'html5',
        pluginId: 'builtin',
        pluginName: '内置',
        label: '内置（HTML5）',
        capabilities: ['seek', 'rate', 'fit', 'tracks', 'subtitle'],
        ready: true,
      },
      {
        id: 'mpv',
        pluginId: 'builtin',
        pluginName: '内置',
        label: 'MPV（内置）',
        capabilities: ['seek', 'rate', 'fit', 'tracks', 'subtitle'],
        ready: status.available,
        ...(status.available ? { path: status.path } : { note: status.note }),
      },
    ];
    return [...builtIn, ...(await plugins.playerEngines())];
  };

  registerHandler(IPC.ENGINE_LIST, () => listEngines(), logger);
  registerHandler(IPC.ENGINE_STATUS, async (_event: unknown, id: string) => {
    const engine = (await listEngines()).find((candidate) => candidate.id === id);
    return engine
      ? { id: engine.id, ready: engine.ready, path: engine.path, note: engine.note }
      : { id, ready: false, note: '未找到该内核' };
  }, logger, validateEngineId);
  registerHandler(IPC.ENGINE_ENABLE, (_event: unknown, args: { id?: string; enabled?: boolean }) => {
    const id = String(args?.id || '');
    if (!id) return { ok: false, reason: '参数不完整' };
    const enabled = !!args?.enabled;
    settings.update({ engineEnabled: { ...settings.settings.engineEnabled, [id]: enabled } });
    if (!enabled && engines.running && engines.currentId === id) engines.stop();
    return { ok: true };
  }, logger, validateEngineEnable);
  registerHandler(IPC.ENGINE_START, async (event: IpcMainInvokeEvent, args: MpvStartOptions & { engineId?: string }) => {
    const window = windowOf(event);
    if (!window) throw new Error('播放器窗口不存在（引擎无法嵌入）');
    const id = String((args as { engineId?: unknown })?.engineId || '');
    if (!id.startsWith('engine:')) return { ok: false, reason: '该内核不是插件内核（无需 engine:start）' };
    if (settings.settings.engineEnabled[id] !== true) {
      return { ok: false, reason: '该内核未启用（请在配置页「插件播放内核」中开启）' };
    }
    const spec: EngineLaunchSpec | null = await plugins.playerEngineSpec(id);
    if (!spec) throw new Error('该内核未就绪（插件未安装 / 已停用 / 可执行文件缺失）');
    const options = { ...args } as MpvStartOptions & { engineId?: string };
    delete options.engineId;
    const result = await engines.start(window, spec, options);
    return { ok: true, session: result.session };
  }, logger, validateEngineStart);
  registerHandler(IPC.ENGINE_CMD, (_event: unknown, command: MpvCommand) => ({ ok: engines.command(command) }), logger, validatePlayerCommand);
  registerHandler(IPC.ENGINE_STOP, () => {
    engines.stop();
    return { ok: true };
  }, logger);

  onPlayerWindowClosed(() => mpv.dispose());
  onPlayerWindowClosed(() => engines.dispose());
  onPlayerWindowClosed(() => notifyPlayerWindowState(false));
  app.on('will-quit', () => {
    try {
      mpv.dispose();
    } catch {
      // Process may already be gone during application shutdown.
    }
  });

  ipcMain.on(IPC.MEDIA_STATE, (event, state: unknown) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    const isPlayer = isPlayerWindow(window);
    noteMediaState(event.sender.id, isPlayer ? 'player' : window ? 'main' : 'gone', state);
    const eventType = (state && typeof state === 'object' ? (state as { event?: unknown }).event : '') as string;
    if (isPlayer && (eventType === 'play' || eventType === 'playing')) {
      notifyPlaybackStarted();
    }
    onMediaState?.(state, isPlayer);
  });
}
