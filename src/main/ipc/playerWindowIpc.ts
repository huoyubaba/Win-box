import type { PlayerEpisodeSwitch } from '../../shared/playerEpisode';
import { IPC } from '../../shared/ipc-channels';
import type { Logger } from '../../shared/types';
import type { PlayerInit } from '../player/PlayerWindow';
import { registerHandler, type IpcArgumentsValidator } from '../util/ipcGuard';

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const validatePlayerInit: IpcArgumentsValidator = ([value]) => {
  if (!isRecord(value) || typeof value.key !== 'string' || value.key.length > 512
    || typeof value.flag !== 'string' || value.flag.length > 512
    || !Array.isArray(value.episodes) || value.episodes.length > 20000
    || !value.episodes.every((episode) => isRecord(episode) && typeof episode.name === 'string' && episode.name.length <= 1024
      && typeof episode.url === 'string' && episode.url.length > 0 && episode.url.length <= 16384)
    || typeof value.title !== 'string' || value.title.length > 1024
    || typeof value.lastUrl !== 'string' || value.lastUrl.length > 16384
    || typeof value.lastName !== 'string' || value.lastName.length > 1024) return '播放器初始化参数无效';
  if (value.epIndex !== undefined && (!Number.isSafeInteger(value.epIndex) || Number(value.epIndex) < 0 || Number(value.epIndex) >= value.episodes.length)) return '播放集数索引无效';
  if (value.startTime !== undefined && (typeof value.startTime !== 'number' || !Number.isFinite(value.startTime) || value.startTime < 0 || value.startTime > 1e9)) return '起播位置无效';
  if (value.playbackKind !== undefined && !['vod', 'live', 'live-catchup', 'storage'].includes(String(value.playbackKind))) return '播放类型无效';
  return undefined;
};
const validateEpisodeSwitch: IpcArgumentsValidator = ([value]) => {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value >= 0 ? undefined : '播放集数索引无效';
  if (!isRecord(value) || typeof value.key !== 'string' || value.key.length > 512 || typeof value.vodId !== 'string' || value.vodId.length > 512
    || typeof value.flag !== 'string' || value.flag.length > 512 || !Array.isArray(value.episodes) || value.episodes.length > 20000
    || !value.episodes.every((episode) => isRecord(episode) && typeof episode.name === 'string' && episode.name.length <= 1024
      && typeof episode.url === 'string' && episode.url.length > 0 && episode.url.length <= 16384)
    || !Number.isSafeInteger(value.epIndex) || Number(value.epIndex) < 0 || Number(value.epIndex) >= value.episodes.length) return '切集参数无效';
  return undefined;
};
const validateBoolean: IpcArgumentsValidator = ([value]) => typeof value === 'boolean' ? undefined : '窗口状态参数必须是布尔值';

/** Window operations exposed to the IPC adapter; renderer input stays at this boundary. */
export interface PlayerWindowPort {
  open(init: PlayerInit): void;
  switchEpisode(request: number | PlayerEpisodeSwitch): boolean;
  isOpen(): boolean;
  resendInit(): void;
  setMini(mini: boolean): void;
  isMini(): boolean;
  setFullscreen(fullscreen: boolean): Promise<boolean>;
  isFullscreen(): boolean;
  setResizable(resizable: boolean): boolean;
  close(): void;
}

export function registerPlayerWindowIpc(
  player: PlayerWindowPort,
  logger: Logger,
  notifyWindowState: (open: boolean) => void,
): void {
  registerHandler(IPC.PLAYER_OPEN, (_event, init: PlayerInit) => {
    player.open(init);
    notifyWindowState(true);
    return { ok: true };
  }, logger, validatePlayerInit);
  registerHandler(IPC.PLAYER_SWITCH_EP, (_event, request: number | PlayerEpisodeSwitch) => ({
    switched: player.switchEpisode(request),
  }), logger, validateEpisodeSwitch);
  registerHandler(IPC.PLAYER_IS_OPEN, () => ({ open: player.isOpen() }), logger);
  registerHandler(IPC.PLAYER_READY, () => {
    player.resendInit();
    return { ok: true };
  }, logger);
  registerHandler(IPC.PLAYER_SET_MINI, (_event, mini: boolean) => {
    player.setMini(mini);
    return { mini: player.isMini() };
  }, logger, validateBoolean);
  registerHandler(IPC.PLAYER_IS_MINI, () => ({ mini: player.isMini() }), logger);
  registerHandler(IPC.PLAYER_SET_FULLSCREEN, async (_event, fullscreen: boolean) => ({
    fullscreen: await player.setFullscreen(fullscreen),
  }), logger, validateBoolean);
  registerHandler(IPC.PLAYER_IS_FULLSCREEN, () => ({ fullscreen: player.isFullscreen() }), logger);
  registerHandler(IPC.PLAYER_SET_RESIZABLE, (_event, resizable: boolean) => ({
    resizable: player.setResizable(!!resizable),
  }), logger, validateBoolean);
  registerHandler('player:close', () => {
    player.close();
    return { ok: true };
  }, logger);
}
