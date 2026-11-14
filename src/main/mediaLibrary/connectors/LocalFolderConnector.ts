import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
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

const LOCAL_CAPABILITIES: readonly MediaLibraryCapability[] = ['browse', 'search', 'stream'];

const VIDEO_EXTENSION_REGEX = /\.(mp4|m4v|mkv|avi|mov|webm|ts|m2ts|flv|rmvb|wmv|mpg|mpeg|iso)$/i;

const IGNORED_DIRECTORY_NAMES = new Set([
  '.git',
  '.svn',
  '.hg',
  'node_modules',
  '$recycle.bin',
  'system volume information',
  '@eadir',
  '#recycle',
  '.stfolder',
  '.stversions',
]);

function isVideoFile(filename: string): boolean {
  return VIDEO_EXTENSION_REGEX.test(filename.trim());
}

function shouldIgnoreDirectory(dirName: string): boolean {
  const normalized = dirName.trim().toLowerCase();
  if (normalized.startsWith('.')) return true;
  return IGNORED_DIRECTORY_NAMES.has(normalized);
}

function classifyMediaKind(filename: string): MediaLibraryItemKind {
  const name = filename.toLowerCase();
  if (/(?:s\d{1,2}e\d{1,3}|ep?\d{1,4}|第\s*\d+\s*[集话期])/i.test(name)) {
    return 'episode';
  }
  return 'movie';
}

export interface LocalFolderFilesystemPort {
  existsSync(path: string): boolean;
  statSync(path: string): { isDirectory(): boolean; isFile(): boolean; size: number; mtimeMs: number };
  readdirSync(path: string): string[];
}

export const defaultLocalFilesystem: LocalFolderFilesystemPort = {
  existsSync: (p) => existsSync(p),
  statSync: (p) => statSync(p),
  readdirSync: (p) => readdirSync(p),
};

export class LocalFolderConnector implements MediaLibraryConnector {
  readonly capabilities: readonly MediaLibraryCapability[] = LOCAL_CAPABILITIES;

  constructor(
    readonly providerId: MediaLibraryProviderId = 'local-folder',
    private readonly fs: LocalFolderFilesystemPort = defaultLocalFilesystem,
  ) {}

  async checkConnection(
    config: MediaLibraryConnectionConfig,
    _signal: AbortSignal,
  ): Promise<MediaLibraryConnectionCheck> {
    const rootPath = config.rootPath ? normalize(config.rootPath.trim()) : '';
    if (!rootPath) {
      return { connected: false, message: '根目录路径不能为空' };
    }

    try {
      if (!this.fs.existsSync(rootPath)) {
        return { connected: false, message: `路径不存在或不可达：${rootPath}` };
      }
      const stat = this.fs.statSync(rootPath);
      if (!stat.isDirectory()) {
        return { connected: false, message: `指定路径不是文件夹：${rootPath}` };
      }
      return { connected: true, serverName: rootPath };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      return { connected: false, message: `访问路径异常：${msg}` };
    }
  }

  async listLibraries(
    config: MediaLibraryConnectionConfig,
    _signal: AbortSignal,
  ): Promise<readonly MediaLibraryDefinition[]> {
    const rootPath = config.rootPath ? normalize(config.rootPath.trim()) : '';
    if (!rootPath || !this.fs.existsSync(rootPath)) return [];

    return [
      {
        id: 'default',
        name: config.name || '默认库',
        itemKinds: ['movie', 'series', 'episode', 'video'],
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
    const rootPath = config.rootPath ? normalize(config.rootPath.trim()) : '';
    if (!rootPath || !this.fs.existsSync(rootPath)) {
      return { items: [], complete: true };
    }

    const items: MediaLibraryItem[] = [];
    const queue: string[] = cursor ? [cursor] : [''];
    let nextCursor: string | undefined;

    while (queue.length > 0 && items.length < pageSize) {
      if (signal?.aborted) break;

      const currentRel = queue.shift()!;
      const currentFull = currentRel ? join(rootPath, currentRel) : rootPath;

      let entries: string[] = [];
      try {
        entries = this.fs.readdirSync(currentFull);
      } catch {
        continue;
      }

      for (const entryName of entries) {
        if (signal?.aborted) break;
        if (entryName.startsWith('.') && !isVideoFile(entryName)) continue;

        const entryRel = currentRel ? join(currentRel, entryName) : entryName;
        const entryFull = join(rootPath, entryRel);

        try {
          const stat = this.fs.statSync(entryFull);
          if (stat.isDirectory()) {
            if (!shouldIgnoreDirectory(entryName)) {
              queue.push(entryRel);
            }
          } else if (stat.isFile() && isVideoFile(entryName)) {
            const kind = classifyMediaKind(entryName);
            const stableId = entryRel.split(sep).join('/');
            items.push({
              ref: {
                sourceId: config.id,
                itemId: stableId,
              },
              libraryId,
              kind,
              title: entryName.replace(VIDEO_EXTENSION_REGEX, ''),
              updatedAt: Math.round(stat.mtimeMs),
            });

            if (items.length >= pageSize) {
              nextCursor = queue.length > 0 ? queue[0] : undefined;
              break;
            }
          }
        } catch {
          continue;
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
    const rootPath = config.rootPath ? normalize(config.rootPath.trim()) : '';
    if (!rootPath) return null;

    const fullPath = join(rootPath, ref.itemId.split('/').join(sep));
    try {
      if (!this.fs.existsSync(fullPath)) return null;
      const stat = this.fs.statSync(fullPath);
      if (!stat.isFile()) return null;

      const filename = fullPath.split(sep).pop() || ref.itemId;
      return {
        ref,
        libraryId: 'default',
        kind: classifyMediaKind(filename),
        title: filename.replace(VIDEO_EXTENSION_REGEX, ''),
        updatedAt: Math.round(stat.mtimeMs),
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
    const rootPath = config.rootPath ? normalize(config.rootPath.trim()) : '';
    const fullPath = join(rootPath, ref.itemId.split('/').join(sep));
    if (!this.fs.existsSync(fullPath)) {
      throw new Error(`媒体文件不存在：${fullPath}`);
    }

    return {
      url: pathToFileURL(fullPath).toString(),
      method: 'direct-play',
    };
  }
}
