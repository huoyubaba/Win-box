import { extractEpisodeFid, extractEpisodeName } from '../../net/quarkTransfer';
import { extractUcShare, isUcSharePlay } from '../../net/ucTransfer';
import type { NativeDriveSharePorts } from '../NativeDriveSharePlayback';
import type { PanShareResolverStrategy, PanShareResolutionOutcome } from './PanShareResolverStrategy';

export class UcShareResolverStrategy implements PanShareResolverStrategy {
  readonly provider = 'uc' as const;

  matches(id: string, _flag?: string): boolean {
    return isUcSharePlay(id);
  }

  async resolveDirectShare(id: string, flag: string, ports: NativeDriveSharePorts): Promise<PanShareResolutionOutcome> {
    const cookie = ports.cookie('uc');
    const share = extractUcShare(id, flag);
    if (!cookie) return { result: null, failure: '未绑定 UC 账号（Cookie 缺失）' };
    if (!share) return { result: null, failure: '' };
    try {
      const transfer = await ports.resolveUcShare(share.pwdId, share.passcode, cookie, {
        innerFid: extractEpisodeFid(id),
        innerName: extractEpisodeName(id),
      });
      if (transfer.ok && transfer.url) {
        ports.logger.i(`ucTransfer 直链 ok: ${transfer.url.slice(0, 90)}...`);
        if (transfer.fid) {
          ports.enqueueCleanup({ provider: 'uc', cookie, pdirFid: transfer.pdirFid || '', fid: transfer.fid });
        }
        return {
          result: {
            parse: 0,
            url: ports.wrapUrl(transfer.url, transfer.header || {}),
            playUrl: '',
            flag,
            header: transfer.header || {},
            jx: 0,
          },
          failure: '',
        };
      }
      const reason = transfer.reason || '未知原因';
      ports.logger.w(`ucTransfer 未成功(${reason})，回退蜘蛛`);
      return { result: null, failure: reason };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      ports.logger.w(`ucTransfer 异常回退: ${reason}`);
      return { result: null, failure: reason };
    }
  }
}
