import { describe, expect, it, vi } from 'vitest';
import { NativeDriveSharePlayback, type NativeDriveSharePorts } from '../src/main/drive/NativeDriveSharePlayback';
import { DriveProviderRegistry, type PanShareResolverStrategy } from '../src/main/drive/strategies/PanShareResolverStrategy';
import { QuarkShareResolverStrategy } from '../src/main/drive/strategies/QuarkShareResolverStrategy';
import { UcShareResolverStrategy } from '../src/main/drive/strategies/UcShareResolverStrategy';
import { BaiduShareResolverStrategy } from '../src/main/drive/strategies/BaiduShareResolverStrategy';

function mockPorts(overrides: Partial<NativeDriveSharePorts> = {}): NativeDriveSharePorts {
  return {
    cookie: vi.fn(() => 'mock-cookie'),
    resolveQuarkShare: vi.fn(async () => ({ url: 'https://cdn.quark.cn/video.mp4', header: {}, ok: true })),
    resolveUcShare: vi.fn(async () => ({ url: 'https://cdn.uc.cn/video.mp4', header: {}, ok: true })),
    resolveBaiduShare: vi.fn(async () => ({ url: 'https://cdn.baidu.com/video.mp4', header: {}, ok: true })),
    resolveKnownShareFile: vi.fn(async () => null),
    isQuarkPanProxy: vi.fn(() => false),
    isBaiduDescriptor: vi.fn(() => false),
    enqueueCleanup: vi.fn(),
    wrapUrl: vi.fn((url: string) => url),
    logger: { i: vi.fn(), w: vi.fn() },
    ...overrides,
  };
}

describe('DriveProviderStrategy & DriveProviderRegistry (OCP)', () => {
  it('registers strategies and retrieves by provider name', () => {
    const registry = new DriveProviderRegistry();
    const quark = new QuarkShareResolverStrategy();
    const uc = new UcShareResolverStrategy();
    const baidu = new BaiduShareResolverStrategy();

    registry.register(quark);
    registry.register(uc);
    registry.register(baidu);

    expect(registry.get('quark')).toBe(quark);
    expect(registry.get('uc')).toBe(uc);
    expect(registry.get('baidu')).toBe(baidu);
    expect(registry.getAll()).toHaveLength(3);
  });

  it('allows custom drive strategies to be added without modifying NativeDriveSharePlayback', async () => {
    const registry = new DriveProviderRegistry();
    let customCalled = false;

    const customStrategy: PanShareResolverStrategy = {
      provider: 'quark',
      matches: (id) => id.includes('custom-cloud'),
      resolveDirectShare: async () => {
        customCalled = true;
        return {
          result: {
            parse: 0,
            url: 'https://custom-cloud.example/play.m3u8',
            playUrl: '',
            flag: 'custom',
            header: {},
            jx: 0,
          },
          failure: '',
        };
      },
    };

    registry.register(customStrategy);
    const ports = mockPorts();
    const playback = new NativeDriveSharePlayback(ports, registry);

    const outcome = await playback.resolve('https://custom-cloud.example/share/12345', 'custom');
    expect(customCalled).toBe(true);
    expect(outcome.result?.url).toBe('https://custom-cloud.example/play.m3u8');
  });

  it('passes existing NativeDriveSharePlayback tests with default registry', async () => {
    const ports = mockPorts();
    const playback = new NativeDriveSharePlayback(ports);
    const id = 'https://pan.quark.cn/s/share123';

    const recovery = await playback.resolve(id, 'main', true);
    expect(recovery.result?.message).toContain('自动换源跳过');

    const result = await playback.resolve(id, 'main');
    expect(ports.resolveKnownShareFile).toHaveBeenCalled();
    expect(result).toBeDefined();
  });
});
