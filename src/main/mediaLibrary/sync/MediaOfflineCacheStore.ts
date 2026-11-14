export interface OfflineCacheItem {
  cacheId: string;
  workId: string;
  entryId: string;
  title: string;
  fileSizeBytes: number;
  cachedAt: number;
  lastAccessedAt: number;
  localPath: string;
  status: 'downloading' | 'completed' | 'failed';
}

export interface OfflineCacheOptions {
  maxCapacityBytes: number;
  retentionDays: number;
}

export interface OfflineCacheFileSystemPort {
  deleteFile(path: string): Promise<void>;
  getAvailableDiskSpace(): Promise<number>;
}

export class MediaOfflineCacheStore {
  private items = new Map<string, OfflineCacheItem>();
  private maxCapacityBytes: number;
  private retentionDays: number;

  constructor(
    private readonly fsPort: OfflineCacheFileSystemPort,
    options: OfflineCacheOptions = {
      maxCapacityBytes: 10 * 1024 * 1024 * 1024, // 10 GB
      retentionDays: 30,
    },
  ) {
    this.maxCapacityBytes = options.maxCapacityBytes;
    this.retentionDays = options.retentionDays;
  }

  setCapacityLimit(bytes: number): void {
    this.maxCapacityBytes = bytes;
  }

  getCapacityLimit(): number {
    return this.maxCapacityBytes;
  }

  getTotalCachedBytes(): number {
    let sum = 0;
    for (const item of this.items.values()) {
      if (item.status === 'completed') {
        sum += item.fileSizeBytes;
      }
    }
    return sum;
  }

  listItems(): readonly OfflineCacheItem[] {
    return [...this.items.values()];
  }

  async preflight(fileSizeBytes: number): Promise<{
    allowed: boolean;
    reason?: string;
    evictionCandidates?: readonly OfflineCacheItem[];
  }> {
    if (fileSizeBytes > this.maxCapacityBytes) {
      return {
        allowed: false,
        reason: '媒体文件体积超过配置的离线缓存总容量上限',
      };
    }

    const diskFree = await this.fsPort.getAvailableDiskSpace();
    if (diskFree < fileSizeBytes + 512 * 1024 * 1024) {
      // 预留至少 512MB 磁盘安全边际
      return {
        allowed: false,
        reason: '磁盘剩余空间不足以容纳该媒体文件',
      };
    }

    const currentUsed = this.getTotalCachedBytes();
    if (currentUsed + fileSizeBytes <= this.maxCapacityBytes) {
      return { allowed: true };
    }

    // 需要通过 LRU 淘汰部分缓存
    const neededToFree = currentUsed + fileSizeBytes - this.maxCapacityBytes;
    const sorted = [...this.items.values()]
      .filter((i) => i.status === 'completed')
      .sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);

    let freed = 0;
    const evictionCandidates: OfflineCacheItem[] = [];
    for (const item of sorted) {
      if (freed >= neededToFree) break;
      evictionCandidates.push(item);
      freed += item.fileSizeBytes;
    }

    if (freed < neededToFree) {
      return {
        allowed: false,
        reason: '无法通过淘汰旧缓存释放足够空间',
      };
    }

    return {
      allowed: true,
      evictionCandidates,
    };
  }

  async evictItems(cacheIds: readonly string[]): Promise<void> {
    for (const id of cacheIds) {
      const item = this.items.get(id);
      if (item) {
        try {
          await this.fsPort.deleteFile(item.localPath);
        } catch {
          // 忽略底层可能已被清理的文件
        }
        this.items.delete(id);
      }
    }
  }

  async cleanExpired(now = Date.now()): Promise<number> {
    const maxAgeMs = this.retentionDays * 86400_000;
    const expiredIds: string[] = [];

    for (const item of this.items.values()) {
      if (now - item.cachedAt > maxAgeMs) {
        expiredIds.push(item.cacheId);
      }
    }

    await this.evictItems(expiredIds);
    return expiredIds.length;
  }

  registerItem(item: OfflineCacheItem): void {
    this.items.set(item.cacheId, item);
  }

  touchItem(cacheId: string, now = Date.now()): void {
    const item = this.items.get(cacheId);
    if (item) {
      item.lastAccessedAt = now;
    }
  }

  async cancelAndRemove(cacheId: string): Promise<void> {
    await this.evictItems([cacheId]);
  }
}
