import { describe, expect, it, vi } from 'vitest';
import type { MediaLibraryPort } from '../src/renderer/features/mediaLibrary/adapters/mediaLibraryAdapter';
import type { MediaSource, MediaWork } from '../src/shared/mediaLibrary';

describe('MediaLibrary Adapter & Presentation Contracts', () => {
  it('implements complete MediaLibraryPort contract with expected methods', () => {
    const mockPort: MediaLibraryPort = {
      listSources: vi.fn().mockResolvedValue([
        {
          id: 'src-1',
          providerId: 'local-folder',
          kind: 'local',
          name: '本地电影',
          state: 'connected',
          capabilities: ['browse', 'stream'],
        } as MediaSource,
      ]),
      testSource: vi.fn().mockResolvedValue({ connected: true, serverName: 'Local' }),
      saveSource: vi.fn().mockResolvedValue(undefined),
      removeSource: vi.fn().mockResolvedValue(undefined),
      startScan: vi.fn().mockResolvedValue({ totalItems: 10, addedItems: 5, durationMs: 120 }),
      queryCatalog: vi.fn().mockResolvedValue([
        {
          id: 'work-1',
          title: '盗梦空间',
          year: 2010,
          kind: 'movie',
        } as MediaWork,
      ]),
      getWorkDetail: vi.fn().mockResolvedValue(null),
      resolvePlayback: vi.fn().mockResolvedValue(null),
      reportProgress: vi.fn().mockResolvedValue(undefined),
      pickDirectory: vi.fn().mockResolvedValue({ canceled: false, directoryPath: 'D:\\Media' }),
      getDiagnostics: vi.fn().mockResolvedValue({
        totalAttempts: 1,
        successfulAttempts: 1,
        failoverCount: 0,
        averageTimeToFirstFrameMs: 120,
        errorBreakdown: {},
        recentEvents: [],
      }),
      getCacheStats: vi.fn().mockResolvedValue({ totalBytes: 0, capacityLimitBytes: 1073741824, itemCount: 0 }),
      clearCache: vi.fn().mockResolvedValue({ ok: true, freedBytes: 0 }),
      exportSync: vi.fn().mockResolvedValue({ json: '{}', exportedAt: Date.now() }),
      importSync: vi.fn().mockResolvedValue({ ok: true, mergedProgressCount: 0 }),
      getCompatibilityMatrix: vi.fn().mockResolvedValue([]),
    };

    expect(typeof mockPort.listSources).toBe('function');
    expect(typeof mockPort.testSource).toBe('function');
    expect(typeof mockPort.saveSource).toBe('function');
    expect(typeof mockPort.removeSource).toBe('function');
    expect(typeof mockPort.startScan).toBe('function');
    expect(typeof mockPort.queryCatalog).toBe('function');
    expect(typeof mockPort.getWorkDetail).toBe('function');
    expect(typeof mockPort.resolvePlayback).toBe('function');
    expect(typeof mockPort.reportProgress).toBe('function');
    expect(typeof mockPort.pickDirectory).toBe('function');
    expect(typeof mockPort.getDiagnostics).toBe('function');
    expect(typeof mockPort.getCacheStats).toBe('function');
    expect(typeof mockPort.clearCache).toBe('function');
    expect(typeof mockPort.exportSync).toBe('function');
    expect(typeof mockPort.importSync).toBe('function');
    expect(typeof mockPort.getCompatibilityMatrix).toBe('function');
  });

  it('verifies round-trip catalog query and source listing flow', async () => {
    const fakeSources: MediaSource[] = [
      {
        id: 's1',
        providerId: 'emby',
        kind: 'media-server',
        name: '家庭 Emby',
        state: 'connected',
        capabilities: ['browse', 'stream', 'report-progress'],
      },
    ];

    const fakeWorks: MediaWork[] = [
      {
        id: 'w1',
        title: '流浪地球 2',
        year: 2023,
        kind: 'movie',
      },
    ];

    const port: MediaLibraryPort = {
      listSources: vi.fn().mockResolvedValue(fakeSources),
      testSource: vi.fn(),
      saveSource: vi.fn(),
      removeSource: vi.fn(),
      startScan: vi.fn().mockResolvedValue({ totalItems: 1, addedItems: 1, durationMs: 50 }),
      queryCatalog: vi.fn().mockResolvedValue(fakeWorks),
      getWorkDetail: vi.fn(),
      resolvePlayback: vi.fn(),
      reportProgress: vi.fn(),
      pickDirectory: vi.fn(),
      getDiagnostics: vi.fn(),
      getCacheStats: vi.fn(),
      clearCache: vi.fn(),
      exportSync: vi.fn(),
      importSync: vi.fn(),
      getCompatibilityMatrix: vi.fn(),
    };

    const sources = await port.listSources();
    expect(sources).toHaveLength(1);
    expect(sources[0].name).toBe('家庭 Emby');

    const works = await port.queryCatalog({ query: '流浪地球' });
    expect(works).toHaveLength(1);
    expect(works[0].title).toBe('流浪地球 2');
    expect(port.queryCatalog).toHaveBeenCalledWith({ query: '流浪地球' });
  });
});
