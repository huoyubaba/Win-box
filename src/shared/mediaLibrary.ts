/**
 * Shared, serializable domain models and vocabulary for personal media-library sources.
 * TVBox/CatVod Spider sources remain a separate discovery/playback domain.
 */

export const MEDIA_LIBRARY_PROVIDER_IDS = [
  'local-folder',
  'network-share',
  'webdav',
  'emby',
  'jellyfin',
  'ali-drive',
  'quark-drive',
  'baidu-drive',
  '115-drive',
  '123-drive',
  'tianyi-drive',
] as const;

export type MediaLibraryProviderId = (typeof MEDIA_LIBRARY_PROVIDER_IDS)[number];
export type MediaLibraryProviderKind = 'local' | 'network-share' | 'webdav' | 'media-server' | 'cloud-drive';

export type MediaLibraryConnectionState =
  | 'not-tested'
  | 'connecting'
  | 'connected'
  | 'scanning'
  | 'offline'
  | 'authentication-required'
  | 'error';

export function formatConnectionStateLabel(state: MediaLibraryConnectionState): string {
  switch (state) {
    case 'not-tested': return '未测试';
    case 'connecting': return '连接中';
    case 'connected': return '已连接';
    case 'scanning': return '正在扫描';
    case 'offline': return '已离线';
    case 'authentication-required': return '需重新认证';
    case 'error': return '连接异常';
  }
}

export type MediaLibraryCapability =
  | 'browse'
  | 'search'
  | 'stream'
  | 'report-progress'
  | 'manage-favorites'
  | 'transcode';

export function formatMediaCapabilityLabel(capability: MediaLibraryCapability): string {
  switch (capability) {
    case 'browse': return '目录浏览';
    case 'search': return '库内搜索';
    case 'stream': return '媒体串流';
    case 'report-progress': return '进度同步';
    case 'manage-favorites': return '收藏同步';
    case 'transcode': return '服务端转码';
  }
}

export type MediaOperationKind =
  | 'connecting'
  | 'scanning'
  | 'metadata-matching'
  | 'resolving'
  | 'buffering'
  | 'first-frame'
  | 'playing'
  | 'completed'
  | 'failed';

export type MediaOperationErrorCategory =
  | 'network'
  | 'auth'
  | 'rate-limited'
  | 'not-found'
  | 'format-unsupported'
  | 'server-error'
  | 'cancelled'
  | 'unknown';

export interface OperationState {
  kind: MediaOperationKind;
  progressPercent?: number;
  message?: string;
  error?: {
    category: MediaOperationErrorCategory;
    recoverable: boolean;
    userAction?: string;
    detail?: string;
  };
}

export function formatOperationStateLabel(state: OperationState): string {
  switch (state.kind) {
    case 'connecting': return '正在连接来源…';
    case 'scanning':
      return `正在扫描媒体库${state.progressPercent !== undefined ? ` (${Math.round(state.progressPercent)}%)` : ''}`;
    case 'metadata-matching': return '正在匹配作品信息…';
    case 'resolving': return '正在解析播放地址…';
    case 'buffering': return '正在缓冲…';
    case 'first-frame': return '首帧渲染中…';
    case 'playing': return '正在播放';
    case 'completed': return '已完成';
    case 'failed':
      return state.error?.userAction ? `操作失败：${state.error.userAction}` : '操作失败';
  }
}

export type MediaLibraryItemKind =
  | 'movie'
  | 'series'
  | 'season'
  | 'episode'
  | 'video'
  | 'folder'
  | 'unknown';

/** Opaque provider-local identity; itemId is never assumed globally unique. */
export interface MediaLibraryItemRef {
  sourceId: string;
  itemId: string;
}

/** Safe to send to renderer and persist. Secrets are stored separately. */
export interface MediaLibrarySourceSummary {
  id: string;
  providerId: MediaLibraryProviderId;
  kind: MediaLibraryProviderKind;
  name: string;
  state: MediaLibraryConnectionState;
  lastCheckedAt?: number;
  lastScannedAt?: number;
  itemCount?: number;
  errorCode?: string;
  errorMessage?: string;
  canBrowse: boolean;
  canPlay: boolean;
  canReportProgress: boolean;
}

/** Artwork references are opaque so authenticated server URLs/tokens stay in main. */
export interface MediaArtworkRef {
  sourceId: string;
  itemId: string;
  imageKind: 'poster' | 'backdrop' | 'thumbnail';
}

/** One provider's representation of a work; not a cross-source deduplicated work. */
export interface MediaLibraryItem {
  ref: MediaLibraryItemRef;
  libraryId: string;
  kind: MediaLibraryItemKind;
  title: string;
  originalTitle?: string;
  year?: number;
  overview?: string;
  artwork?: MediaArtworkRef;
  parent?: MediaLibraryItemRef;
  seasonNumber?: number;
  episodeNumber?: number;
  durationMs?: number;
  updatedAt?: number;
  /** Provider IDs may help metadata matching, but never replace source-qualified ref. */
  externalIds?: Readonly<Record<string, string>>;
}

