// src/shared/types/system.ts
// 系统状态、存储容量、键值持久化、日志与历史收藏类型定义

export interface DataDirStorageUsage {
  totalBytes: number;
  retainedDataBytes: number;
  browserCacheBytes: number;
  spiderCacheBytes: number;
  otherAppCacheBytes: number;
  mediaRuntimeBytes: number;
  complete: boolean;
  entriesScanned: number;
}

export interface DataDirInfo {
  path: string;
  mode: 'dev' | 'activated' | 'fallback';
  planned: string;
  reason?: string;
  storageUsage?: DataDirStorageUsage;
  migration?: {
    status: 'no-legacy' | 'moved' | 'copied' | 'already' | 'failed';
    files: number;
    bytes: number;
    skipped: number;
    cleanedLegacy: boolean;
    error?: string;
  };
}

export interface HistoryItem {
  id: string;
  sourceKey: string;
  name: string;
  pic: string;
  year?: string;
  area?: string;
  type?: string;
  flag: string;
  epIndex: number;
  epName: string;
  position: number;
  duration: number;
  updatedAt: number;
}

export interface FavoriteItem {
  id: string;
  sourceKey: string;
  name: string;
  pic: string;
  year?: string;
  area?: string;
  type?: string;
  addedAt: number;
}

export interface KVStore {
  get(k: string): string;
  set(k: string, v: string): void;
  delete(k: string): void;
}

export interface BossKeySettings {
  enabled: boolean;
  accel: string;
}

export interface Logger {
  d?(...args: unknown[]): void;
  i(t: string): void;
  w(t: string): void;
  e(t: string, err?: unknown): void;
}

export const NullLogger: Logger = {
  d: () => {},
  i: () => {},
  w: () => {},
  e: () => {},
};
