import { describe, expect, it } from 'vitest';
import {
  formatConnectionStateLabel,
  formatMediaCapabilityLabel,
  formatOperationStateLabel,
  type MediaLibraryCapability,
  type MediaLibraryConnectionState,
  type MediaLibraryDefinition,
  type MediaLibraryItem,
  type MediaLibraryPage,
  type MediaOperationKind,
  type MediaWork,
  type MediaEntry,
  type MediaLocation,
  type PlaybackCandidate,
} from '../src/shared/mediaLibrary';
import { MediaLibraryConnectorRegistry } from '../src/main/mediaLibrary/MediaLibraryConnectorRegistry';
import type {
  MediaLibraryConnectionCheck,
  MediaLibraryConnector,
  MediaPlaybackResource,
} from '../src/main/mediaLibrary/MediaLibraryConnector';
import { MediaLibraryMigrationPolicy } from '../src/main/mediaLibrary/MediaLibraryMigrationPolicy';
import type { DavServer } from '../src/shared/webdav';

describe('阶段 0：统一媒体库与来源连接契约（领域模型与运行状态）', () => {
  it('每种连接状态（MediaLibraryConnectionState）均有唯一枚举和非空可显示文案', () => {
    const states: MediaLibraryConnectionState[] = [
      'not-tested',
      'connecting',
      'connected',
      'scanning',
      'offline',
      'authentication-required',
      'error',
    ];

    const labels = new Set<string>();
    for (const state of states) {
      const label = formatConnectionStateLabel(state);
      expect(label).toBeTruthy();
      expect(labels.has(label)).toBe(false);
      labels.add(label);
    }
  });

  it('每种操作状态（MediaOperationKind）及进度均有准确的人类可读描述', () => {
    const kinds: MediaOperationKind[] = [
      'connecting',
      'scanning',
      'metadata-matching',
      'resolving',
      'buffering',
      'first-frame',
      'playing',
      'completed',
      'failed',
    ];

    for (const kind of kinds) {
      const text = formatOperationStateLabel({ kind, progressPercent: 42 });
      expect(text).toBeTruthy();
      if (kind === 'scanning') {
        expect(text).toContain('42%');
      }
    }

    const failedState = formatOperationStateLabel({
      kind: 'failed',
      error: { category: 'auth', recoverable: true, userAction: '请重新登录' },
    });
    expect(failedState).toBe('操作失败：请重新登录');
  });

  it('每种连接器能力（MediaLibraryCapability）具有对应的规范文案', () => {
    const capabilities: MediaLibraryCapability[] = [
      'browse',
      'search',
      'stream',
      'report-progress',
      'manage-favorites',
      'transcode',
    ];

    const set = new Set<string>();
    for (const cap of capabilities) {
      const label = formatMediaCapabilityLabel(cap);
      expect(label).toBeTruthy();
      expect(set.has(label)).toBe(false);
      set.add(label);
    }
  });

  it('领域模型 MediaWork 与 MediaLocation 职责解耦，不因为标题近似误合并', () => {
    const work: MediaWork = {
      id: 'work-1001',
      title: '流浪地球 2',
      originalTitle: 'The Wandering Earth II',
      year: 2023,
      kind: 'movie',
      externalIds: { tmdb: '768362' },
    };

    const locationWebDav: MediaLocation = {
      id: 'loc-dav-1',
      sourceId: 'dav-nas',
      sourceItemId: '/movies/The.Wandering.Earth.II.2023.2160p.mkv',
      sourceKind: 'webdav',
      online: true,
      container: 'mkv',
      versionName: '4K HDR',
    };

    const locationLocal: MediaLocation = {
      id: 'loc-local-1',
      sourceId: 'local-folder-1',
      sourceItemId: 'D:\\Media\\The.Wandering.Earth.II.1080p.mp4',
      sourceKind: 'local',
      online: true,
      container: 'mp4',
      versionName: '1080p SDR',
    };

    const entry: MediaEntry = {
      id: 'entry-1001',
      workId: work.id,
      title: '正片',
      kind: 'movie',
      locations: [locationWebDav, locationLocal],
    };

    expect(entry.workId).toBe(work.id);
    expect(entry.locations).toHaveLength(2);
    expect(entry.locations[0].sourceId).not.toBe(entry.locations[1].sourceId);
  });

  it('PlaybackCandidate 包含完整来源溯源和播放协商策略', () => {
    const candidate: PlaybackCandidate = {
      id: 'cand-1',
      sourceId: 'src-webdav-nas',
      sourceKind: 'webdav',
      sourceName: '家庭 NAS',
      sourceItemId: '/movies/test.mkv',
      url: 'http://127.0.0.1:9978/play?url=...',
      method: 'direct-play',
      qualityNote: '1080p Original',
      online: true,
    };
    expect(candidate.sourceKind).toBe('webdav');
    expect(candidate.method).toBe('direct-play');
  });
});

