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
  MediaPlaybackProgressReporter,
  MediaPlaybackResource,
} from '../MediaLibraryConnector';
import {
  cleanServerEndpoint,
  formatMediaBrowserAuthHeader,
  mapRawItemToMediaLibraryItem,
  MEDIA_SERVER_CAPABILITIES,
  msToTicks,
  negotiatePlaybackStrategy,
  type EmbyJellyfinAuthResult,
  type EmbyJellyfinPublicInfo,
  type EmbyJellyfinRawItem,
  type HttpFetchFn,
} from './MediaServerCommon';

export interface JellyfinQuickConnectInitiateResult {
  code: string;
  secret: string;
}

export interface JellyfinQuickConnectCheckResult {
  authenticated: boolean;
  secret: string;
}

export class JellyfinConnector implements MediaLibraryConnector, MediaPlaybackProgressReporter {
  readonly providerId: MediaLibraryProviderId = 'jellyfin';
  readonly capabilities: readonly MediaLibraryCapability[] = MEDIA_SERVER_CAPABILITIES;

  constructor(private readonly fetchFn: HttpFetchFn = globalThis.fetch) {}

  private getAuthToken(config: MediaLibraryConnectionConfig): string | undefined {
    return (
      (config.options?.token as string) ||
      (config.credentialRef as string) ||
      undefined
    );
  }

  private getUserId(config: MediaLibraryConnectionConfig): string | undefined {
    return (config.options?.userId as string) || undefined;
  }

