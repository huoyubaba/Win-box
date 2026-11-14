import type { MediaLibraryCapability, MediaLibraryProviderId } from '../../shared/mediaLibrary';
import type { MediaLibraryConnector, MediaPlaybackProgressReporter } from './MediaLibraryConnector';

/** Composition-root registry. UI code never selects or constructs concrete adapters. */
export class MediaLibraryConnectorRegistry {
  private readonly connectors = new Map<MediaLibraryProviderId, MediaLibraryConnector>();

  constructor(connectors: readonly MediaLibraryConnector[] = []) {
    for (const connector of connectors) this.register(connector);
  }

  register(connector: MediaLibraryConnector): void {
    if (this.connectors.has(connector.providerId)) {
      throw new Error(`媒体库连接器重复注册：${connector.providerId}`);
    }
    this.connectors.set(connector.providerId, connector);
  }

  get(providerId: MediaLibraryProviderId): MediaLibraryConnector {
    const connector = this.connectors.get(providerId);
    if (!connector) throw new Error(`尚未安装「${providerId}」媒体库连接器`);
    return connector;
  }

  getProgressReporter(providerId: MediaLibraryProviderId): MediaPlaybackProgressReporter | null {
    const connector = this.connectors.get(providerId);
    if (connector && 'reportProgress' in connector && typeof (connector as unknown as MediaPlaybackProgressReporter).reportProgress === 'function') {
      return connector as unknown as MediaPlaybackProgressReporter;
    }
    return null;
  }

  has(providerId: MediaLibraryProviderId): boolean {
    return this.connectors.has(providerId);
  }

  listProviders(): readonly MediaLibraryProviderId[] {
    return [...this.connectors.keys()];
  }

  getCapabilities(providerId: MediaLibraryProviderId): readonly MediaLibraryCapability[] {
    const connector = this.connectors.get(providerId);
    return connector ? connector.capabilities : [];
  }

  hasCapability(providerId: MediaLibraryProviderId, capability: MediaLibraryCapability): boolean {
    const caps = this.getCapabilities(providerId);
    return caps.includes(capability);
  }
}
