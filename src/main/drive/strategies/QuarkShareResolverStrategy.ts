import { extractEpisodeFid, extractEpisodeName, extractQuarkShare, isQuarkSharePlay } from '../../net/quarkTransfer';
import type { NativeDriveSharePorts } from '../NativeDriveSharePlayback';
import type { PanShareResolverStrategy, PanShareResolutionOutcome } from './PanShareResolverStrategy';

export class QuarkShareResolverStrategy implements PanShareResolverStrategy {
  readonly provider = 'quark' as const;

  matches(id: string, flag?: string): boolean {
    return isQuarkSharePlay(id, flag);
  }

  async resolveDirectShare(id: string, flag: string, ports: NativeDriveSharePorts): Promise<PanShareResolutionOutcome> {
    const cookie = ports.cookie('quark');
    if (!cookie) return { result: null, failure: '未绑定夸克账号（Cookie 缺失）' };
    const share = extractQuarkShare(id, flag);
    if (!share?.sId) return { result: null, failure: '' };
    try {
      const transfer = await ports.resolveQuarkShare(share.sId, cookie, {
        passcode: share.passcode || '',
        innerFid: extractEpisodeFid(id),
        innerName: extractEpisodeName(id),
      });
      if (transfer.ok && transfer.url) {
        ports.logger.i(`quarkTransfer 直链 ok: ${transfer.url.slice(0, 90)}...`);
        if (transfer.fid) {
          ports.enqueueCleanup({
            cookie,
            pdirFid: transfer.pdirFid || '',
            dirFid: transfer.pdirFid || '',
            fid: transfer.fid,
          });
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
      ports.logger.w(`quarkTransfer 未成功(${reason})，回退蜘蛛`);
      return { result: null, failure: reason };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      ports.logger.w(`quarkTransfer 异常回退: ${reason}`);
      return { result: null, failure: reason };
    }
  }
}