/** Opaque continuation token; the application must not interpret provider cursors. */
export interface MediaLibraryPage<T> {
  items: readonly T[];
  nextCursor?: string;
  complete: boolean;
}

export interface MediaLibraryDefinition {
  id: string;
  name: string;
  itemKinds: readonly MediaLibraryItemKind[];
}

/** 影片/剧集作品身份及可核验元数据 */
export interface MediaWork {
  id: string;
  title: string;
  originalTitle?: string;
  year?: number;
  kind: 'movie' | 'series' | 'other';
  externalIds?: Readonly<Record<string, string>>;
  poster?: string;
  backdrop?: string;
  overview?: string;
  genres?: readonly string[];
  rating?: number;
}

/** 用户库中的一个可播放条目；电影、季、集和特别篇信息明确 */
export interface MediaEntry {
  id: string;
  workId?: string;
  title: string;
  kind: 'movie' | 'episode' | 'special' | 'clip';
  seasonNumber?: number;
  episodeNumber?: number;
  locations: readonly MediaLocation[];
  durationMs?: number;
}

/** 条目在某个具体来源中的位置、版本和技术属性 */
export interface MediaLocation {
  id: string;
  sourceId: string;
  sourceItemId: string;
  sourceKind: MediaLibraryProviderKind;
  path?: string;
  container?: string;
  videoCodec?: string;
  audioCodec?: string;
  resolution?: { width: number; height: number };
  fileSizeBytes?: number;
  online: boolean;
  versionName?: string;
  lastVerifiedAt?: number;
}

/** 用户配置的媒体库连接实例 */
export interface MediaSource {
  id: string;
  providerId: MediaLibraryProviderId;
  kind: MediaLibraryProviderKind;
  name: string;
  state: MediaLibraryConnectionState;
  endpoint?: string;
  rootPath?: string;
  capabilities: readonly MediaLibraryCapability[];
  lastCheckedAt?: number;
  lastScannedAt?: number;
  itemCount?: number;
  errorCode?: string;
  errorMessage?: string;
}

/** 一次实际播放候选 */
export interface PlaybackCandidate {
  id: string;
  sourceId: string;
  sourceKind: MediaLibraryProviderKind;
  sourceName: string;
  sourceItemId: string;
  url: string;
  headers?: Readonly<Record<string, string>>;
  method: 'direct-play' | 'remux' | 'transcode';
  subtitles?: readonly {
    id: string;
    label: string;
    language?: string;
    url?: string;
    format: string;
  }[];
  audioTracks?: readonly {
    id: string;
    label: string;
    language?: string;
    codec?: string;
  }[];
  qualityNote?: string;
  online: boolean;
}

/** Non-secret connection config. Provider credentials live in the main-process vault. */
export interface MediaLibraryConnectionConfig {
  id: string;
  providerId: MediaLibraryProviderId;
  kind: MediaLibraryProviderKind;
  name: string;
  endpoint?: string;
  rootPath?: string;
  credentialRef?: string;
  options?: Readonly<Record<string, string | number | boolean>>;
}

export interface MediaLibraryConnectionCheck {
  connected: boolean;
  serverName?: string;
  serverVersion?: string;
  message?: string;
}

export interface MediaCatalogQuery {
  query?: string;
  kind?: 'movie' | 'series' | 'other';
  sourceId?: string;
  onlyOnline?: boolean;
  limit?: number;
  offset?: number;
}

export interface MediaWorkDetail {
  work: MediaWork;
  entries: readonly MediaEntry[];
  availableSources: readonly string[];
  totalVersions: number;
  isOnline: boolean;
}

export interface MediaLibraryDiagnosticEvent {
  timestamp: number;
  sourceName: string;
  candidateId: string;
  phase: string;
  timeToFirstFrameMs?: number;
  error?: string;
  userFacingMessage?: string;
}

export interface MediaLibraryDiagnosticsSummary {
  totalAttempts: number;
  successfulAttempts: number;
  failoverCount: number;
  averageTimeToFirstFrameMs?: number;
  errorBreakdown: Readonly<Record<string, number>>;
  recentEvents: readonly MediaLibraryDiagnosticEvent[];
}

export interface MediaLibraryCacheStats {
  totalBytes: number;
  capacityLimitBytes: number;
  itemCount: number;
}

export interface MediaLibraryCompatibilityTarget {
  name: string;
  category: 'os' | 'server' | 'player' | 'codec' | 'network';
  supportedVersion: string;
  isPassed: boolean;
  notes?: string;
}


