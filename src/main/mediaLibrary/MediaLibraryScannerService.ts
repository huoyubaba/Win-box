import type {
  MediaLibraryItem,
  MediaSource,
  OperationState,
} from '../../shared/mediaLibrary';
import type { MediaLibraryConnectorRegistry } from './MediaLibraryConnectorRegistry';
import type { MediaLibraryStore } from './MediaLibraryStore';
import type { MediaLibraryConnectionConfig } from './MediaLibraryConnector';

export interface ScanProgressCallback {
  (state: OperationState): void;
}

export interface ScanResult {
  sourceId: string;
  totalItems: number;
  addedItems: number;
  unchangedItems: number;
  removedItems: number;
  durationMs: number;
  aborted: boolean;
}

export class MediaLibraryScannerService {
  constructor(
    private readonly registry: MediaLibraryConnectorRegistry,
    private readonly store: MediaLibraryStore,
  ) {}

  async scanSource(
    source: MediaSource,
    options: {
      pruneDisappeared?: boolean;
      signal?: AbortSignal;
      onProgress?: ScanProgressCallback;
    } = {},
  ): Promise<ScanResult> {
    const startedAt = Date.now();
    const { signal, onProgress, pruneDisappeared = false } = options;

    onProgress?.({ kind: 'connecting' });

    if (!this.registry.has(source.providerId)) {
      const errState: OperationState = {
        kind: 'failed',
        error: {
          category: 'not-found',
          recoverable: false,
          userAction: `未安装「${source.providerId}」连接器`,
        },
      };
      onProgress?.(errState);
      throw new Error(`未安装「${source.providerId}」连接器`);
    }

    const connector = this.registry.get(source.providerId);
    const connectionConfig: MediaLibraryConnectionConfig = {
      id: source.id,
      providerId: source.providerId,
      kind: source.kind,
      name: source.name,
      endpoint: source.endpoint,
      rootPath: source.rootPath,
    };

    const check = await connector.checkConnection(connectionConfig, signal || new AbortController().signal);
    if (!check.connected) {
      this.store.markOffline(source.id, check.message);
      const failState: OperationState = {
        kind: 'failed',
        error: {
          category: 'network',
          recoverable: true,
          userAction: check.message || '来源不可达，已标记为离线',
        },
      };
      onProgress?.(failState);
      return {
        sourceId: source.id,
        totalItems: this.store.getItems(source.id).length,
        addedItems: 0,
        unchangedItems: this.store.getItems(source.id).length,
        removedItems: 0,
        durationMs: Date.now() - startedAt,
        aborted: false,
      };
    }

    // Connected, update status
    this.store.saveSource({
      ...source,
      state: 'scanning',
      lastCheckedAt: Date.now(),
      errorMessage: undefined,
    });

    onProgress?.({ kind: 'scanning', progressPercent: 0 });

    const libraries = await connector.listLibraries(connectionConfig, signal || new AbortController().signal);
    const existingItems = this.store.getItems(source.id);
    const existingMap = new Map<string, MediaLibraryItem>();
    for (const item of existingItems) existingMap.set(item.ref.itemId, item);

    const newlyScanned: MediaLibraryItem[] = [];
    let addedCount = 0;
    let unchangedCount = 0;
    let isAborted = false;

    for (const lib of libraries) {
      if (signal?.aborted) {
        isAborted = true;
        break;
      }

      let cursor: string | undefined;
      let complete = false;

      while (!complete) {
        if (signal?.aborted) {
          isAborted = true;
          break;
        }

        const page = await connector.listItems(
          connectionConfig,
          lib.id,
          cursor,
          50,
          signal || new AbortController().signal,
        );

        for (const item of page.items) {
          const old = existingMap.get(item.ref.itemId);
          if (!old || old.updatedAt !== item.updatedAt) {
            addedCount++;
          } else {
            unchangedCount++;
          }
          newlyScanned.push(item);
        }

        cursor = page.nextCursor;
        complete = page.complete || !cursor;

        onProgress?.({
          kind: 'scanning',
          progressPercent: complete ? 100 : Math.min(99, (newlyScanned.length / Math.max(1, newlyScanned.length + 10)) * 100),
          message: `已扫描 ${newlyScanned.length} 个条目`,
        });
      }
    }

    if (isAborted) {
      this.store.saveSource({ ...source, state: 'connected' });
      onProgress?.({ kind: 'failed', error: { category: 'cancelled', recoverable: true, userAction: '扫描已取消' } });
      return {
        sourceId: source.id,
        totalItems: this.store.getItems(source.id).length,
        addedItems: addedCount,
        unchangedItems: unchangedCount,
        removedItems: 0,
        durationMs: Date.now() - startedAt,
        aborted: true,
      };
    }

    let removedCount = 0;
    if (pruneDisappeared) {
      const scannedKeys = new Set(newlyScanned.map((i) => i.ref.itemId));
      const preserved = existingItems.filter((i) => scannedKeys.has(i.ref.itemId));
      removedCount = existingItems.length - preserved.length;
      this.store.saveItems(source.id, newlyScanned);
    } else {
      this.store.saveItems(source.id, newlyScanned);
    }

    this.store.saveSource({
      ...source,
      state: 'connected',
      itemCount: this.store.getItems(source.id).length,
      lastScannedAt: Date.now(),
    });

    onProgress?.({ kind: 'completed', message: `扫描完成，共 ${this.store.getItems(source.id).length} 个条目` });

    return {
      sourceId: source.id,
      totalItems: this.store.getItems(source.id).length,
      addedItems: addedCount,
      unchangedItems: unchangedCount,
      removedItems: removedCount,
      durationMs: Date.now() - startedAt,
      aborted: false,
    };
  }
}
