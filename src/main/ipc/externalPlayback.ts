import type { Logger } from '../../shared/types';
import { IPC } from '../../shared/ipc-channels';
import { registerHandler, type IpcArgumentsValidator } from '../util/ipcGuard';
import type { ExternalPlayer } from '../torrent/externalPlayer';
import type { ExternalPlaybackRequest, ExternalPlaybackResult } from '../torrent/ExternalPlayback';

interface ExternalPlaybackPort {
  magnetPlayers(): ExternalPlayer[];
  vodPlayers(): ExternalPlayer[];
  openVod(request: ExternalPlaybackRequest): Promise<ExternalPlaybackResult>;
  openWebDav(url: string): Promise<ExternalPlaybackResult>;
}

export interface ExternalPlaybackIpcDependencies {
  logger: Logger;
  playback: ExternalPlaybackPort;
}

const validateVodRequest: IpcArgumentsValidator = ([value]) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '外部播放参数必须是对象';
  const request = value as Record<string, unknown>;
  if (request.url !== undefined && (typeof request.url !== 'string' || !request.url.trim() || request.url.length > 16384)) return '播放地址无效';
  if (request.path !== undefined && (typeof request.path !== 'string' || request.path.length > 4096)) return '播放器路径无效';
  if (request.seek !== undefined && (typeof request.seek !== 'number' || !Number.isFinite(request.seek) || request.seek < 0 || request.seek > 1e9)) return '起播位置无效';
  return undefined;
};
const validateUrl: IpcArgumentsValidator = ([url]) =>
  typeof url === 'string' && url.trim().length > 0 && url.length <= 16384 ? undefined : '播放地址无效';

/** Bridges renderer requests to the external-playback use case. */
export function registerExternalPlaybackIpc({ logger, playback }: ExternalPlaybackIpcDependencies): void {
  const playerChoices = (players: ExternalPlayer[]) =>
    players.map(({ id, name, path }) => ({ id, name, path }));

  registerHandler(IPC.BT_DETECT_PLAYERS, () => playerChoices(playback.magnetPlayers()), logger);
  registerHandler(IPC.VOD_DETECT_PLAYERS, () => playerChoices(playback.vodPlayers()), logger);
  registerHandler(IPC.VOD_OPEN_EXTERNAL, (_event: unknown, request: ExternalPlaybackRequest) =>
    playback.openVod(request), logger, validateVodRequest);
  registerHandler(IPC.DAV_OPEN_EXTERNAL, (_event: unknown, url: string) => playback.openWebDav(url), logger, validateUrl);
}
