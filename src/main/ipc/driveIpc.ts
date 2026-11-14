import { IPC } from '../../shared/ipc-channels';
import type { QrPollResult, QrSession } from '../net/qr';
import type { Logger } from '../../shared/types';
import type { DriveCredentialProbeResult } from '../../shared/driveCredential';
import { registerHandler, type IpcArgumentsValidator } from '../util/ipcGuard';

const validProvider = (value: unknown): value is string => typeof value === 'string' && /^[a-z][a-z0-9_-]{0,31}$/i.test(value);
const validateProvider: IpcArgumentsValidator = ([provider]) => validProvider(provider) ? undefined : '网盘类型无效';
const validateDriveSet: IpcArgumentsValidator = ([args]) => !!args && typeof args === 'object' && !Array.isArray(args)
  && validProvider((args as Record<string, unknown>).provider)
  && typeof (args as Record<string, unknown>).token === 'string'
  && ((args as Record<string, unknown>).token as string).length <= 65536
  ? undefined : '网盘凭据参数无效';
const validateQrPoll: IpcArgumentsValidator = ([provider, sid]) => validProvider(provider)
  && typeof sid === 'string' && sid.trim().length > 0 && sid.length <= 8192 ? undefined : '扫码会话参数无效';

/** Consumer-owned contract for account credentials and QR login operations. */
export interface DriveIpcPort {
  list(): Record<string, string>;
  set(provider: string, token: string): void;
  remove(provider: string): void;
  probeCredential(provider: string): Promise<DriveCredentialProbeResult>;
  createQr(provider?: string): Promise<QrSession>;
  pollQr(provider: string, sessionId: string): Promise<QrPollResult>;
  webLogin(provider: string): Promise<void>;
  ucTvStatus(): { bound: boolean };
  createUcTvQr(): Promise<{ imageDataUrl: string }>;
  pollUcTvQr(): Promise<{ state: 'wait' | 'ok' | 'expired' | 'error'; hint?: string }>;
  removeUcTv(): void;
}

export function registerDriveIpc(accounts: DriveIpcPort, logger: Logger): void {
  registerHandler(IPC.DRIVE_GET, () => accounts.list(), logger);
  registerHandler(IPC.DRIVE_SET, (_e: unknown, args: { provider: string; token: string }) => accounts.set(args.provider, args.token), logger, validateDriveSet);
  registerHandler(IPC.DRIVE_REMOVE, (_e: unknown, provider: string) => accounts.remove(provider), logger, validateProvider);
  registerHandler(IPC.DRIVE_PROBE, (_e: unknown, provider: string) => accounts.probeCredential(provider), logger, validateProvider);
  registerHandler(IPC.DRIVE_QR_CREATE, (_e: unknown, provider?: string) => accounts.createQr(provider), logger, ([value]) => value === undefined || validProvider(value) ? undefined : '网盘类型无效');
  registerHandler(IPC.DRIVE_QR_POLL, (_e: unknown, provider: string, sid: string) => accounts.pollQr(provider, sid), logger, validateQrPoll);
  registerHandler(IPC.DRIVE_WEB_LOGIN, (_e: unknown, provider: string) => accounts.webLogin(provider), logger, validateProvider);
  registerHandler(IPC.DRIVE_UC_TV_STATUS, () => accounts.ucTvStatus(), logger);
  registerHandler(IPC.DRIVE_UC_TV_QR_CREATE, () => accounts.createUcTvQr(), logger);
  registerHandler(IPC.DRIVE_UC_TV_QR_POLL, () => accounts.pollUcTvQr(), logger);
  registerHandler(IPC.DRIVE_UC_TV_REMOVE, () => accounts.removeUcTv(), logger);
}
