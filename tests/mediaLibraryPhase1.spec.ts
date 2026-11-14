import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalFolderConnector, type LocalFolderFilesystemPort } from '../src/main/mediaLibrary/connectors/LocalFolderConnector';
import { WebDavConnector, type WebDavServicePort } from '../src/main/mediaLibrary/connectors/WebDavConnector';
import { MediaLibraryStore } from '../src/main/mediaLibrary/MediaLibraryStore';
import { MediaLibraryScannerService } from '../src/main/mediaLibrary/MediaLibraryScannerService';
import { MediaLibraryConnectorRegistry } from '../src/main/mediaLibrary/MediaLibraryConnectorRegistry';
import type { MediaSource } from '../src/shared/mediaLibrary';
import type { JsonStore } from '../src/main/store/JsonStore';

class MemoryJsonStore implements Partial<JsonStore> {
  private data: Record<string, unknown> = {};

  getObject<T>(k: string, def: T): T {
    return (this.data[k] as T) ?? def;
  }

  setObjectStrict<T>(k: string, v: T): void {
    this.data[k] = JSON.parse(JSON.stringify(v));
  }

  delete(k: string): void {
    delete this.data[k];
  }
}

describe('阶段 1：LocalFolderConnector（本地目录与 UNC 路径连接器）', () => {
  it('连接检查：路径不存在、非文件夹或异常时准确汇报并返回失败', async () => {
    const mockFs: LocalFolderFilesystemPort = {
      existsSync: vi.fn((p: string) => p.includes('valid')),
      statSync: vi.fn((p: string) => ({
        isDirectory: () => !p.includes('file'),
        isFile: () => p.includes('file'),
        size: 1024,
        mtimeMs: 1234567,
      })),
      readdirSync: vi.fn(() => []),
    };

    const connector = new LocalFolderConnector('local-folder', mockFs);

    const emptyRes = await connector.checkConnection({ id: '1', providerId: 'local-folder', kind: 'local', name: '测试' }, new AbortController().signal);
    expect(emptyRes.connected).toBe(false);

    const missingRes = await connector.checkConnection({ id: '1', providerId: 'local-folder', kind: 'local', name: '测试', rootPath: 'D:\\missing' }, new AbortController().signal);
    expect(missingRes.connected).toBe(false);
    expect(missingRes.message).toContain('不存在');

    const fileRes = await connector.checkConnection({ id: '1', providerId: 'local-folder', kind: 'local', name: '测试', rootPath: 'D:\\valid\\file.txt' }, new AbortController().signal);
    expect(fileRes.connected).toBe(false);
    expect(fileRes.message).toContain('不是文件夹');

    const okRes = await connector.checkConnection({ id: '1', providerId: 'local-folder', kind: 'local', name: '测试', rootPath: 'D:\\valid\\media' }, new AbortController().signal);
    expect(okRes.connected).toBe(true);
  });

  it('扫描过滤：自动跳过 .git, $RECYCLE.BIN 等系统目录，仅识别视频扩展名，生成稳定 itemId', async () => {
    const mockFs: LocalFolderFilesystemPort = {
      existsSync: vi.fn(() => true),
      statSync: vi.fn((p: string) => {
        const isDir = !p.includes('.mp4') && !p.includes('.mkv') && !p.includes('.nfo') && !p.includes('.txt');
        return {
          isDirectory: () => isDir,
          isFile: () => !isDir,
          size: 1024 * 1024 * 500,
          mtimeMs: 1600000000000,
        };
      }),
      readdirSync: vi.fn((p: string) => {
        if (p === 'D:\\Media') {
          return ['.git', '$RECYCLE.BIN', 'MovieA.2023.mkv', 'poster.nfo', 'Series1'];
        }
        if (p.includes('Series1')) {
          return ['Series1.S01E01.mp4', 'notes.txt'];
        }
        return [];
      }),
    };

    const connector = new LocalFolderConnector('local-folder', mockFs);
    const result = await connector.listItems(
      { id: 'src-1', providerId: 'local-folder', kind: 'local', name: '本地电影', rootPath: 'D:\\Media' },
      'default',
      undefined,
      50,
      new AbortController().signal,
    );

    expect(result.items).toHaveLength(2);
    expect(result.items[0].ref.itemId).toBe('MovieA.2023.mkv');
    expect(result.items[0].kind).toBe('movie');

    expect(result.items[1].ref.itemId).toBe('Series1/Series1.S01E01.mp4');
    expect(result.items[1].kind).toBe('episode');

    // 验证忽略系统目录
    expect(mockFs.readdirSync).not.toHaveBeenCalledWith(expect.stringContaining('.git'));
  });

  it('播放地址解析：生成标准 file:// URL', async () => {
    const mockFs: LocalFolderFilesystemPort = {
      existsSync: vi.fn(() => true),
      statSync: vi.fn(() => ({ isDirectory: () => false, isFile: () => true, size: 100, mtimeMs: 100 })),
      readdirSync: vi.fn(() => []),
    };

    const connector = new LocalFolderConnector('local-folder', mockFs);
    const playback = await connector.resolvePlayback(
      { id: 'src-1', providerId: 'local-folder', kind: 'local', name: '本地', rootPath: 'D:\\Media' },
      { sourceId: 'src-1', itemId: 'Movie.mp4' },
      { directPlay: true, supportedAudioCodecs: [], supportedContainers: [], supportedSubtitleFormats: [], supportedVideoCodecs: [] },
      new AbortController().signal,
    );

    expect(playback.method).toBe('direct-play');
    expect(playback.url).toMatch(/^file:\/\/\//i);
  });
});

describe('阶段 1：WebDavConnector（WebDAV 媒体库连接器）', () => {
  it('连接检查与目录扫描：解析视频文件并生成直链播放凭据', async () => {
    const mockDavService: WebDavServicePort = {
      test: vi.fn(async (server) => {
        if (!server.url.includes('valid')) throw new Error('401 Unauthorized');
        return { path: '/', entries: [] };
      }),
      browse: vi.fn(async (_id, path = '/') => {
        if (path === '/') {
          return {
            path: '/',
            entries: [
              { name: 'Movies', path: '/Movies', isDir: true, url: 'http://valid/Movies', size: 0, mtime: new Date().toUTCString() },
              { name: 'clip.mp4', path: '/clip.mp4', isDir: false, url: 'http://valid/clip.mp4', size: 2000, mtime: new Date().toUTCString() },
            ],
          };
        }
        if (path === '/Movies') {
          return {
            path: '/Movies',
            entries: [
              { name: 'Avatar.2009.mkv', path: '/Movies/Avatar.2009.mkv', isDir: false, url: 'http://valid/Movies/Avatar.2009.mkv', size: 5000, mtime: new Date().toUTCString() },
            ],
          };
        }
        return { path, entries: [] };
      }),
      authHeader: vi.fn(() => 'Basic YWRtaW46cGFzcw=='),
    };

    const connector = new WebDavConnector(mockDavService);

    // 检查失败
    const failCheck = await connector.checkConnection(
      { id: 'dav-1', providerId: 'webdav', kind: 'webdav', name: 'NAS', endpoint: 'http://bad-host:5005' },
      new AbortController().signal,
    );
    expect(failCheck.connected).toBe(false);

    // 检查成功
    const okCheck = await connector.checkConnection(
      { id: 'dav-1', providerId: 'webdav', kind: 'webdav', name: 'NAS', endpoint: 'http://valid' },
      new AbortController().signal,
    );
    expect(okCheck.connected).toBe(true);

    // 列表扫描
    const result = await connector.listItems(
      { id: 'dav-1', providerId: 'webdav', kind: 'webdav', name: 'NAS', endpoint: 'http://valid' },
      'root',
      undefined,
      50,
      new AbortController().signal,
    );

    expect(result.items).toHaveLength(2);
    expect(result.items[0].ref.itemId).toBe('/clip.mp4');
    expect(result.items[1].ref.itemId).toBe('/Movies/Avatar.2009.mkv');

    // 播放地址解析
    const playback = await connector.resolvePlayback(
      { id: 'dav-1', providerId: 'webdav', kind: 'webdav', name: 'NAS', endpoint: 'http://valid:5005/dav' },
      { sourceId: 'dav-1', itemId: '/Movies/Avatar.2009.mkv' },
      { directPlay: true, supportedAudioCodecs: [], supportedContainers: [], supportedSubtitleFormats: [], supportedVideoCodecs: [] },
      new AbortController().signal,
    );

    expect(playback.url).toBe('http://valid:5005/dav/Movies/Avatar.2009.mkv');
    expect(playback.headers?.Authorization).toBe('Basic YWRtaW46cGFzcw==');
  });
});

describe('阶段 1：MediaLibraryStore 与 MediaLibraryScannerService（持久化与扫描调度）', () => {
  let memStore: MemoryJsonStore;
  let store: MediaLibraryStore;
  let registry: MediaLibraryConnectorRegistry;

  beforeEach(() => {
    memStore = new MemoryJsonStore();
    store = new MediaLibraryStore(memStore as unknown as JsonStore);
    registry = new MediaLibraryConnectorRegistry();
  });

  it('去重保存：多次重复扫描同一来源，条目数量稳定，不会重复入库', () => {
    const source: MediaSource = {
      id: 'src-1',
      providerId: 'local-folder',
      kind: 'local',
      name: '电影',
      state: 'connected',
      capabilities: ['browse', 'stream'],
    };
    store.saveSource(source);

    const item1 = {
      ref: { sourceId: 'src-1', itemId: 'A.mp4' },
      libraryId: 'default',
      kind: 'movie' as const,
      title: 'A',
      updatedAt: 100,
    };
    const item2 = {
      ref: { sourceId: 'src-1', itemId: 'B.mp4' },
      libraryId: 'default',
      kind: 'movie' as const,
      title: 'B',
      updatedAt: 200,
    };

    store.saveItems('src-1', [item1, item2]);
    expect(store.getItems('src-1')).toHaveLength(2);

    // 再次保存完全相同的项
    store.saveItems('src-1', [item1, item2]);
    expect(store.getItems('src-1')).toHaveLength(2);

    // 更新其中一项的更新时间
    store.saveItems('src-1', [{ ...item1, updatedAt: 150 }]);
    expect(store.getItems('src-1')).toHaveLength(2);
    expect(store.getItems('src-1').find((i) => i.ref.itemId === 'A.mp4')?.updatedAt).toBe(150);
  });

  it('离线保护：来源失联时标记为 offline，已索引内容依然完全可浏览', () => {
    const source: MediaSource = {
      id: 'src-offline',
      providerId: 'webdav',
      kind: 'webdav',
      name: '远程 NAS',
      state: 'connected',
      capabilities: ['browse', 'stream'],
    };
    store.saveSource(source);
    store.saveItems('src-offline', [
      { ref: { sourceId: 'src-offline', itemId: '/v1.mp4' }, libraryId: 'root', kind: 'movie', title: 'V1' },
    ]);

    // 标记离线
    store.markOffline('src-offline', '无法连接到远程服务器');

    const updatedSource = store.getSource('src-offline');
    expect(updatedSource?.state).toBe('offline');
    expect(updatedSource?.errorMessage).toContain('无法连接');

    // 已索引内容依然存在
    const items = store.getItems('src-offline');
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('V1');
  });

  it('删除来源：支持删除索引与保留索引两种选项，且绝不删除任何远端文件', () => {
    store.saveSource({ id: 's1', providerId: 'local-folder', kind: 'local', name: 'S1', state: 'connected', capabilities: [] });
    store.saveItems('s1', [{ ref: { sourceId: 's1', itemId: '1.mp4' }, libraryId: 'def', kind: 'movie', title: '1' }]);

    // 保留索引删除
    store.removeSource('s1', { deleteIndex: false });
    expect(store.getSource('s1')).toBeNull();
    expect(store.getItems('s1')).toHaveLength(1);

    // 彻底清除索引
    store.removeSource('s1', { deleteIndex: true });
    expect(store.getItems('s1')).toHaveLength(0);
  });

  it('扫描调度：支持中止信号（1 秒内退出），统计新增与未变动条目', async () => {
    const mockConnector = {
      providerId: 'local-folder' as const,
      capabilities: ['browse', 'stream'] as const,
      checkConnection: vi.fn(async () => ({ connected: true })),
      listLibraries: vi.fn(async () => [{ id: 'def', name: '默认', itemKinds: ['movie'] as const }]),
      listItems: vi.fn(async (_cfg, _lib, cursor) => {
        if (!cursor) {
          return {
            items: [
              { ref: { sourceId: 's1', itemId: 'item1.mp4' }, libraryId: 'def', kind: 'movie' as const, title: 'Item 1', updatedAt: 100 },
            ],
            nextCursor: 'page2',
            complete: false,
          };
        }
        return {
          items: [
            { ref: { sourceId: 's1', itemId: 'item2.mp4' }, libraryId: 'def', kind: 'movie' as const, title: 'Item 2', updatedAt: 200 },
          ],
          complete: true,
        };
      }),
      getItem: vi.fn(async () => null),
      resolvePlayback: vi.fn(async () => ({ url: 'file:///item.mp4', method: 'direct-play' as const })),
    };

    registry.register(mockConnector);
    const scanner = new MediaLibraryScannerService(registry, store);

    const source: MediaSource = {
      id: 's1',
      providerId: 'local-folder',
      kind: 'local',
      name: '文件夹',
      state: 'connected',
      capabilities: ['browse', 'stream'],
      rootPath: 'D:\\Test',
    };
    store.saveSource(source);

    // 首次完整扫描
    const result1 = await scanner.scanSource(source);
    expect(result1.addedItems).toBe(2);
    expect(result1.unchangedItems).toBe(0);
    expect(result1.totalItems).toBe(2);
    expect(store.getItems('s1')).toHaveLength(2);

    // 再次扫描，两项均未改变
    const result2 = await scanner.scanSource(source);
    expect(result2.addedItems).toBe(0);
    expect(result2.unchangedItems).toBe(2);

    // 测试中止取消信号
    const abortController = new AbortController();
    abortController.abort();
    const resultAborted = await scanner.scanSource(source, { signal: abortController.signal });
    expect(resultAborted.aborted).toBe(true);
  });
});
