import { describe, expect, it } from 'vitest';
import { EmbyConnector } from '../src/main/mediaLibrary/connectors/EmbyConnector';
import { JellyfinConnector } from '../src/main/mediaLibrary/connectors/JellyfinConnector';
import { MediaLibraryConnectorRegistry } from '../src/main/mediaLibrary/MediaLibraryConnectorRegistry';
import type { MediaClientPlaybackCapabilities, MediaLibraryConnectionConfig } from '../src/main/mediaLibrary/MediaLibraryConnector';

function createMockResponse(status: number, data: unknown, statusText = 'OK'): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText,
    json: async () => data,
    text: async () => JSON.stringify(data),
  } as unknown as Response;
}

describe('Phase 2: Emby & Jellyfin Media Server Connectors', () => {
  const defaultCapabilities: MediaClientPlaybackCapabilities = {
    directPlay: true,
    supportedVideoCodecs: ['h264', 'hevc'],
    supportedAudioCodecs: ['aac', 'mp3'],
    supportedContainers: ['mp4', 'mkv'],
    supportedSubtitleFormats: ['srt', 'ass'],
  };

  describe('EmbyConnector', () => {
    it('declares correct provider ID and capabilities', () => {
      const connector = new EmbyConnector();
      expect(connector.providerId).toBe('emby');
      expect(connector.capabilities).toContain('browse');
      expect(connector.capabilities).toContain('stream');
      expect(connector.capabilities).toContain('report-progress');
      expect(connector.capabilities).toContain('transcode');
    });

    it('handles connection check with token, public ping, and expired token', async () => {
      const fetchFn = async (url: string, init?: RequestInit): Promise<Response> => {
        if (url.includes('/System/Info') && !url.includes('/Public')) {
          const auth = (init?.headers as Record<string, string>)?.[
            'X-Emby-Token'
          ];
          if (auth === 'valid-token') {
            return createMockResponse(200, {
              ServerName: 'My Emby Home',
              Version: '4.8.0.0',
            });
          }
          return createMockResponse(401, { message: 'Unauthorized' });
        }
        if (url.includes('/System/Info/Public')) {
          return createMockResponse(200, {
            ServerName: 'My Emby Home',
            Version: '4.8.0.0',
          });
        }
        return createMockResponse(404, {});
      };

      const connector = new EmbyConnector(fetchFn);
      const signal = new AbortController().signal;

      // 1. With valid token
      const validConfig: MediaLibraryConnectionConfig = {
        id: 'emby-1',
        providerId: 'emby',
        kind: 'media-server',
        name: 'Emby Server',
        endpoint: 'http://192.168.1.100:8096',
        options: { token: 'valid-token', userId: 'user-1' },
      };
      const checkValid = await connector.checkConnection(validConfig, signal);
      expect(checkValid.connected).toBe(true);
      expect(checkValid.serverName).toBe('My Emby Home');
      expect(checkValid.serverVersion).toBe('4.8.0.0');

      // 2. With invalid / expired token
      const invalidConfig: MediaLibraryConnectionConfig = {
        ...validConfig,
        options: { token: 'expired-token' },
      };
      const checkInvalid = await connector.checkConnection(invalidConfig, signal);
      expect(checkInvalid.connected).toBe(false);
      expect(checkInvalid.message).toContain('认证失败');

      // 3. Without token (public ping)
      const noTokenConfig: MediaLibraryConnectionConfig = {
        ...validConfig,
        options: {},
      };
      const checkNoToken = await connector.checkConnection(noTokenConfig, signal);
      expect(checkNoToken.connected).toBe(true);
      expect(checkNoToken.message).toContain('请完成用户身份认证');
    });

    it('authenticates user by name and password', async () => {
      const fetchFn = async (url: string, init?: RequestInit): Promise<Response> => {
        if (url.includes('/Users/AuthenticateByName')) {
          const body = JSON.parse(String(init?.body || '{}'));
          if (body.Username === 'alice' && body.Pw === 'secret') {
            return createMockResponse(200, {
              User: { Id: 'u-123', Name: 'alice' },
              AccessToken: 'token-abc-123',
              ServerId: 'srv-001',
            });
          }
          return createMockResponse(401, { message: 'Invalid credentials' });
        }
        return createMockResponse(404, {});
      };

      const connector = new EmbyConnector(fetchFn);

      const success = await connector.authenticateByName('http://emby.lan:8096', 'alice', 'secret');
      expect(success.userId).toBe('u-123');
      expect(success.token).toBe('token-abc-123');
      expect(success.serverId).toBe('srv-001');

      await expect(
        connector.authenticateByName('http://emby.lan:8096', 'alice', 'wrong'),
      ).rejects.toThrow('用户名或密码错误');
    });

    it('lists libraries and items with pagination and metadata mapping', async () => {
      const fetchFn = async (url: string): Promise<Response> => {
        if (url.includes('/Users/u-1/Views')) {
          return createMockResponse(200, {
            Items: [
              { Id: 'lib-movies', Name: '电影库', CollectionType: 'movies' },
              { Id: 'lib-tv', Name: '电视剧', CollectionType: 'tvshows' },
            ],
          });
        }
        if (url.includes('/Users/u-1/Items')) {
          const urlObj = new URL(url);
          const startIndex = parseInt(urlObj.searchParams.get('StartIndex') || '0', 10);

          if (startIndex === 0) {
            return createMockResponse(200, {
              Items: [
                {
                  Id: 'item-1',
                  Name: '盗梦空间',
                  Type: 'Movie',
                  ProductionYear: 2010,
                  Overview: '梦中梦',
                  RunTimeTicks: 88800000000,
                  ImageTags: { Primary: 'tag1' },
                  ProviderIds: { Tmdb: '27205', Imdb: 'tt1375666' },
                },
              ],
              TotalRecordCount: 2,
            });
          }
          return createMockResponse(200, {
            Items: [
              {
                Id: 'item-2',
                Name: '星际穿越',
                Type: 'Movie',
                ProductionYear: 2014,
              },
            ],
            TotalRecordCount: 2,
          });
        }
        return createMockResponse(404, {});
      };

      const connector = new EmbyConnector(fetchFn);
      const signal = new AbortController().signal;
      const config: MediaLibraryConnectionConfig = {
        id: 'emby-test',
        providerId: 'emby',
        kind: 'media-server',
        name: 'Emby',
        endpoint: 'http://localhost:8096',
        options: { token: 'tok', userId: 'u-1' },
      };

      const libraries = await connector.listLibraries(config, signal);
      expect(libraries).toHaveLength(2);
      expect(libraries[0].name).toBe('电影库');
      expect(libraries[0].itemKinds).toEqual(['movie']);

      const page1 = await connector.listItems(config, 'lib-movies', undefined, 1, signal);
      expect(page1.items).toHaveLength(1);
      expect(page1.items[0].title).toBe('盗梦空间');
      expect(page1.items[0].year).toBe(2010);
      expect(page1.items[0].durationMs).toBe(8880000);
      expect(page1.items[0].externalIds?.tmdb).toBe('27205');
      expect(page1.items[0].artwork?.imageKind).toBe('poster');
      expect(page1.nextCursor).toBe('1');
      expect(page1.complete).toBe(false);

      const page2 = await connector.listItems(config, 'lib-movies', '1', 1, signal);
      expect(page2.items).toHaveLength(1);
      expect(page2.items[0].title).toBe('星际穿越');
      expect(page2.complete).toBe(true);
    });

    it('resolves playback with direct play or transcoding based on capabilities', async () => {
      const fetchFn = async (url: string): Promise<Response> => {
        if (url.includes('/Users/u-1/Items/item-1')) {
          return createMockResponse(200, {
            Id: 'item-1',
            Name: 'Movie 1',
            MediaSources: [
              {
                Id: 'ms-1',
                Container: 'mp4',
                SupportsDirectPlay: true,
              },
            ],
          });
        }
        if (url.includes('/Users/u-1/Items/item-2')) {
          return createMockResponse(200, {
            Id: 'item-2',
            Name: 'Movie 2',
            MediaSources: [
              {
                Id: 'ms-2',
                Container: 'avi',
                SupportsDirectPlay: false,
                SupportsTranscoding: true,
              },
            ],
          });
        }
        return createMockResponse(404, {});
      };

      const connector = new EmbyConnector(fetchFn);
      const signal = new AbortController().signal;
      const config: MediaLibraryConnectionConfig = {
        id: 'emby-test',
        providerId: 'emby',
        kind: 'media-server',
        name: 'Emby',
        endpoint: 'http://localhost:8096',
        options: { token: 'tok', userId: 'u-1' },
      };

      // Direct play
      const direct = await connector.resolvePlayback(
        config,
        { sourceId: 'emby-test', itemId: 'item-1' },
        defaultCapabilities,
        signal,
      );
      expect(direct.method).toBe('direct-play');
      expect(direct.url).toContain('/stream.mp4');
      expect(direct.url).toContain('api_key=tok');

      // Transcode
      const transcode = await connector.resolvePlayback(
        config,
        { sourceId: 'emby-test', itemId: 'item-2' },
        defaultCapabilities,
        signal,
      );
      expect(transcode.method).toBe('transcode');
      expect(transcode.url).toContain('/master.m3u8');
    });

    it('reports playback progress to Emby sessions endpoint', async () => {
      const requests: Array<{ url: string; body: unknown }> = [];
      const fetchFn = async (url: string, init?: RequestInit): Promise<Response> => {
        requests.push({ url, body: JSON.parse(String(init?.body || '{}')) });
        return createMockResponse(204, {});
      };

      const connector = new EmbyConnector(fetchFn);
      const signal = new AbortController().signal;
      const config: MediaLibraryConnectionConfig = {
        id: 'emby-test',
        providerId: 'emby',
        kind: 'media-server',
        name: 'Emby',
        endpoint: 'http://localhost:8096',
        options: { token: 'tok', userId: 'u-1' },
      };

      // Progress tick
      await connector.reportProgress(
        config,
        { sourceId: 'emby-test', itemId: 'item-10' },
        120000,
        'playing',
        signal,
      );
      expect(requests[0].url).toContain('/Sessions/Playing/Progress');
      expect((requests[0].body as { PositionTicks: number }).PositionTicks).toBe(1200000000);

      // Stopped
      await connector.reportProgress(
        config,
        { sourceId: 'emby-test', itemId: 'item-10' },
        125000,
        'stopped',
        signal,
      );
      expect(requests[1].url).toContain('/Sessions/Playing/Stopped');
    });
  });

  describe('JellyfinConnector', () => {
    it('declares correct provider ID and capabilities', () => {
      const connector = new JellyfinConnector();
      expect(connector.providerId).toBe('jellyfin');
      expect(connector.capabilities).toContain('browse');
      expect(connector.capabilities).toContain('stream');
      expect(connector.capabilities).toContain('report-progress');
      expect(connector.capabilities).toContain('transcode');
    });

    it('supports Quick Connect initiate, check, and exchange workflow', async () => {
      let isApproved = false;
      const fetchFn = async (url: string): Promise<Response> => {
        if (url.includes('/QuickConnect/Initiate')) {
          return createMockResponse(200, { Code: '889922', Secret: 'qc-secret-999' });
        }
        if (url.includes('/QuickConnect/Connect')) {
          return createMockResponse(200, {
            Authenticated: isApproved,
            Secret: 'qc-secret-999',
          });
        }
        if (url.includes('/Users/AuthenticateWithQuickConnect')) {
          return createMockResponse(200, {
            User: { Id: 'jf-user-1', Name: 'bob' },
            AccessToken: 'jf-token-xyz',
            ServerId: 'jf-server-001',
          });
        }
        return createMockResponse(404, {});
      };

      const connector = new JellyfinConnector(fetchFn);
      const signal = new AbortController().signal;

      // 1. Initiate
      const initiated = await connector.initiateQuickConnect('http://jellyfin.lan:8096', signal);
      expect(initiated.code).toBe('889922');
      expect(initiated.secret).toBe('qc-secret-999');

      // 2. Poll - pending
      const checkPending = await connector.checkQuickConnect('http://jellyfin.lan:8096', initiated.secret, signal);
      expect(checkPending.authenticated).toBe(false);

      // 3. User approves on another device
      isApproved = true;
      const checkApproved = await connector.checkQuickConnect('http://jellyfin.lan:8096', initiated.secret, signal);
      expect(checkApproved.authenticated).toBe(true);

      // 4. Exchange secret for access token
      const auth = await connector.authenticateWithQuickConnect('http://jellyfin.lan:8096', initiated.secret, signal);
      expect(auth.userId).toBe('jf-user-1');
      expect(auth.token).toBe('jf-token-xyz');
    });

    it('resolves playback direct play with mediaSourceId parameter', async () => {
      const fetchFn = async (url: string): Promise<Response> => {
        if (url.includes('/Users/u-jf/Items/item-jf-1')) {
          return createMockResponse(200, {
            Id: 'item-jf-1',
            Name: 'Jellyfin Movie',
            MediaSources: [
              {
                Id: 'jf-ms-1',
                Container: 'mkv',
                SupportsDirectPlay: true,
              },
            ],
          });
        }
        return createMockResponse(404, {});
      };

      const connector = new JellyfinConnector(fetchFn);
      const signal = new AbortController().signal;
      const config: MediaLibraryConnectionConfig = {
        id: 'jf-test',
        providerId: 'jellyfin',
        kind: 'media-server',
        name: 'Jellyfin',
        endpoint: 'http://jellyfin.local:8096',
        options: { token: 'jf-tok', userId: 'u-jf' },
      };

      const playback = await connector.resolvePlayback(
        config,
        { sourceId: 'jf-test', itemId: 'item-jf-1' },
        defaultCapabilities,
        signal,
      );
      expect(playback.method).toBe('direct-play');
      expect(playback.url).toContain('/stream.mkv');
      expect(playback.url).toContain('mediaSourceId=jf-ms-1');
      expect(playback.url).toContain('api_key=jf-tok');
    });
  });

  describe('MediaLibraryConnectorRegistry with Phase 2 Connectors', () => {
    it('registers Emby and Jellyfin and negotiates capabilities and progress reporters', () => {
      const emby = new EmbyConnector();
      const jellyfin = new JellyfinConnector();
      const registry = new MediaLibraryConnectorRegistry([emby, jellyfin]);

      expect(registry.listProviders()).toEqual(['emby', 'jellyfin']);
      expect(registry.hasCapability('emby', 'report-progress')).toBe(true);
      expect(registry.hasCapability('emby', 'transcode')).toBe(true);
      expect(registry.hasCapability('jellyfin', 'report-progress')).toBe(true);

      const embyReporter = registry.getProgressReporter('emby');
      expect(embyReporter).not.toBeNull();
      expect(typeof embyReporter?.reportProgress).toBe('function');

      const jfReporter = registry.getProgressReporter('jellyfin');
      expect(jfReporter).not.toBeNull();
      expect(typeof jfReporter?.reportProgress).toBe('function');
    });
  });
});
