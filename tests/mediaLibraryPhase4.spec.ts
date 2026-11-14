import { describe, expect, it } from 'vitest';
import { AliDriveConnector } from '../src/main/mediaLibrary/connectors/AliDriveConnector';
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

describe('Phase 4: AliDrive Cloud Native Connector', () => {
  const defaultCapabilities: MediaClientPlaybackCapabilities = {
    directPlay: true,
    supportedVideoCodecs: ['h264', 'hevc'],
    supportedAudioCodecs: ['aac'],
    supportedContainers: ['mp4', 'mkv'],
    supportedSubtitleFormats: ['srt'],
  };

  it('declares correct provider ID and capabilities', () => {
    const connector = new AliDriveConnector();
    expect(connector.providerId).toBe('ali-drive');
    expect(connector.capabilities).toContain('browse');
    expect(connector.capabilities).toContain('stream');
  });

  it('handles connection check with valid token and expired token', async () => {
    const fetchFn = async (url: string, init?: RequestInit): Promise<Response> => {
      if (url.includes('/adrive/v1.0/openFile/list')) {
        const auth = (init?.headers as Record<string, string>)?.Authorization;
        if (auth === 'Bearer valid-ali-token') {
          return createMockResponse(200, { items: [] });
        }
        return createMockResponse(401, { message: 'AccessTokenInvalid' });
      }
      return createMockResponse(404, {});
    };

    const connector = new AliDriveConnector(fetchFn);
    const signal = new AbortController().signal;

    // 1. Valid token
    const validConfig: MediaLibraryConnectionConfig = {
      id: 'ali-1',
      providerId: 'ali-drive',
      kind: 'cloud-drive',
      name: '我的阿里云盘',
      options: { token: 'valid-ali-token', driveId: 'drive-123' },
    };
    const checkValid = await connector.checkConnection(validConfig, signal);
    expect(checkValid.connected).toBe(true);
    expect(checkValid.serverName).toContain('阿里云盘');

    // 2. Expired token
    const expiredConfig: MediaLibraryConnectionConfig = {
      ...validConfig,
      options: { token: 'expired-ali-token' },
    };
    const checkExpired = await connector.checkConnection(expiredConfig, signal);
    expect(checkExpired.connected).toBe(false);
    expect(checkExpired.message).toContain('已失效');

    // 3. No token
    const noTokenConfig: MediaLibraryConnectionConfig = {
      ...validConfig,
      options: {},
    };
    const checkNoToken = await connector.checkConnection(noTokenConfig, signal);
    expect(checkNoToken.connected).toBe(false);
    expect(checkNoToken.message).toContain('未配置');
  });

  it('refreshes expired access tokens via OAuth endpoint', async () => {
    const fetchFn = async (url: string, init?: RequestInit): Promise<Response> => {
      if (url.includes('/access_token')) {
        const body = JSON.parse(String(init?.body || '{}'));
        if (body.refresh_token === 'good-refresh-token') {
          return createMockResponse(200, {
            access_token: 'new-access-token',
            refresh_token: 'new-refresh-token',
            expires_in: 7200,
            default_drive_id: 'drive-999',
          });
        }
        return createMockResponse(400, { message: 'InvalidRefreshToken' });
      }
      return createMockResponse(404, {});
    };

    const connector = new AliDriveConnector(fetchFn);
    const refreshed = await connector.refreshAccessToken('good-refresh-token');
    expect(refreshed.accessToken).toBe('new-access-token');
    expect(refreshed.refreshToken).toBe('new-refresh-token');

    await expect(connector.refreshAccessToken('bad-refresh-token')).rejects.toThrow(
      '刷新令牌已失效',
    );
  });

  it('handles 429 rate limit with backoff and retry', async () => {
    let callCount = 0;
    const fetchFn = async (url: string): Promise<Response> => {
      if (url.includes('/adrive/v1.0/openFile/list')) {
        callCount++;
        if (callCount === 1) {
          // First attempt hit rate limit
          return createMockResponse(429, { message: 'TooManyRequests' });
        }
        // Second attempt succeeds
        return createMockResponse(200, { items: [] });
      }
      return createMockResponse(404, {});
    };

    const connector = new AliDriveConnector(fetchFn);
    const signal = new AbortController().signal;
    const config: MediaLibraryConnectionConfig = {
      id: 'ali-test',
      providerId: 'ali-drive',
      kind: 'cloud-drive',
      name: '阿里云盘',
      options: { token: 'valid-token' },
    };

    const check = await connector.checkConnection(config, signal);
    expect(check.connected).toBe(true);
    expect(callCount).toBe(2);
  });

  it('lists items, filters non-video files, and parses filenames', async () => {
    const fetchFn = async (url: string): Promise<Response> => {
      if (url.includes('/adrive/v1.0/openFile/list')) {
        return createMockResponse(200, {
          items: [
            {
              drive_id: 'drive-1',
              file_id: 'file-doc',
              name: 'readme.txt',
              type: 'file',
              file_extension: 'txt',
            },
            {
              drive_id: 'drive-1',
              file_id: 'file-movie',
              name: '流浪地球2.2023.2160p.mkv',
              type: 'file',
              file_extension: 'mkv',
              updated_at: '2023-01-01T00:00:00Z',
            },
            {
              drive_id: 'drive-1',
              file_id: 'file-series',
              name: 'Breaking.Bad.S01E05.mp4',
              type: 'file',
              file_extension: 'mp4',
            },
          ],
          next_marker: 'cursor-marker-2',
        });
      }
      return createMockResponse(404, {});
    };

    const connector = new AliDriveConnector(fetchFn);
    const signal = new AbortController().signal;
    const config: MediaLibraryConnectionConfig = {
      id: 'ali-test',
      providerId: 'ali-drive',
      kind: 'cloud-drive',
      name: '阿里云盘',
      options: { token: 'valid-token' },
    };

    const page = await connector.listItems(config, 'root', undefined, 10, signal);
    // readme.txt 应该被过滤掉，只保留 2 个视频文件
    expect(page.items).toHaveLength(2);
    expect(page.items[0].title).toBe('流浪地球2');
    expect(page.items[0].year).toBe(2023);
    expect(page.items[0].kind).toBe('movie');

    expect(page.items[1].title).toBe('Breaking Bad');
    expect(page.items[1].seasonNumber).toBe(1);
    expect(page.items[1].episodeNumber).toBe(5);
    expect(page.items[1].kind).toBe('episode');

    expect(page.nextCursor).toBe('cursor-marker-2');
    expect(page.complete).toBe(false);
  });

  it('resolves playback direct play URL with Referer and expiration', async () => {
    const fetchFn = async (url: string): Promise<Response> => {
      if (url.includes('/adrive/v1.0/openFile/getDownloadUrl')) {
        return createMockResponse(200, {
          url: 'https://alivdn.example.com/stream/file-123.mp4?auth_key=abc',
          expiration: '2026-11-13T23:59:59Z',
        });
      }
      return createMockResponse(404, {});
    };

    const connector = new AliDriveConnector(fetchFn);
    const signal = new AbortController().signal;
    const config: MediaLibraryConnectionConfig = {
      id: 'ali-test',
      providerId: 'ali-drive',
      kind: 'cloud-drive',
      name: '阿里云盘',
      options: { token: 'valid-token' },
    };

    const playback = await connector.resolvePlayback(
      config,
      { sourceId: 'ali-test', itemId: 'file-123' },
      defaultCapabilities,
      signal,
    );

    expect(playback.method).toBe('direct-play');
    expect(playback.url).toContain('alivdn.example.com');
    expect(playback.headers?.Referer).toContain('aliyundrive.com');
  });
});
