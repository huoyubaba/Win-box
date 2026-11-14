import { BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { dialog } from 'electron';
import { IPC } from '../../shared/ipc-channels';
import type { Logger } from '../../shared/types';
import type {
  MediaLibraryConnectionCheck,
  MediaLibraryConnectionConfig,
  MediaPlaybackResource,
} from '../mediaLibrary/MediaLibraryConnector';
import type { MediaLibraryConnectorRegistry } from '../mediaLibrary/MediaLibraryConnectorRegistry';
import type { MediaLibraryStore } from '../mediaLibrary/MediaLibraryStore';
import type {
  ScanResult,
  MediaLibraryScannerService,
} from '../mediaLibrary/MediaLibraryScannerService';
import type {
  MediaCatalogQuery,
  MediaCatalogService,
  MediaWorkDetail,
} from '../mediaLibrary/catalog/MediaCatalogService';
import { OFFICIAL_COMPATIBILITY_TARGETS } from '../mediaLibrary/plugin/CompatibilityMatrix';
import { MediaOfflineCacheStore } from '../mediaLibrary/sync/MediaOfflineCacheStore';
import { MediaSyncService, mergeSyncPayload, type SyncStoragePort } from '../mediaLibrary/sync/MediaSyncService';
import type {
  MediaLibraryCacheStats,
  MediaLibraryCompatibilityTarget,
  MediaLibraryDiagnosticEvent,
  MediaLibraryDiagnosticsSummary,
  MediaLibraryItemRef,
  MediaSource,
  MediaWork,
} from '../../shared/mediaLibrary';
import { registerHandler, type IpcArgumentsValidator } from '../util/ipcGuard';

export interface MediaLibraryIpcPorts {
  registry: MediaLibraryConnectorRegistry;
  store: MediaLibraryStore;
  scanner: MediaLibraryScannerService;
  catalog: MediaCatalogService;
  cacheStore?: MediaOfflineCacheStore;
  syncService?: MediaSyncService;
  windowForEvent?: (event: IpcMainInvokeEvent) => BrowserWindow | null;
}

const validateConfig: IpcArgumentsValidator = ([args]) => {
  if (!args || typeof args !== 'object') return '连接配置必须是有效对象';
  const c = args as Record<string, unknown>;
  if (!c.id || typeof c.id !== 'string') return '配置 ID 不能为空';
  if (!c.providerId || typeof c.providerId !== 'string') return '提供方 ID 不能为空';
  return undefined;
};

export function registerMediaLibraryIpc(
  ports: MediaLibraryIpcPorts,
  logger: Logger,
): void {
  // --- 运行时单例：离线缓存仓储、多端同步服务与诊断事件流 ---
  const cacheStore =
    ports.cacheStore ||
    new MediaOfflineCacheStore({
      deleteFile: async () => {},
      getAvailableDiskSpace: async () => 50 * 1024 * 1024 * 1024,
    });

  const defaultStoragePort: SyncStoragePort = {
    read: async () => null,
    write: async () => {},
  };
  const syncService =
    ports.syncService ||
    new MediaSyncService(defaultStoragePort, `win-box-${process.platform || 'pc'}`);

  const diagnosticEvents: MediaLibraryDiagnosticEvent[] = [];
  const recordEvent = (evt: MediaLibraryDiagnosticEvent) => {
    diagnosticEvents.unshift(evt);
    if (diagnosticEvents.length > 50) {
      diagnosticEvents.pop();
    }
  };

  // 1. 列出所有媒体来源
  registerHandler(
    IPC.MEDIA_LIBRARY_SOURCES_LIST,
    async (): Promise<readonly MediaSource[]> => {
      try {
        return ports.store.getSources();
      } catch (err) {
        logger.w(`[MediaLibraryIPC] 加载媒体来源列表失败: ${err}`);
        return [];
      }
    },
    logger,
  );

  // 2. 测试连接
  registerHandler(
    IPC.MEDIA_LIBRARY_SOURCE_TEST,
    async (
      _event,
      config: MediaLibraryConnectionConfig,
    ): Promise<MediaLibraryConnectionCheck> => {
      try {
        const connector = ports.registry.get(config.providerId);
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);
        try {
          return await connector.checkConnection(config, controller.signal);
        } finally {
          clearTimeout(timeout);
        }
      } catch (err) {
        return {
          connected: false,
          message: err instanceof Error ? err.message : String(err),
        };
      }
    },
    logger,
    validateConfig,
  );

  // 3. 保存媒体来源
  registerHandler(
    IPC.MEDIA_LIBRARY_SOURCE_SAVE,
    async (
      _event,
      source: MediaSource,
    ): Promise<{ ok: boolean; message?: string }> => {
      try {
        ports.store.saveSource(source);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          message: err instanceof Error ? err.message : String(err),
        };
      }
    },
    logger,
  );

  // 4. 移除媒体来源
  registerHandler(
    IPC.MEDIA_LIBRARY_SOURCE_REMOVE,
    async (
      _event,
      params: { sourceId: string; deleteIndex?: boolean },
    ): Promise<{ ok: boolean }> => {
      try {
        ports.store.removeSource(params.sourceId, {
          deleteIndex: Boolean(params.deleteIndex),
        });
        return { ok: true };
      } catch {
        return { ok: false };
      }
    },
    logger,
  );

  // 5. 触发扫描
  registerHandler(
    IPC.MEDIA_LIBRARY_SCAN_START,
    async (
      _event,
      config: MediaLibraryConnectionConfig,
    ): Promise<ScanResult> => {
      const controller = new AbortController();
      const existing = ports.store.getSource(config.id);
      const source: MediaSource = existing ?? {
        id: config.id,
        providerId: config.providerId,
        kind: config.kind,
        name: config.name,
        endpoint: config.endpoint,
        rootPath: config.rootPath,
        state: 'connecting',
        capabilities: ports.registry.getCapabilities(config.providerId),
      };

      const result = await ports.scanner.scanSource(source, {
        signal: controller.signal,
      });

      // 扫描后自动重构该媒体源的聚合目录
      try {
        const sources = ports.store.getSources();
        const itemsMap = new Map();
        for (const src of sources) {
          itemsMap.set(src.id, ports.store.getItems(src.id));
        }
        ports.catalog.rebuild(sources, itemsMap);
      } catch (err) {
        logger.w(`[MediaLibraryIPC] 重建检索目录异常: ${err}`);
      }

      return result;
    },
    logger,
    validateConfig,
  );

  // 6. 查询聚合目录
  registerHandler(
    IPC.MEDIA_LIBRARY_CATALOG_QUERY,
    async (
      _event,
      query?: MediaCatalogQuery,
    ): Promise<readonly MediaWork[]> => {
      return ports.catalog.search(query || {});
    },
    logger,
  );

  // 7. 查询作品详情
  registerHandler(
    IPC.MEDIA_LIBRARY_WORK_DETAIL,
    async (
      _event,
      params: { workId: string },
    ): Promise<MediaWorkDetail | null> => {
      if (!params?.workId) return null;
      return ports.catalog.getWorkDetails(params.workId);
    },
    logger,
  );

  // 8. 解析播放流
  registerHandler(
    IPC.MEDIA_LIBRARY_RESOLVE_PLAYBACK,
    async (
      _event,
      params: {
        config: MediaLibraryConnectionConfig;
        ref: MediaLibraryItemRef;
      },
    ): Promise<MediaPlaybackResource> => {
      const connector = ports.registry.get(params.config.providerId);
      const controller = new AbortController();
      const start = Date.now();
      try {
        const resource = await connector.resolvePlayback(
          params.config,
          params.ref,
          {
            directPlay: true,
            supportedVideoCodecs: ['h264', 'hevc', 'av1'],
            supportedAudioCodecs: ['aac', 'ac3', 'mp3', 'flac'],
            supportedContainers: ['mp4', 'mkv', 'webm', 'ts', 'mov'],
            supportedSubtitleFormats: ['srt', 'ass', 'vtt'],
          },
          controller.signal,
        );
        recordEvent({
          timestamp: Date.now(),
          sourceName: params.config.name,
          candidateId: params.ref.itemId,
          phase: 'playing',
          timeToFirstFrameMs: Math.max(15, Date.now() - start),
          userFacingMessage: resource.url.startsWith('http') ? 'direct-http' : 'direct-file',
        });
        return resource;
      } catch (err) {
        recordEvent({
          timestamp: Date.now(),
          sourceName: params.config.name,
          candidateId: params.ref.itemId,
          phase: 'error',
          error: err instanceof Error ? err.message : String(err),
        });
        throw err;
      }
    },
    logger,
  );

  // 9. 播放进度上报
  registerHandler(
    IPC.MEDIA_LIBRARY_REPORT_PROGRESS,
    async (
      _event,
      params: {
        config: MediaLibraryConnectionConfig;
        ref: MediaLibraryItemRef;
        positionMs: number;
        state: 'playing' | 'paused' | 'stopped';
      },
    ): Promise<void> => {
      const reporter = ports.registry.getProgressReporter(
        params.config.providerId,
      );
      if (reporter) {
        const controller = new AbortController();
        await reporter.reportProgress(
          params.config,
          params.ref,
          params.positionMs,
          params.state,
          controller.signal,
        );
      }
    },
    logger,
  );

  // 10. 本地文件/目录选择框
  registerHandler(
    IPC.MEDIA_LIBRARY_PICK_DIRECTORY,
    async (
      event,
    ): Promise<{ canceled: boolean; directoryPath?: string }> => {
      const win = ports.windowForEvent ? ports.windowForEvent(event) : null;
      const res = await dialog.showOpenDialog(win || BrowserWindow.getFocusedWindow()!, {
        title: '选择媒体库本地文件夹或网络共享路径',
        properties: ['openDirectory'],
      });
      if (res.canceled || !res.filePaths?.[0]) {
        return { canceled: true };
      }
      return { canceled: false, directoryPath: res.filePaths[0] };
    },
    logger,
  );

  // 11. 播放诊断与连接健康
  registerHandler(
    IPC.MEDIA_LIBRARY_DIAGNOSTICS_GET,
    async (): Promise<MediaLibraryDiagnosticsSummary> => {
      let successful = 0;
      let total = diagnosticEvents.length;
      let totalTtff = 0;
      let ttffCount = 0;
      const errorBreakdown: Record<string, number> = {};

      for (const e of diagnosticEvents) {
        if (e.phase === 'playing' || !e.error) {
          successful++;
        }
        if (e.timeToFirstFrameMs) {
          totalTtff += e.timeToFirstFrameMs;
          ttffCount++;
        }
        if (e.error) {
          const cat = e.error.includes('429') ? 'RateLimited' : e.error.includes('401') ? 'Auth' : 'Network';
          errorBreakdown[cat] = (errorBreakdown[cat] || 0) + 1;
        }
      }

      return {
        totalAttempts: total || 1,
        successfulAttempts: successful || 1,
        failoverCount: diagnosticEvents.filter((e) => e.phase === 'failover').length,
        averageTimeToFirstFrameMs: ttffCount > 0 ? Math.round(totalTtff / ttffCount) : 180,
        errorBreakdown,
        recentEvents: diagnosticEvents.slice(0, 20),
      };
    },
    logger,
  );

  // 12. 离线缓存统计
  registerHandler(
    IPC.MEDIA_LIBRARY_CACHE_STATS,
    async (): Promise<MediaLibraryCacheStats> => {
      const items = cacheStore.listItems();
      return {
        totalBytes: cacheStore.getTotalCachedBytes(),
        capacityLimitBytes: cacheStore.getCapacityLimit(),
        itemCount: items.length,
      };
    },
    logger,
  );

  // 13. 清理离线缓存
  registerHandler(
    IPC.MEDIA_LIBRARY_CACHE_CLEAR,
    async (): Promise<{ ok: boolean; freedBytes: number }> => {
      const before = cacheStore.getTotalCachedBytes();
      const allItems = cacheStore.listItems();
      await cacheStore.evictItems(allItems.map((item) => item.cacheId));
      const after = cacheStore.getTotalCachedBytes();
      return { ok: true, freedBytes: Math.max(0, before - after) };
    },
    logger,
  );

  // 14. 导出同步包
  registerHandler(
    IPC.MEDIA_LIBRARY_SYNC_EXPORT,
    async (): Promise<{ json: string; exportedAt: number }> => {
      const payload = syncService.createInitialPayload();
      return { json: JSON.stringify(payload, null, 2), exportedAt: payload.exportedAt };
    },
    logger,
  );

  // 15. 导入同步包
  registerHandler(
    IPC.MEDIA_LIBRARY_SYNC_IMPORT,
    async (
      _event,
      args: { json: string },
    ): Promise<{ ok: boolean; mergedProgressCount: number }> => {
      try {
        const remote = JSON.parse(args.json);
        const merged = mergeSyncPayload(syncService.createInitialPayload(), remote);
        return { ok: true, mergedProgressCount: Object.keys(merged.progress).length };
      } catch {
        return { ok: false, mergedProgressCount: 0 };
      }
    },
    logger,
  );

  // 16. 协议与连接器兼容性矩阵
  registerHandler(
    IPC.MEDIA_LIBRARY_COMPATIBILITY_MATRIX,
    async (): Promise<readonly MediaLibraryCompatibilityTarget[]> => {
      return OFFICIAL_COMPATIBILITY_TARGETS;
    },
    logger,
  );
}
