import type { PlayResult, Logger } from '../../shared/types';
import { driveProviderLabel } from '../../shared/driveProvider';
import { extractBaiduSharedFile } from '../net/baiduTransfer';
import { isQuarkSharePlay } from '../net/quarkTransfer';
import { extractUcShare, isUcSharePlay } from '../net/ucTransfer';
import { unsupportedNestedProvider } from '../net/driveDescriptor';
import { DriveProviderRegistry } from './strategies/PanShareResolverStrategy';
import { QuarkShareResolverStrategy } from './strategies/QuarkShareResolverStrategy';
import { UcShareResolverStrategy } from './strategies/UcShareResolverStrategy';
import { BaiduShareResolverStrategy } from './strategies/BaiduShareResolverStrategy';

export type NativeDriveProvider = 'quark' | 'uc' | 'baidu';
interface TransferResult {
  url: string;
  header: Record<string, string>;
  ok: boolean;
  reason?: string;
  fid?: string;
  pdirFid?: string;
  path?: string;
}

export interface NativeDriveShareOutcome {
  result: PlayResult | null;
  failures: Record<NativeDriveProvider, string>;
}

type TransferOptions = { innerFid?: string; innerName?: string; passcode?: string };
type CleanupRecord = {
  provider?: NativeDriveProvider;
  cookie: string;
  pdirFid: string;
  fid: string;
  dirFid?: string;
  path?: string;
};

/** Infrastructure boundary used by native share resolution. */
export interface NativeDriveSharePorts {
  cookie(provider: NativeDriveProvider): string;
  resolveQuarkShare(shareId: string, cookie: string, options: TransferOptions): Promise<TransferResult>;
  resolveUcShare(shareId: string, passcode: string, cookie: string, options: TransferOptions): Promise<TransferResult>;
  resolveBaiduShare(shareId: string, passcode: string, cookie: string, options: TransferOptions): Promise<TransferResult>;
  resolveKnownShareFile(url: string, flag: string, provider: NativeDriveProvider, episodeId: string, failures: string[]): Promise<PlayResult | null>;
  isQuarkPanProxy(url: string): boolean;
  isBaiduDescriptor(url: string): boolean;
  enqueueCleanup(record: CleanupRecord): void;
  wrapUrl(url: string, headers: Record<string, string>): string;
  logger: Pick<Logger, 'i' | 'w'>;
}

/** Resolves supported native share links before invoking a spider/JVM. */
export class NativeDriveSharePlayback {
  private readonly registry: DriveProviderRegistry;

  constructor(
    private readonly ports: NativeDriveSharePorts,
    registry?: DriveProviderRegistry,
  ) {
    if (registry) {
      this.registry = registry;
    } else {
      this.registry = new DriveProviderRegistry();
      this.registry.register(new QuarkShareResolverStrategy());
      this.registry.register(new UcShareResolverStrategy());
      this.registry.register(new BaiduShareResolverStrategy());
    }
  }

  async resolve(id: string, flag: string, fastRecovery = false): Promise<NativeDriveShareOutcome> {
    const failures: Record<NativeDriveProvider, string> = { quark: '', uc: '', baidu: '' };
    const unsupported = unsupportedNestedProvider(id);
    if (unsupported) {
      return {
        result: {
          parse: 1,
          url: '',
          playUrl: '',
          flag,
          jx: 0,
          message: `该线路使用「${unsupported}」网盘（桌面端暂不支持解链）——请换夸克 / 百度 / UC 线路再播`,
        },
        failures,
      };
    }

    // Automatic recovery must not enter account-drive transfers: Quark/UC/Baidu
    // may enqueue remote saves and poll for tens of seconds. A user-selected
    // source still uses the full path; recovery continues with the next source.
    if (fastRecovery && this.requiresNativeDriveResolution(id, flag)) {
      this.ports.logger.w('play: 自动换源跳过网盘解链/转存候选，保留手动选择');
      return {
        result: {
          parse: 1,
          url: '',
          playUrl: '',
          flag,
          jx: 0,
          message: '自动换源跳过需要网盘解链或转存的候选；可在备用源列表中手动选择该来源',
        },
        failures,
      };
    }

    // FTY UC descriptors share fields with Quark; the explicit UC shape wins.
    if (extractUcShare(id, flag) && !isUcSharePlay(id)) {
      const misses: string[] = [];
      const result = await this.ports.resolveKnownShareFile(id, flag, 'uc', id, misses);
      if (result) return { result, failures };
      return {
        result: this.failureResult(flag, 'uc', misses.join('；') || '分享文件解链失败'),
        failures,
      };
    }

    if (isQuarkSharePlay(id, flag) || this.ports.isQuarkPanProxy(id)) {
      const misses: string[] = [];
      const result = await this.ports.resolveKnownShareFile(id, flag, 'quark', id, misses);
      if (result) return { result, failures };
      return {
        result: this.failureResult(flag, 'quark', misses.join('；') || '缺少分享或文件信息'),
        failures,
      };
    }

    if (extractBaiduSharedFile(id)) {
      const misses: string[] = [];
      const result = await this.ports.resolveKnownShareFile(id, flag, 'baidu', id, misses);
      if (result) return { result, failures };
      return {
        result: {
          parse: 1,
          url: '',
          playUrl: '',
          flag,
          jx: 0,
          ...(!this.ports.cookie('baidu') ? { needDriveCookieBind: 'baidu' as const } : {}),
          message: `百度网盘取流失败（${misses.join('；') || '分享文件解链失败'}）`,
        },
        failures,
      };
    }

    // Iterate across registered strategies for direct share link resolution (OCP compliance)
    for (const strategy of this.registry.getAll()) {
      if (strategy.matches(id, flag)) {
        // A JSON pan descriptor carries auth state inside the spider and is resolved there.
        if (strategy.provider === 'baidu' && this.ports.isBaiduDescriptor(id)) {
          continue;
        }
        const outcome = await strategy.resolveDirectShare(id, flag, this.ports);
        if (outcome.result) return { result: outcome.result, failures };
        failures[strategy.provider] = outcome.failure;
      }
    }

    return { result: null, failures };
  }

  private requiresNativeDriveResolution(id: string, flag: string): boolean {
    return /[?&]do=pan\b/i.test(id)
      || this.ports.isQuarkPanProxy(id)
      || this.ports.isBaiduDescriptor(id)
      || !!extractBaiduSharedFile(id)
      || !!extractUcShare(id, flag)
      || this.registry.getAll().some((s) => s.matches(id, flag));
  }

  private failureResult(flag: string, provider: NativeDriveProvider, reason: string): PlayResult {
    const cookie = this.ports.cookie(provider);
    return {
      parse: 1,
      url: '',
      playUrl: '',
      flag,
      jx: 0,
      ...(!cookie ? { needDriveCookieBind: provider } : {}),
      message: `${driveProviderLabel(provider)}${provider === 'uc' ? ' 网盘' : '网盘'}取流失败（${reason}）`,
    };
  }
}
