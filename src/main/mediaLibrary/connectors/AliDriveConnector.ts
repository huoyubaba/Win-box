import type {
  MediaLibraryCapability,
  MediaLibraryDefinition,
  MediaLibraryItem,
  MediaLibraryItemKind,
  MediaLibraryItemRef,
  MediaLibraryPage,
  MediaLibraryProviderId,
} from '../../../shared/mediaLibrary';
import type {
  MediaClientPlaybackCapabilities,
  MediaLibraryConnectionCheck,
  MediaLibraryConnectionConfig,
  MediaLibraryConnector,
  MediaPlaybackResource,
} from '../MediaLibraryConnector';
import { parseMediaFilename } from '../catalog/MediaFilenameParser';

export type HttpFetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export type AliDriveErrorCategory =
  | 'auth-expired'
  | 'file-deleted'
  | 'permission-denied'
  | 'rate-limited'
  | 'network-error'
  | 'unknown';

export interface AliDriveTokenInfo {
  accessToken: string;
  refreshToken: string;
  expiresIn?: number;
  tokenType?: string;
  defaultDriveId?: string;
}

export interface AliDriveFileItem {
  drive_id: string;
  file_id: string;
  name: string;
  type: 'folder' | 'file';
  size?: number;
  updated_at?: string;
  created_at?: string;
  category?: string;
  file_extension?: string;
}

const ALIDRIVE_CAPABILITIES: readonly MediaLibraryCapability[] = [
  'browse',
  'search',
  'stream',
];

const VIDEO_EXTENSIONS = new Set([
  'mp4', 'mkv', 'avi', 'mov', 'wmv', 'flv', 'webm', 'ts', 'm4v', 'iso',
]);

export class AliDriveConnector implements MediaLibraryConnector {
  readonly providerId: MediaLibraryProviderId = 'ali-drive';
  readonly capabilities: readonly MediaLibraryCapability[] = ALIDRIVE_CAPABILITIES;

  private readonly apiBase: string;
  private readonly oauthBase: string;

  constructor(
    private readonly fetchFn: HttpFetchFn = globalThis.fetch,
    options: { apiBase?: string; oauthBase?: string } = {},
  ) {
    this.apiBase = options.apiBase || 'https://api.aliyundrive.com/v2';
    this.oauthBase = options.oauthBase || 'https://open.aliyundrive.com/oauth';
  }

  private getAccessToken(config: MediaLibraryConnectionConfig): string | undefined {
    return (
      (config.options?.token as string) ||
      (config.options?.accessToken as string) ||
      (config.credentialRef as string) ||
      undefined
    );
  }

  private getRefreshToken(config: MediaLibraryConnectionConfig): string | undefined {
    return (config.options?.refreshToken as string) || undefined;
  }

  private getDriveId(config: MediaLibraryConnectionConfig): string {
    return (config.options?.driveId as string) || 'default';
  }

