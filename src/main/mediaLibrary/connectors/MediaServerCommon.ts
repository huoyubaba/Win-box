import type {
  MediaLibraryCapability,
  MediaLibraryItem,
  MediaLibraryItemKind,
  MediaLibraryItemRef,
} from '../../../shared/mediaLibrary';
import type {
  MediaClientPlaybackCapabilities,
  MediaPlaybackMethod,
} from '../MediaLibraryConnector';

export type HttpFetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export const MEDIA_SERVER_CAPABILITIES: readonly MediaLibraryCapability[] = [
  'browse',
  'search',
  'stream',
  'report-progress',
  'transcode',
];

export interface MediaServerClientHeadersOptions {
  clientName?: string;
  deviceName?: string;
  deviceId?: string;
  version?: string;
}

export function cleanServerEndpoint(endpoint?: string): string {
  if (!endpoint) return '';
  const trimmed = endpoint.trim();
  return trimmed.replace(/\/+$/, '');
}

export function formatMediaBrowserAuthHeader(
  options: MediaServerClientHeadersOptions = {},
  token?: string,
): string {
  const client = options.clientName || 'Win-Box';
  const device = options.deviceName || 'Windows PC';
  const deviceId = options.deviceId || 'winbox-pc-client';
  const version = options.version || '1.0.0';

  const parts = [
    `Client="${client}"`,
    `Device="${device}"`,
    `DeviceId="${deviceId}"`,
    `Version="${version}"`,
  ];
  if (token) {
    parts.push(`Token="${token}"`);
  }
  return `MediaBrowser ${parts.join(', ')}`;
}

export function ticksToMs(ticks?: number): number | undefined {
  if (ticks === undefined || ticks === null || ticks < 0) return undefined;
  return Math.round(ticks / 10000);
}

export function msToTicks(ms: number): number {
  if (ms < 0) return 0;
  return Math.floor(ms * 10000);
}

export function classifyMediaServerItemKind(type?: string): MediaLibraryItemKind {
  switch (type?.toLowerCase()) {
    case 'movie':
      return 'movie';
    case 'series':
      return 'series';
    case 'season':
      return 'season';
    case 'episode':
      return 'episode';
    case 'video':
      return 'video';
    case 'folder':
    case 'boxset':
    case 'collectionfolder':
      return 'folder';
    default:
      return 'unknown';
  }
}

export interface EmbyJellyfinRawItem {
  Id: string;
  Name: string;
  OriginalTitle?: string;
  Type?: string;
  CollectionType?: string;
  ProductionYear?: number;
  Overview?: string;
  Path?: string;
  RunTimeTicks?: number;
  ParentIndexNumber?: number;
  IndexNumber?: number;
  SeriesId?: string;
  SeasonId?: string;
  ParentId?: string;
  DateCreated?: string;
  ImageTags?: {
    Primary?: string;
    Backdrop?: string;
  };
  BackdropImageTags?: string[];
  ProviderIds?: Record<string, string>;
  MediaSources?: Array<{
    Id: string;
    Container?: string;
    SupportsDirectPlay?: boolean;
    SupportsDirectStream?: boolean;
    SupportsTranscoding?: boolean;
    MediaStreams?: Array<{
      Type: string;
      Codec?: string;
      IsExternal?: boolean;
      DeliveryUrl?: string;
      Index?: number;
      Language?: string;
      DisplayTitle?: string;
    }>;
  }>;
}

export function mapRawItemToMediaLibraryItem(
  sourceId: string,
  libraryId: string,
  raw: EmbyJellyfinRawItem,
): MediaLibraryItem {
  const ref: MediaLibraryItemRef = {
    sourceId,
    itemId: raw.Id,
  };

  const kind = classifyMediaServerItemKind(raw.Type);

  let parent: MediaLibraryItemRef | undefined;
  if (raw.SeasonId) {
    parent = { sourceId, itemId: raw.SeasonId };
  } else if (raw.SeriesId) {
    parent = { sourceId, itemId: raw.SeriesId };
  } else if (raw.ParentId) {
    parent = { sourceId, itemId: raw.ParentId };
  }

  const externalIds: Record<string, string> = {};
  if (raw.ProviderIds && typeof raw.ProviderIds === 'object') {
    for (const [k, v] of Object.entries(raw.ProviderIds)) {
      if (typeof v === 'string' && v.trim()) {
        externalIds[k.toLowerCase()] = v.trim();
      }
    }
  }

  return {
    ref,
    libraryId,
    kind,
    title: raw.Name || '未知标题',
    originalTitle: raw.OriginalTitle,
    year: raw.ProductionYear,
    overview: raw.Overview,
    artwork: raw.ImageTags?.Primary
      ? { sourceId, itemId: raw.Id, imageKind: 'poster' }
      : undefined,
    parent,
    seasonNumber: raw.ParentIndexNumber,
    episodeNumber: raw.IndexNumber,
    durationMs: ticksToMs(raw.RunTimeTicks),
    updatedAt: raw.DateCreated ? Date.parse(raw.DateCreated) || undefined : undefined,
    externalIds: Object.keys(externalIds).length > 0 ? externalIds : undefined,
  };
}

export interface EmbyJellyfinPublicInfo {
  ServerName?: string;
  Version?: string;
  Id?: string;
  OperatingSystem?: string;
}

export interface EmbyJellyfinAuthResult {
  userId: string;
  username: string;
  token: string;
  serverId?: string;
}

export function negotiatePlaybackStrategy(
  rawItem: EmbyJellyfinRawItem | undefined,
  capabilities: MediaClientPlaybackCapabilities,
): {
  method: MediaPlaybackMethod;
  mediaSourceId?: string;
  container?: string;
} {
  const mediaSource = rawItem?.MediaSources?.[0];
  const mediaSourceId = mediaSource?.Id || rawItem?.Id;
  const container = (mediaSource?.Container || 'mp4').toLowerCase();

  const isContainerSupported =
    !capabilities.supportedContainers.length ||
    capabilities.supportedContainers.map((c) => c.toLowerCase()).includes(container);

  const directPlayAllowed =
    capabilities.directPlay !== false &&
    mediaSource?.SupportsDirectPlay !== false &&
    isContainerSupported;

  if (directPlayAllowed) {
    return {
      method: 'direct-play',
      mediaSourceId,
      container,
    };
  }

  if (mediaSource?.SupportsDirectStream) {
    return {
      method: 'remux',
      mediaSourceId,
      container: 'm3u8',
    };
  }

  return {
    method: 'transcode',
    mediaSourceId,
    container: 'm3u8',
  };
}