  private buildHeaders(
    token?: string,
    extraHeaders?: Record<string, string>,
  ): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: formatMediaBrowserAuthHeader({}, token),
      ...extraHeaders,
    };
    if (token) {
      headers['X-Emby-Token'] = token;
    }
    return headers;
  }

  async getServerPublicInfo(
    endpoint: string,
    signal?: AbortSignal,
  ): Promise<EmbyJellyfinPublicInfo> {
    const clean = cleanServerEndpoint(endpoint);
    const res = await this.fetchFn(`${clean}/System/Info/Public`, {
      method: 'GET',
      headers: this.buildHeaders(),
      signal,
    });
    if (!res.ok) {
      throw new Error(`Jellyfin 服务状态查询失败 (${res.status})`);
    }
    return (await res.json()) as EmbyJellyfinPublicInfo;
  }

  async authenticateByName(
    endpoint: string,
    username: string,
    password = '',
    signal?: AbortSignal,
  ): Promise<EmbyJellyfinAuthResult> {
    const clean = cleanServerEndpoint(endpoint);
    const res = await this.fetchFn(`${clean}/Users/AuthenticateByName`, {
      method: 'POST',
      headers: {
        ...this.buildHeaders(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        Username: username,
        Pw: password,
      }),
      signal,
    });

    if (res.status === 401 || res.status === 400) {
      throw new Error('用户名或密码错误');
    }
    if (!res.ok) {
      throw new Error(`Jellyfin 认证失败 (${res.status})`);
    }

    const data = (await res.json()) as {
      User?: { Id: string; Name: string };
      AccessToken?: string;
      ServerId?: string;
    };

    if (!data.AccessToken || !data.User?.Id) {
      throw new Error('Jellyfin 认证响应缺失关键访问凭据');
    }

    return {
      userId: data.User.Id,
      username: data.User.Name,
      token: data.AccessToken,
      serverId: data.ServerId,
    };
  }

  async initiateQuickConnect(
    endpoint: string,
    signal?: AbortSignal,
  ): Promise<JellyfinQuickConnectInitiateResult> {
    const clean = cleanServerEndpoint(endpoint);
    const res = await this.fetchFn(`${clean}/QuickConnect/Initiate`, {
      method: 'POST',
      headers: this.buildHeaders(),
      signal,
    });
    if (!res.ok) {
      throw new Error(`初始化 Quick Connect 失败 (${res.status})`);
    }
    const data = (await res.json()) as { Code?: string; Secret?: string };
    if (!data.Code || !data.Secret) {
      throw new Error('Quick Connect 响应格式无效');
    }
    return { code: data.Code, secret: data.Secret };
  }

  async checkQuickConnect(
    endpoint: string,
    secret: string,
    signal?: AbortSignal,
  ): Promise<JellyfinQuickConnectCheckResult> {
    const clean = cleanServerEndpoint(endpoint);
    const res = await this.fetchFn(
      `${clean}/QuickConnect/Connect?secret=${encodeURIComponent(secret)}`,
      {
        method: 'GET',
        headers: this.buildHeaders(),
        signal,
      },
    );
    if (!res.ok) {
      throw new Error(`检查 Quick Connect 状态失败 (${res.status})`);
    }
    const data = (await res.json()) as { Authenticated?: boolean; Secret?: string };
    return {
      authenticated: Boolean(data.Authenticated),
      secret: data.Secret || secret,
    };
  }

  async authenticateWithQuickConnect(
    endpoint: string,
    secret: string,
    signal?: AbortSignal,
  ): Promise<EmbyJellyfinAuthResult> {
    const clean = cleanServerEndpoint(endpoint);
    const res = await this.fetchFn(`${clean}/Users/AuthenticateWithQuickConnect`, {
      method: 'POST',
      headers: {
        ...this.buildHeaders(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ Secret: secret }),
      signal,
    });
    if (!res.ok) {
      throw new Error(`Quick Connect 凭据换取失败 (${res.status})`);
    }
    const data = (await res.json()) as {
      User?: { Id: string; Name: string };
      AccessToken?: string;
      ServerId?: string;
    };
    if (!data.AccessToken || !data.User?.Id) {
      throw new Error('Quick Connect 认证响应缺失访问凭据');
    }
    return {
      userId: data.User.Id,
      username: data.User.Name,
      token: data.AccessToken,
      serverId: data.ServerId,
    };
  }

  async checkConnection(
    config: MediaLibraryConnectionConfig,
    signal: AbortSignal,
  ): Promise<MediaLibraryConnectionCheck> {
    const endpoint = cleanServerEndpoint(config.endpoint);
    if (!endpoint) {
      return { connected: false, message: 'Jellyfin 服务器地址不能为空' };
    }

    try {
      const token = this.getAuthToken(config);
      if (token) {
        const res = await this.fetchFn(`${endpoint}/System/Info`, {
          method: 'GET',
          headers: this.buildHeaders(token),
          signal,
        });

        if (res.status === 401 || res.status === 403) {
          return { connected: false, message: '认证失败：访问令牌已失效' };
        }
        if (!res.ok) {
          return {
            connected: false,
            message: `服务器响应异常 (${res.status})`,
          };
        }

        const info = (await res.json()) as EmbyJellyfinPublicInfo;
        return {
          connected: true,
          serverName: info.ServerName || 'Jellyfin Server',
          serverVersion: info.Version,
        };
      }

      const publicInfo = await this.getServerPublicInfo(endpoint, signal);
      return {
        connected: true,
        serverName: publicInfo.ServerName || 'Jellyfin Server',
        serverVersion: publicInfo.Version,
        message: '服务器可连接，请完成用户身份认证',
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
    signal: AbortSignal,
  ): Promise<readonly MediaLibraryDefinition[]> {
    const endpoint = cleanServerEndpoint(config.endpoint);
    const token = this.getAuthToken(config);
    const userId = this.getUserId(config);

    if (!endpoint || !token || !userId) {
      throw new Error('未配置 Jellyfin 连接地址或用户凭据');
    }

    const res = await this.fetchFn(`${endpoint}/Users/${userId}/Views`, {
      method: 'GET',
      headers: this.buildHeaders(token),
      signal,
    });

    if (res.status === 401 || res.status === 403) {
      throw new Error('认证失败：访问令牌已失效');
    }
    if (!res.ok) {
      throw new Error(`获取媒体库分类失败 (${res.status})`);
    }

    const data = (await res.json()) as {
      Items?: Array<{
        Id: string;
        Name: string;
        CollectionType?: string;
      }>;
    };

    return (data.Items || []).map((v) => {
      let itemKinds: readonly MediaLibraryItemKind[] = ['movie', 'series', 'video'];
      if (v.CollectionType === 'movies') {
        itemKinds = ['movie'];
      } else if (v.CollectionType === 'tvshows') {
        itemKinds = ['series', 'season', 'episode'];
      }
      return {
        id: v.Id,
        name: v.Name,
        itemKinds,
      };
    });
  }

  async listItems(
    config: MediaLibraryConnectionConfig,
    libraryId: string,
    cursor: string | undefined,
    pageSize: number,
    signal: AbortSignal,
  ): Promise<MediaLibraryPage<MediaLibraryItem>> {
    const endpoint = cleanServerEndpoint(config.endpoint);
    const token = this.getAuthToken(config);
    const userId = this.getUserId(config);

    if (!endpoint || !token || !userId) {
      throw new Error('未配置 Jellyfin 连接地址或用户凭据');
    }

    const startIndex = cursor ? parseInt(cursor, 10) || 0 : 0;
    const query = new URLSearchParams({
      ParentId: libraryId,
      StartIndex: String(startIndex),
      Limit: String(pageSize),
      Recursive: 'true',
      IncludeItemTypes: 'Movie,Series,Episode',
      Fields:
        'MediaSources,MediaStreams,Overview,Path,PrimaryImageAspectRatio,PremiereDate,ProductionYear,CommunityRating,ProviderIds',
    });

    const res = await this.fetchFn(`${endpoint}/Users/${userId}/Items?${query.toString()}`, {
      method: 'GET',
      headers: this.buildHeaders(token),
      signal,
    });

    if (res.status === 401 || res.status === 403) {
      throw new Error('认证失败：访问令牌已失效');
    }
    if (!res.ok) {
      throw new Error(`读取媒体条目失败 (${res.status})`);
    }

    const data = (await res.json()) as {
      Items?: EmbyJellyfinRawItem[];
      TotalRecordCount?: number;
    };

    const rawItems = data.Items || [];
    const items = rawItems.map((raw) =>
      mapRawItemToMediaLibraryItem(config.id, libraryId, raw),
    );
    const totalCount = data.TotalRecordCount ?? startIndex + items.length;
    const nextOffset = startIndex + items.length;
    const hasMore = nextOffset < totalCount && items.length >= pageSize;

    return {
      items,
      nextCursor: hasMore ? String(nextOffset) : undefined,
      complete: !hasMore,
    };
  }

  async getItem(
    config: MediaLibraryConnectionConfig,
    ref: MediaLibraryItemRef,
    signal: AbortSignal,
  ): Promise<MediaLibraryItem | null> {
    const endpoint = cleanServerEndpoint(config.endpoint);
    const token = this.getAuthToken(config);
    const userId = this.getUserId(config);

    if (!endpoint || !token || !userId) {
      throw new Error('未配置 Jellyfin 连接地址或用户凭据');
    }

    const res = await this.fetchFn(
      `${endpoint}/Users/${userId}/Items/${encodeURIComponent(ref.itemId)}`,
      {
        method: 'GET',
        headers: this.buildHeaders(token),
        signal,
      },
    );

    if (res.status === 404) return null;
    if (res.status === 401 || res.status === 403) {
      throw new Error('认证失败：访问令牌已失效');
    }
    if (!res.ok) {
      throw new Error(`获取媒体详情失败 (${res.status})`);
    }

    const raw = (await res.json()) as EmbyJellyfinRawItem;
    return mapRawItemToMediaLibraryItem(config.id, raw.ParentId || '', raw);
  }

  async resolvePlayback(
    config: MediaLibraryConnectionConfig,
    ref: MediaLibraryItemRef,
    capabilities: MediaClientPlaybackCapabilities,
    signal: AbortSignal,
  ): Promise<MediaPlaybackResource> {
    const endpoint = cleanServerEndpoint(config.endpoint);
    const token = this.getAuthToken(config);
    const userId = this.getUserId(config);

    if (!endpoint || !token) {
      throw new Error('未配置 Jellyfin 连接地址或访问令牌');
    }

    let rawItem: EmbyJellyfinRawItem | undefined;
    try {
      if (userId) {
        const itemRes = await this.fetchFn(
          `${endpoint}/Users/${userId}/Items/${encodeURIComponent(ref.itemId)}`,
          {
            method: 'GET',
            headers: this.buildHeaders(token),
            signal,
          },
        );
        if (itemRes.ok) {
          rawItem = (await itemRes.json()) as EmbyJellyfinRawItem;
        }
      }
    } catch {
      // 容错降级
    }

    const strategy = negotiatePlaybackStrategy(rawItem, capabilities);
    const mediaSourceId = strategy.mediaSourceId || ref.itemId;

    let url: string;
    if (strategy.method === 'direct-play') {
      url = `${endpoint}/Videos/${encodeURIComponent(ref.itemId)}/stream.${strategy.container || 'mp4'}?static=true&mediaSourceId=${encodeURIComponent(mediaSourceId)}&api_key=${encodeURIComponent(token)}`;
    } else {
      url = `${endpoint}/Videos/${encodeURIComponent(ref.itemId)}/master.m3u8?mediaSourceId=${encodeURIComponent(mediaSourceId)}&VideoCodec=h264&AudioCodec=aac&api_key=${encodeURIComponent(token)}`;
    }

    return {
      url,
      method: strategy.method,
      headers: this.buildHeaders(token),
      expiresAt: Date.now() + 3600_000,
    };
  }

  async reportProgress(
    config: MediaLibraryConnectionConfig,
    ref: MediaLibraryItemRef,
    positionMs: number,
    state: 'playing' | 'paused' | 'stopped',
    signal: AbortSignal,
  ): Promise<void> {
    const endpoint = cleanServerEndpoint(config.endpoint);
    const token = this.getAuthToken(config);
    if (!endpoint || !token) return;

    const ticks = msToTicks(positionMs);
    let path = '/Sessions/Playing/Progress';
    let body: Record<string, unknown> = {
      ItemId: ref.itemId,
      PositionTicks: ticks,
      IsPaused: state === 'paused',
      Event: state === 'paused' ? 'Pause' : 'TimeUpdate',
    };

    if (state === 'stopped') {
      path = '/Sessions/Playing/Stopped';
      body = {
        ItemId: ref.itemId,
        PositionTicks: ticks,
      };
    }

    try {
      await this.fetchFn(`${endpoint}${path}`, {
        method: 'POST',
        headers: {
          ...this.buildHeaders(token),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal,
      });
    } catch {
      // 进度上报静默失败，避免中断播放
    }
  }
}
