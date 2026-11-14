export interface PlaybackProgressSyncRecord {
  workId: string;
  entryId: string;
  positionMs: number;
  durationMs?: number;
  updatedAt: number;
  deviceId: string;
}

export interface UserFavoriteSyncRecord {
  workId: string;
  favoritedAt: number;
  deviceId: string;
}

export interface SyncPayload {
  version: 1;
  exportedAt: number;
  progress: Record<string, PlaybackProgressSyncRecord>;
  favorites: Record<string, UserFavoriteSyncRecord>;
}

export interface SyncStoragePort {
  read(remotePath: string): Promise<string | null>;
  write(remotePath: string, content: string): Promise<void>;
}

/**
 * 跨设备进度与偏好确定性合并（Last-Write-Wins 与安全时钟回退）
 */
export function mergeProgressRecord(
  local?: PlaybackProgressSyncRecord,
  remote?: PlaybackProgressSyncRecord,
): PlaybackProgressSyncRecord | undefined {
  if (!local) return remote;
  if (!remote) return local;

  // 1. 时间戳较新者胜出，确保不被较旧记录覆盖
  if (remote.updatedAt > local.updatedAt) {
    return remote;
  }
  if (local.updatedAt > remote.updatedAt) {
    return local;
  }

  // 2. 时间戳完全相同时，进度较大者优先（避免续播进度倒退）
  if (remote.positionMs > local.positionMs) {
    return remote;
  }
  return local;
}

export function mergeSyncPayload(
  local: SyncPayload,
  remote: SyncPayload,
): SyncPayload {
  const mergedProgress: Record<string, PlaybackProgressSyncRecord> = {
    ...local.progress,
  };

  for (const [key, remoteRec] of Object.entries(remote.progress)) {
    const localRec = mergedProgress[key];
    const merged = mergeProgressRecord(localRec, remoteRec);
    if (merged) {
      mergedProgress[key] = merged;
    }
  }

  const mergedFavorites: Record<string, UserFavoriteSyncRecord> = {
    ...local.favorites,
  };

  for (const [key, remoteFav] of Object.entries(remote.favorites)) {
    const localFav = mergedFavorites[key];
    if (!localFav || remoteFav.favoritedAt > localFav.favoritedAt) {
      mergedFavorites[key] = remoteFav;
    }
  }

  return {
    version: 1,
    exportedAt: Math.max(local.exportedAt, remote.exportedAt),
    progress: mergedProgress,
    favorites: mergedFavorites,
  };
}

export class MediaSyncService {
  private readonly remoteFilePath = '/winbox-sync/media-sync.json';

  constructor(
    private readonly storagePort: SyncStoragePort,
    private readonly deviceId: string = 'winbox-pc',
  ) {}

  async sync(localPayload: SyncPayload): Promise<SyncPayload> {
    let remotePayload: SyncPayload | null = null;
    try {
      const raw = await this.storagePort.read(this.remoteFilePath);
      if (raw) {
        remotePayload = JSON.parse(raw) as SyncPayload;
      }
    } catch {
      // 首次同步或远端不存在
    }

    const merged = remotePayload
      ? mergeSyncPayload(localPayload, remotePayload)
      : localPayload;

    // 写回合并后的最新全量数据
    await this.storagePort.write(
      this.remoteFilePath,
      JSON.stringify(merged, null, 2),
    );

    return merged;
  }

  createInitialPayload(): SyncPayload {
    return {
      version: 1,
      exportedAt: Date.now(),
      progress: {},
      favorites: {},
    };
  }

  recordProgress(
    payload: SyncPayload,
    workId: string,
    entryId: string,
    positionMs: number,
    durationMs?: number,
  ): SyncPayload {
    const key = `${workId}:${entryId}`;
    const record: PlaybackProgressSyncRecord = {
      workId,
      entryId,
      positionMs,
      durationMs,
      updatedAt: Date.now(),
      deviceId: this.deviceId,
    };

    return {
      ...payload,
      exportedAt: Date.now(),
      progress: {
        ...payload.progress,
        [key]: record,
      },
    };
  }
}
