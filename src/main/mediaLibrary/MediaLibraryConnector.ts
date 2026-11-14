import type {
  MediaLibraryCapability,
  MediaLibraryConnectionCheck,
  MediaLibraryConnectionConfig,
  MediaLibraryDefinition,
  MediaLibraryItem,
  MediaLibraryItemRef,
  MediaLibraryPage,
  MediaLibraryProviderId,
} from '../../shared/mediaLibrary';

export type { MediaLibraryConnectionCheck, MediaLibraryConnectionConfig };

export interface MediaClientPlaybackCapabilities {
  directPlay: boolean;
  supportedVideoCodecs: readonly string[];
  supportedAudioCodecs: readonly string[];
  supportedContainers: readonly string[];
  supportedSubtitleFormats: readonly string[];
}

export type MediaPlaybackMethod = 'direct-play' | 'remux' | 'transcode';

/** Short-lived stream data. Implementations must not persist URL or headers. */
export interface MediaPlaybackResource {
  url: string;
  method: MediaPlaybackMethod;
  headers?: Readonly<Record<string, string>>;
  contentType?: string;
  expiresAt?: number;
}

/**
 * Main-process port implemented by local, WebDAV, media-server, and cloud adapters.
 * Long-running methods must honor AbortSignal and opaque provider cursors.
 */
export interface MediaLibraryConnector {
  readonly providerId: MediaLibraryProviderId;
  readonly capabilities: readonly MediaLibraryCapability[];
  checkConnection(config: MediaLibraryConnectionConfig, signal: AbortSignal): Promise<MediaLibraryConnectionCheck>;
  listLibraries(config: MediaLibraryConnectionConfig, signal: AbortSignal): Promise<readonly MediaLibraryDefinition[]>;
  listItems(
    config: MediaLibraryConnectionConfig,
    libraryId: string,
    cursor: string | undefined,
    pageSize: number,
    signal: AbortSignal,
  ): Promise<MediaLibraryPage<MediaLibraryItem>>;
  getItem(config: MediaLibraryConnectionConfig, ref: MediaLibraryItemRef, signal: AbortSignal): Promise<MediaLibraryItem | null>;
  resolvePlayback(
    config: MediaLibraryConnectionConfig,
    ref: MediaLibraryItemRef,
    capabilities: MediaClientPlaybackCapabilities,
    signal: AbortSignal,
  ): Promise<MediaPlaybackResource>;
}

/** Progress reporting is a separate capability; file sources need not fake it. */
export interface MediaPlaybackProgressReporter {
  reportProgress(
    config: MediaLibraryConnectionConfig,
    ref: MediaLibraryItemRef,
    positionMs: number,
    state: 'playing' | 'paused' | 'stopped',
    signal: AbortSignal,
  ): Promise<void>;
}
