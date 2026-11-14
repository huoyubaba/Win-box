import { extractBaiduInnerName, extractBaiduShare, isBaiduSharePlay } from '../../net/baiduTransfer';
import { extractEpisodeFid, extractEpisodeName } from '../../net/quarkTransfer';
import type { NativeDriveSharePorts } from '../NativeDriveSharePlayback';
import type { PanShareResolverStrategy, PanShareResolutionOutcome } from './PanShareResolverStrategy';

export class BaiduShareResolverStrategy implements PanShareResolverStrategy {
  readonly provider = 'baidu' as const;

  matches(id: string, _flag?: string): boolean {
    return isBaiduSharePlay(id);
  }

  async resolveDirectShare(id: string, flag: string, ports: NativeDriveSharePorts): Promise<PanShareResolutionOutcome> {
    const cookie = ports.cookie('baidu');
    if (!cookie) return { result: null, failure: '未绑定百度账号（Cookie 缺失）' };
    const share = extractBaiduShare(id);
    if (!share) return { result: null, failure: '' };
    try {
      const transfer = await ports.resolveBaiduShare(share.short, share.pwd, cookie, {
        innerFid: extractEpisodeFid(id),
        innerName: extractBaiduInnerName(id) || extractEpisodeName(id),
      });
      if (transfer.path) {
        ports.enqueueCleanup({ provider: 'baidu', cookie, pdirFid: '', fid: '', path: transfer.path });
      }
      if (transfer.ok && transfer.url) {
        ports.logger.i(`baiduTransfer 直链 ok（${transfer.path || ''}）`);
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
      ports.logger.w(`baiduTransfer 未成功(${reason})，回退蜘蛛`);
      return { result: null, failure: reason };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      ports.logger.w(`baiduTransfer 异常回退: ${reason}`);
      return { result: null, failure: reason };
    }
  }
}
