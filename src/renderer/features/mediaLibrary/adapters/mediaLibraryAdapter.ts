import { client } from '../../../api/client';
import type {
  MediaCatalogQuery,
  MediaLibraryCacheStats,
  MediaLibraryCompatibilityTarget,
  MediaLibraryConnectionCheck,
  MediaLibraryConnectionConfig,
  MediaLibraryDiagnosticsSummary,
  MediaLibraryItemRef,
  MediaSource,
  MediaWork,
  MediaWorkDetail,
  PlaybackCandidate,
} from '../../../../shared/mediaLibrary';

export interface MediaLibraryPort {
  listSources(): Promise<readonly MediaSource[]>;
  testSource(config: MediaLibraryConnectionConfig): Promise<MediaLibraryConnectionCheck>;
  saveSource(source: MediaSource): Promise<void>;
  removeSource(sourceId: string, removeCachedItems?: boolean): Promise<void>;
  startScan(config: MediaLibraryConnectionConfig): Promise<{ totalItems: number; addedItems: number; durationMs: number }>;
  queryCatalog(params: MediaCatalogQuery): Promise<readonly MediaWork[]>;
  getWorkDetail(workId: string): Promise<MediaWorkDetail | null>;
  resolvePlayback(source: Partial<MediaSource>, itemRef: MediaLibraryItemRef): Promise<PlaybackCandidate | null>;
  reportProgress(
    source: Partial<MediaSource>,
    itemRef: MediaLibraryItemRef,
    positionMs: number,
    state: 'playing' | 'paused' | 'stopped',
  ): Promise<void>;
  pickDirectory(): Promise<{ canceled: boolean; directoryPath?: string }>;
  getDiagnostics(): Promise<MediaLibraryDiagnosticsSummary>;
  getCacheStats(): Promise<MediaLibraryCacheStats>;
  clearCache(): Promise<{ ok: boolean; freedBytes: number }>;
  exportSync(): Promise<{ json: string; exportedAt: number }>;
  importSync(json: string): Promise<{ ok: boolean; mergedProgressCount: number }>;
  getCompatibilityMatrix(): Promise<readonly MediaLibraryCompatibilityTarget[]>;
}

export const mediaLibraryAdapter: MediaLibraryPort = {
  listSources() {
    return client.mediaLibrarySourcesList();
  },
  testSource(config) {
    return client.mediaLibrarySourceTest(config);
  },
  async saveSource(source) {
    await client.mediaLibrarySourceSave(source);
  },
  async removeSource(sourceId, removeCachedItems = true) {
    await client.mediaLibrarySourceRemove(sourceId, removeCachedItems);
  },
  startScan(config) {
    return client.mediaLibraryScanStart(config);
  },
  queryCatalog(params) {
    return client.mediaLibraryCatalogQuery(params);
  },
  getWorkDetail(workId) {
    return client.mediaLibraryWorkDetail(workId);
  },
  resolvePlayback(source, itemRef) {
    return client.mediaLibraryResolvePlayback(source, itemRef);
  },
  reportProgress(source, itemRef, positionMs, state) {
    return client.mediaLibraryReportProgress(source, itemRef, positionMs, state);
  },
  pickDirectory() {
    return client.mediaLibraryPickDirectory();
  },
  getDiagnostics() {
    return client.mediaLibraryDiagnosticsGet();
  },
  getCacheStats() {
    return client.mediaLibraryCacheStats();
  },
  clearCache() {
    return client.mediaLibraryCacheClear();
  },
  exportSync() {
    return client.mediaLibrarySyncExport();
  },
  importSync(json) {
    return client.mediaLibrarySyncImport(json);
  },
  getCompatibilityMatrix() {
    return client.mediaLibraryCompatibilityMatrix();
  },
};
