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
import type { DavBrowseResult, DavEntry, DavServer } from '../../../shared/webdav';
import { looksVideo } from '../../webdav/DavService';

export interface WebDavServicePort {
  test(server: DavServer): Promise<DavBrowseResult>;
  browse(id: string, path?: string): Promise<DavBrowseResult>;
  authHeader(id: string): string;
}

const WEBDAV_CAPABILITIES: readonly MediaLibraryCapability[] = ['browse', 'search', 'stream'];

function classifyDavItemKind(entry: DavEntry): MediaLibraryItemKind {
  if (entry.isDir) return 'folder';
  const name = entry.name.toLowerCase();
  if (/(?:s\d{1,2}e\d{1,3}|ep?\d{1,4}|第\s*\d+\s*[集话期])/i.test(name)) {
    return 'episode';
  }
  return 'movie';
}

export class WebDavConnector implements MediaLibraryConnector {
  readonly providerId: MediaLibraryProviderId = 'webdav';
  readonly capabilities: readonly MediaLibraryCapability[] = WEBDAV_CAPABILITIES;

  constructor(private readonly davService: WebDavServicePort) {}

  async checkConnection(
    config: MediaLibraryConnectionConfig,
    _signal: AbortSignal,
  ): Promise<MediaLibraryConnectionCheck> {
    const url = config.endpoint ? config.endpoint.trim() : '';
    if (!url) {
      return { connected: false, message: 'WebDAV 服务器地址不能为空' };
    }

    try {
      const server: DavServer = {
        id: config.id,
        name: config.name,
        url,
        username: String(config.options?.username || ''),
        password: String(config.options?.password || ''),
      };
      await this.davService.test(server);
      return { connected: true, serverName: url };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      return { connected: false, message: `WebDAV 连接失败：${msg}` };
    }
  }

  async listLibraries(
    config: MediaLibraryConnectionConfig,
    _signal: AbortSignal,
  ): Promise<readonly MediaLibraryDefinition[]> {
    return [
      {
        id: 'root',
        name: config.name || 'WebDAV 媒体库',
        itemKinds: ['movie', 'series', 'episode', 'video', 'folder'],
      },
    ];
  }

  async listItems(
    config: MediaLibraryConnectionConfig,
    libraryId: string,
    cursor: string | undefined,
    pageSize = 50,
    signal: AbortSignal,
  ): Promise<MediaLibraryPage<MediaLibraryItem>> {
    const startPath = cursor || '/';
    const queue: string[] = [startPath];
    const items: MediaLibraryItem[] = [];
    let nextCursor: string | undefined;

    while (queue.length > 0 && items.length < pageSize) {
      if (signal?.aborted) break;

      const currentPath = queue.shift()!;
      let result: DavBrowseResult;
      try {
        result = await this.davService.browse(config.id, currentPath);
      } catch {
        continue;
      }

      for (const entry of result.entries) {
        if (signal?.aborted) break;
        if (entry.name.startsWith('.') && !looksVideo(entry.name)) continue;

        if (entry.isDir) {
          queue.push(entry.path);
        } else if (looksVideo(entry.name)) {
          items.push({
            ref: {
              sourceId: config.id,
              itemId: entry.path,
            },
            libraryId,
            kind: classifyDavItemKind(entry),
            title: entry.name.replace(/\.[^.]+$/, ''),
            updatedAt: entry.mtime ? Date.parse(entry.mtime) || undefined : undefined,
          });

          if (items.length >= pageSize) {
            nextCursor = queue.length > 0 ? queue[0] : undefined;
            break;
          }
        }
      }
    }

    return {
      items,
      nextCursor: queue.length > 0 ? queue[0] : nextCursor,
      complete: queue.length === 0,
    };
  }

  async getItem(
    config: MediaLibraryConnectionConfig,
    ref: MediaLibraryItemRef,
    _signal: AbortSignal,
  ): Promise<MediaLibraryItem | null> {
    const parentPath = ref.itemId.substring(0, ref.itemId.lastIndexOf('/')) || '/';
    try {
      const result = await this.davService.browse(config.id, parentPath);
      const matched = result.entries.find((e) => e.path === ref.itemId);
      if (!matched) return null;

      return {
        ref,
        libraryId: 'root',
        kind: classifyDavItemKind(matched),
        title: matched.name.replace(/\.[^.]+$/, ''),
        updatedAt: matched.mtime ? Date.parse(matched.mtime) || undefined : undefined,
      };
    } catch {
      return null;
    }
  }

  async resolvePlayback(
    config: MediaLibraryConnectionConfig,
    ref: MediaLibraryItemRef,
    _capabilities: MediaClientPlaybackCapabilities,
    _signal: AbortSignal,
  ): Promise<MediaPlaybackResource> {
    const base = config.endpoint ? config.endpoint.replace(/\/+$/, '') : '';
    const cleanPath = ref.itemId.startsWith('/') ? ref.itemId : `/${ref.itemId}`;
    const targetUrl = `${base}${cleanPath}`;

    const headers: Record<string, string> = {};
    const auth = this.davService.authHeader(config.id);
    if (auth) {
      headers.Authorization = auth;
    }

    return {
      url: targetUrl,
      method: 'direct-play',
      headers,
    };
  }
}