describe('阶段 0：MediaLibraryConnectorRegistry（连接器注册表与能力协商）', () => {
  const createMockConnector = (
    providerId: any,
    capabilities: readonly MediaLibraryCapability[],
  ): MediaLibraryConnector => ({
    providerId,
    capabilities,
    async checkConnection(): Promise<MediaLibraryConnectionCheck> {
      return { connected: true };
    },
    async listLibraries(): Promise<readonly MediaLibraryDefinition[]> {
      return [];
    },
    async listItems(): Promise<MediaLibraryPage<MediaLibraryItem>> {
      return { items: [], complete: true };
    },
    async getItem(): Promise<MediaLibraryItem | null> {
      return null;
    },
    async resolvePlayback(): Promise<MediaPlaybackResource> {
      return { url: 'http://127.0.0.1:9978/play', method: 'direct-play' };
    },
  });

  it('正确注册、查询连接器及其能力，未知/禁用能力不假报成功', () => {
    const registry = new MediaLibraryConnectorRegistry();
    const webdavConnector = createMockConnector('webdav', ['browse', 'stream']);
    const embyConnector = createMockConnector('emby', ['browse', 'search', 'stream', 'report-progress', 'transcode']);

    registry.register(webdavConnector);
    registry.register(embyConnector);

    expect(registry.has('webdav')).toBe(true);
    expect(registry.has('emby')).toBe(true);
    expect(registry.has('jellyfin')).toBe(false);

    expect(registry.hasCapability('webdav', 'browse')).toBe(true);
    expect(registry.hasCapability('webdav', 'stream')).toBe(true);
    expect(registry.hasCapability('webdav', 'transcode')).toBe(false); // 不假报成功
    expect(registry.hasCapability('webdav', 'report-progress')).toBe(false);

    expect(registry.hasCapability('emby', 'transcode')).toBe(true);
    expect(registry.hasCapability('emby', 'report-progress')).toBe(true);
    expect(registry.hasCapability('jellyfin', 'browse')).toBe(false); // 未安装连接器返回 false

    expect(() => registry.get('jellyfin')).toThrow('尚未安装「jellyfin」媒体库连接器');
    expect(() => registry.register(webdavConnector)).toThrow('媒体库连接器重复注册：webdav');
  });
});

describe('阶段 0：MediaLibraryMigrationPolicy（只读迁移与版本保护）', () => {
  it('投影旧 WebDAV 服务器为 MediaSource，初始状态为 not-tested，绝不就地发起远端请求', () => {
    const legacyServers: DavServer[] = [
      { id: 'srv-1', name: '家庭 NAS', url: 'http://192.168.1.100:5005', username: 'admin', password: 'secret-password' },
      { id: 'srv-2', name: '局域网 OpenWrt', url: 'http://192.168.1.1:8080/dav', username: 'root', password: '' },
    ];

    const projected = MediaLibraryMigrationPolicy.projectDavServers(legacyServers);

    expect(projected).toHaveLength(2);
    expect(projected[0].id).toBe('dav-srv-1');
    expect(projected[0].providerId).toBe('webdav');
    expect(projected[0].kind).toBe('webdav');
    expect(projected[0].state).toBe('not-tested'); // 启动绝不直接扫描或发起网络
    expect(projected[0].endpoint).toBe('http://192.168.1.100:5005');
    expect(projected[0].capabilities).toContain('browse');
    expect(projected[0].capabilities).toContain('stream');

    // 绝不暴露密码到投影模型中
    expect((projected[0] as any).password).toBeUndefined();
    // 保证原始数组未被修改
    expect(legacyServers[0].password).toBe('secret-password');
  });

  it('投影旧网盘凭据为 MediaSource，脱敏凭据，有效识别常见云盘', () => {
    const legacyTokens: Record<string, string> = {
      ali: 'token_ali_secret_123',
      quark: 'token_quark_secret_456',
      unknown_drive: 'token_unknown_789',
    };

    const projected = MediaLibraryMigrationPolicy.projectDriveTokens(legacyTokens);

    expect(projected).toHaveLength(2);
    const ali = projected.find((s) => s.providerId === 'ali-drive');
    const quark = projected.find((s) => s.providerId === 'quark-drive');

    expect(ali).toBeDefined();
    expect(ali?.state).toBe('connected');
    expect(ali?.name).toBe('阿里云盘');
    expect((ali as any).token).toBeUndefined();

    expect(quark).toBeDefined();
    expect(quark?.state).toBe('connected');
    expect(quark?.name).toBe('夸克网盘');
  });
});