  async refreshAccessToken(
    refreshToken: string,
    signal?: AbortSignal,
  ): Promise<AliDriveTokenInfo> {
    const res = await this.fetchFn(`${this.oauthBase}/access_token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      }),
      signal,
    });

    if (res.status === 400 || res.status === 401) {
      throw new Error('刷新令牌已失效，请重新扫码授权登录');
    }
    if (!res.ok) {
      throw new Error(`阿里云盘凭据刷新失败 (${res.status})`);
    }

    const data = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      token_type?: string;
      default_drive_id?: string;
    };

    if (!data.access_token || !data.refresh_token) {
      throw new Error('阿里云盘令牌响应格式无效');
    }

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresIn: data.expires_in,
      tokenType: data.token_type,
      defaultDriveId: data.default_drive_id,
    };
  }

  /**
   * 带自动限流退避与重试的通用 API 请求
   */
  private async requestWithRetry<T>(
    url: string,
    body: Record<string, unknown>,
    token: string,
    signal: AbortSignal,
    maxRetries = 3,
  ): Promise<T> {
    let attempt = 0;
    while (attempt <= maxRetries) {
      if (signal.aborted) {
        throw new DOMException('The operation was aborted', 'AbortError');
      }

      const res = await this.fetchFn(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal,
      });

      if (res.status === 429) {
        attempt++;
        if (attempt > maxRetries) {
          throw new Error('阿里云盘请求触发限流，请稍后重试');
        }
        const delayMs = Math.min(1000 * Math.pow(2, attempt), 4000);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }

      if (res.status === 401) {
        throw new Error('阿里云盘访问令牌已失效');
      }
      if (res.status === 404) {
        throw new Error('请求的资源或目录不存在');
      }
      if (!res.ok) {
        throw new Error(`阿里云盘接口请求失败 (${res.status})`);
      }

      return (await res.json()) as T;
    }

    throw new Error('重试次数耗尽');
  }

  async checkConnection(
    config: MediaLibraryConnectionConfig,
    signal: AbortSignal,
  ): Promise<MediaLibraryConnectionCheck> {
    const token = this.getAccessToken(config);
    if (!token) {
      return { connected: false, message: '未配置阿里云盘访问令牌，请先完成授权' };
    }

    try {
      const driveId = this.getDriveId(config);
      await this.requestWithRetry<{ items?: unknown[] }>(
        `${this.apiBase}/adrive/v1.0/openFile/list`,
        {
          drive_id: driveId,
          parent_file_id: 'root',
          limit: 1,
        },
        token,
        signal,
      );

      return {
        connected: true,
        serverName: '阿里云盘 (Open API)',
        serverVersion: 'v1.0',
      };
    } catch (err: unknown) {
      if (signal.aborted) {
        throw new DOMException('The operation was aborted', 'AbortError');
      }
      return {
        connected: false,
        message: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async listLibraries(
    config: MediaLibraryConnectionConfig,
    _signal: AbortSignal,
  ): Promise<readonly MediaLibraryDefinition[]> {
    const token = this.getAccessToken(config);
    if (!token) {
      throw new Error('未配置阿里云盘访问令牌');
    }

    const driveId = this.getDriveId(config);
    // 根目录直接作为默认主库
    return [
      {
        id: 'root',
        name: config.name || '阿里云盘主库',
        itemKinds: ['movie', 'series', 'video', 'folder'],
      },
      {
        id: `drive-${driveId}`,
        name: '资源库',
        itemKinds: ['movie', 'series', 'video', 'folder'],
      },
    ];
  }

  async listItems(
    config: MediaLibraryConnectionConfig,
    libraryId: string,
    cursor: string | undefined,
    pageSize: number,
    signal: AbortSignal,
  ): Promise<MediaLibraryPage<MediaLibraryItem>> {
    const token = this.getAccessToken(config);
    if (!token) {
      throw new Error('未配置阿里云盘访问令牌');
    }

    const driveId = this.getDriveId(config);
    const parentFileId = libraryId.startsWith('drive-') ? 'root' : libraryId;

    const data = await this.requestWithRetry<{
      items?: AliDriveFileItem[];
      next_marker?: string;
    }>(
      `${this.apiBase}/adrive/v1.0/openFile/list`,
      {
        drive_id: driveId,
        parent_file_id: parentFileId,
        limit: pageSize,
        marker: cursor || undefined,
        fields: '*',
      },
      token,
      signal,
    );

    const rawItems = data.items || [];
    const mediaItems: MediaLibraryItem[] = [];

    for (const file of rawItems) {
      const isDir = file.type === 'folder';
      const ext = (file.file_extension || '').toLowerCase();
      const isVideo = VIDEO_EXTENSIONS.has(ext);

      if (!isDir && !isVideo) {
        continue;
      }

      const parsed = parseMediaFilename(file.name);
      const itemKind: MediaLibraryItemKind = isDir
        ? 'folder'
        : parsed.kind === 'special'
          ? 'episode'
          : parsed.kind;

      mediaItems.push({
        ref: {
          sourceId: config.id,
          itemId: file.file_id,
        },
        libraryId,
        kind: itemKind,
        title: parsed.cleanTitle || file.name,
        year: parsed.year,
        seasonNumber: parsed.seasonNumber,
        episodeNumber: parsed.episodeNumber,
        updatedAt: file.updated_at ? Date.parse(file.updated_at) || undefined : undefined,
      });
    }

    const nextCursor = data.next_marker && data.next_marker.trim() ? data.next_marker : undefined;

    return {
      items: mediaItems,
      nextCursor,
      complete: !nextCursor,
    };
  }

  async getItem(
    config: MediaLibraryConnectionConfig,
    ref: MediaLibraryItemRef,
    signal: AbortSignal,
  ): Promise<MediaLibraryItem | null> {
    const token = this.getAccessToken(config);
    if (!token) {
      throw new Error('未配置阿里云盘访问令牌');
    }

    const driveId = this.getDriveId(config);
    try {
      const file = await this.requestWithRetry<AliDriveFileItem>(
        `${this.apiBase}/adrive/v1.0/openFile/get`,
        {
          drive_id: driveId,
          file_id: ref.itemId,
        },
        token,
        signal,
      );

      const parsed = parseMediaFilename(file.name);
      const itemKind: MediaLibraryItemKind = file.type === 'folder'
        ? 'folder'
        : parsed.kind === 'special'
          ? 'episode'
          : parsed.kind;

      return {
        ref,
        libraryId: 'root',
        kind: itemKind,
        title: parsed.cleanTitle || file.name,
        year: parsed.year,
        seasonNumber: parsed.seasonNumber,
        episodeNumber: parsed.episodeNumber,
        updatedAt: file.updated_at ? Date.parse(file.updated_at) || undefined : undefined,
      };
    } catch {
      return null;
    }
  }

  async resolvePlayback(
    config: MediaLibraryConnectionConfig,
    ref: MediaLibraryItemRef,
    _capabilities: MediaClientPlaybackCapabilities,
    signal: AbortSignal,
  ): Promise<MediaPlaybackResource> {
    const token = this.getAccessToken(config);
    if (!token) {
      throw new Error('未配置阿里云盘访问令牌');
    }

    const driveId = this.getDriveId(config);
    const data = await this.requestWithRetry<{
      url?: string;
      expiration?: string;
    }>(
      `${this.apiBase}/adrive/v1.0/openFile/getDownloadUrl`,
      {
        drive_id: driveId,
        file_id: ref.itemId,
        expire_sec: 14400, // 4 小时有效直链
      },
      token,
      signal,
    );

    if (!data.url) {
      throw new Error('获取阿里云盘播放直链失败');
    }

    const expiresAt = data.expiration ? Date.parse(data.expiration) : Date.now() + 14400_000;

    return {
      url: data.url,
      method: 'direct-play',
      headers: {
        Referer: 'https://www.aliyundrive.com/',
        'User-Agent': 'Win-Box/1.0',
      },
      expiresAt: Number.isFinite(expiresAt) ? expiresAt : Date.now() + 14400_000,
    };
  }
}
