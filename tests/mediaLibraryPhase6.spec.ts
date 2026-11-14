import { describe, expect, it } from 'vitest';
import {
  mergeProgressRecord,
  MediaSyncService,
  type PlaybackProgressSyncRecord,
  type SyncPayload,
  type SyncStoragePort,
} from '../src/main/mediaLibrary/sync/MediaSyncService';
import {
  MediaOfflineCacheStore,
  type OfflineCacheFileSystemPort,
} from '../src/main/mediaLibrary/sync/MediaOfflineCacheStore';
import { UserProfileRepository } from '../src/main/mediaLibrary/sync/UserProfileRepository';

describe('Phase 6: Cross-Device Sync, Offline Cache & Multi-Profile Isolation', () => {
  describe('MediaSyncService (Cross-Device Deterministic Merge)', () => {
    it('resolves progress conflicts deterministically with Last-Write-Wins', () => {
      const olderRecord: PlaybackProgressSyncRecord = {
        workId: 'w-1',
        entryId: 'e-1',
        positionMs: 60000,
        updatedAt: 1000,
        deviceId: 'device-A',
      };

      const newerRecord: PlaybackProgressSyncRecord = {
        workId: 'w-1',
        entryId: 'e-1',
        positionMs: 120000,
        updatedAt: 2000,
        deviceId: 'device-B',
      };

      // 较新更新记录胜出
      const merged1 = mergeProgressRecord(olderRecord, newerRecord);
      expect(merged1?.positionMs).toBe(120000);
      expect(merged1?.deviceId).toBe('device-B');

      // 顺序相反结果完全一致
      const merged2 = mergeProgressRecord(newerRecord, olderRecord);
      expect(merged2?.positionMs).toBe(120000);
    });

    it('breaks timestamp ties by taking highest playback position to prevent progress regression', () => {
      const recA: PlaybackProgressSyncRecord = {
        workId: 'w-1',
        entryId: 'e-1',
        positionMs: 50000,
        updatedAt: 5000,
        deviceId: 'device-A',
      };

      const recB: PlaybackProgressSyncRecord = {
        workId: 'w-1',
        entryId: 'e-1',
        positionMs: 80000,
        updatedAt: 5000, // 同一时间戳
        deviceId: 'device-B',
      };

      const merged = mergeProgressRecord(recA, recB);
      expect(merged?.positionMs).toBe(80000);
    });

    it('syncs payload with remote WebDAV and updates without data loss', async () => {
      let storedContent: string | null = null;
      const storagePort: SyncStoragePort = {
        read: async () => storedContent,
        write: async (_path, content) => {
          storedContent = content;
        },
      };

      const syncService = new MediaSyncService(storagePort, 'pc-1');
      let local = syncService.createInitialPayload();
      local = syncService.recordProgress(local, 'work-100', 'ep-1', 45000, 1800000);

      // 首次同步写回
      const synced = await syncService.sync(local);
      expect(synced.progress['work-100:ep-1']).toBeDefined();
      expect(storedContent).toContain('work-100');

      // 另一设备在远端更新了同一剧集较新的进度
      const remotePayload: SyncPayload = {
        version: 1,
        exportedAt: Date.now() + 1000,
        progress: {
          'work-100:ep-1': {
            workId: 'work-100',
            entryId: 'ep-1',
            positionMs: 90000,
            durationMs: 1800000,
            updatedAt: Date.now() + 1000,
            deviceId: 'phone-2',
          },
        },
        favorites: {},
      };
      storedContent = JSON.stringify(remotePayload);

      // 本机重新同步，确定性合并并吸纳最新进度
      const afterSync = await syncService.sync(local);
      expect(afterSync.progress['work-100:ep-1'].positionMs).toBe(90000);
      expect(afterSync.progress['work-100:ep-1'].deviceId).toBe('phone-2');
    });
  });

  describe('MediaOfflineCacheStore (Capacity & LRU Eviction)', () => {
    const deletedFiles: string[] = [];
    const mockFsPort: OfflineCacheFileSystemPort = {
      deleteFile: async (path: string) => {
        deletedFiles.push(path);
      },
      getAvailableDiskSpace: async () => 50 * 1024 * 1024 * 1024, // 50 GB
    };

    it('rejects files exceeding maxCapacity limit without silent expansion', async () => {
      const store = new MediaOfflineCacheStore(mockFsPort, {
        maxCapacityBytes: 2 * 1024 * 1024 * 1024, // 2 GB
        retentionDays: 7,
      });

      // 尝试缓存一个 3GB 的超大文件
      const preflight = await store.preflight(3 * 1024 * 1024 * 1024);
      expect(preflight.allowed).toBe(false);
      expect(preflight.reason).toContain('超过配置的离线缓存总容量上限');
    });

    it('performs LRU eviction to free up space for incoming media', async () => {
      const store = new MediaOfflineCacheStore(mockFsPort, {
        maxCapacityBytes: 1000,
        retentionDays: 30,
      });

      // 注册 2 个已缓存项 (总计 800 bytes)
      store.registerItem({
        cacheId: 'cache-old',
        workId: 'w-1',
        entryId: 'e-1',
        title: '老电影',
        fileSizeBytes: 400,
        cachedAt: 1000,
        lastAccessedAt: 1000, // 最旧
        localPath: '/tmp/old.mp4',
        status: 'completed',
      });

      store.registerItem({
        cacheId: 'cache-recent',
        workId: 'w-2',
        entryId: 'e-1',
        title: '新剧集',
        fileSizeBytes: 400,
        cachedAt: 2000,
        lastAccessedAt: 5000, // 较新
        localPath: '/tmp/recent.mp4',
        status: 'completed',
      });

      // 尝试新增 500 bytes 媒体 (800 + 500 = 1300 > 1000)
      const preflight = await store.preflight(500);
      expect(preflight.allowed).toBe(true);
      expect(preflight.evictionCandidates).toHaveLength(1);
      expect(preflight.evictionCandidates?.[0].cacheId).toBe('cache-old');

      // 执行淘汰
      await store.evictItems(preflight.evictionCandidates!.map((c) => c.cacheId));
      expect(store.getTotalCachedBytes()).toBe(400);
      expect(deletedFiles).toContain('/tmp/old.mp4');
    });

    it('cleans expired cache items according to retention policy', async () => {
      const store = new MediaOfflineCacheStore(mockFsPort, {
        maxCapacityBytes: 10000,
        retentionDays: 30, // 30 天
      });

      const now = Date.now();
      const fortyDaysAgo = now - 40 * 86400_000;

      store.registerItem({
        cacheId: 'expired-item',
        workId: 'w-exp',
        entryId: 'e-exp',
        title: '过期电影',
        fileSizeBytes: 500,
        cachedAt: fortyDaysAgo,
        lastAccessedAt: fortyDaysAgo,
        localPath: '/tmp/expired.mp4',
        status: 'completed',
      });

      const cleanedCount = await store.cleanExpired(now);
      expect(cleanedCount).toBe(1);
      expect(store.listItems()).toHaveLength(0);
    });
  });

  describe('UserProfileRepository (Multi-Profile Isolation)', () => {
    it('isolates storage namespaces between different user profiles', async () => {
      const repository = new UserProfileRepository();

      // 默认档案
      expect(repository.getActiveProfile().id).toBe('default');
      expect(repository.getStorageNamespace('history')).toBe('user:default:history');

      // 创建儿童专属档案
      const kidsProfile = await repository.createProfile('儿童模式', true);
      expect(kidsProfile.isKidsMode).toBe(true);

      // 切换到儿童模式
      await repository.setActiveProfile(kidsProfile.id);
      expect(repository.getActiveProfile().id).toBe(kidsProfile.id);
      expect(repository.getStorageNamespace('history')).toBe(`user:${kidsProfile.id}:history`);
      expect(repository.getStorageNamespace('vault')).toBe(`user:${kidsProfile.id}:vault`);

      // 保护默认档案不可删除
      await expect(repository.deleteProfile('default')).rejects.toThrow('不可删除');
    });
  });
});
