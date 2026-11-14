import type {
  MediaLibraryCapability,
  MediaLibraryProviderId,
  MediaSource,
} from '../../shared/mediaLibrary';
import type { DavServer } from '../../shared/webdav';

const KNOWN_DRIVE_MAP: Record<string, { providerId: MediaLibraryProviderId; name: string }> = {
  ali: { providerId: 'ali-drive', name: '阿里云盘' },
  alipan: { providerId: 'ali-drive', name: '阿里云盘' },
  quark: { providerId: 'quark-drive', name: '夸克网盘' },
  baidu: { providerId: 'baidu-drive', name: '百度网盘' },
  '115': { providerId: '115-drive', name: '115网盘' },
  '123': { providerId: '123-drive', name: '123云盘' },
  tianyi: { providerId: 'tianyi-drive', name: '天翼云盘' },
};

const WEBDAV_CAPABILITIES: readonly MediaLibraryCapability[] = ['browse', 'stream'];
const CLOUD_DRIVE_CAPABILITIES: readonly MediaLibraryCapability[] = ['browse', 'stream'];

/**
 * Pure, side-effect-free projection of legacy stores into unified MediaSource definitions.
 * Does not mutate legacy JSON files, does not test network endpoints, and never scans files at startup.
 */
export class MediaLibraryMigrationPolicy {
  /** Project legacy WebDAV servers into MediaSource descriptors without altering DavStore. */
  static projectDavServers(servers: readonly DavServer[]): readonly MediaSource[] {
    return servers.map((server) => ({
      id: `dav-${server.id}`,
      providerId: 'webdav',
      kind: 'webdav',
      name: server.name || 'WebDAV 存储',
      state: 'not-tested',
      endpoint: server.url,
      capabilities: WEBDAV_CAPABILITIES,
    }));
  }

  /** Project legacy drive credentials into MediaSource descriptors without exposing token strings. */
  static projectDriveTokens(tokens: Readonly<Record<string, string>>): readonly MediaSource[] {
    const sources: MediaSource[] = [];
    const seen = new Set<MediaLibraryProviderId>();

    for (const [providerKey, token] of Object.entries(tokens)) {
      const canonical = providerKey.trim().toLowerCase();
      const meta = KNOWN_DRIVE_MAP[canonical];
      if (!meta || seen.has(meta.providerId)) continue;
      seen.add(meta.providerId);

      const hasValidToken = typeof token === 'string' && token.trim().length > 0;
      sources.push({
        id: `drive-${canonical}`,
        providerId: meta.providerId,
        kind: 'cloud-drive',
        name: meta.name,
        state: hasValidToken ? 'connected' : 'authentication-required',
        capabilities: CLOUD_DRIVE_CAPABILITIES,
      });
    }

    return sources;
  }
}
