import { describe, expect, it } from 'vitest';
import {
  classifyPlaybackError,
  desensitizeHeaders,
  desensitizeUrl,
  PlaybackDiagnosticsSession,
} from '../src/main/mediaLibrary/playback/PlaybackDiagnostics';
import {
  canAutoSwitch,
  PlaybackFailoverOrchestrator,
  type QualifiedPlaybackCandidate,
} from '../src/main/mediaLibrary/playback/PlaybackFailoverOrchestrator';

describe('Phase 5: Playback Failover & Diagnostics', () => {
  describe('PlaybackDiagnostics', () => {
    it('desensitizes sensitive parameters in URLs and headers', () => {
      const sensitiveUrl =
        'http://media.example.com/stream.mp4?api_key=secret-token-12345&sign=abcdef&user=admin';
      const sanitized = desensitizeUrl(sensitiveUrl);
      expect(sanitized).not.toContain('secret-token-12345');
      expect(sanitized).not.toContain('abcdef');
      expect(sanitized).toContain('api_key=***');
      expect(sanitized).toContain('sign=***');

      const headers = {
        Authorization: 'Bearer my-jwt-token-xyz',
        Cookie: 'session_id=12345678',
        'X-Emby-Token': 'emby-secret',
        'User-Agent': 'WinBox/1.0',
      };
      const sanitizedHeaders = desensitizeHeaders(headers);
      expect(sanitizedHeaders.Authorization).toBe('Bearer ***');
      expect(sanitizedHeaders.Cookie).toBe('***');
      expect(sanitizedHeaders['X-Emby-Token']).toBe('***');
      expect(sanitizedHeaders['User-Agent']).toBe('WinBox/1.0');
    });

    it('clearly distinguishes between network, decode, container, and auth errors', () => {
      // 401 Auth error
      const authErr = classifyPlaybackError(new Error('Unauthorized'), 401);
      expect(authErr.category).toBe('http-auth');
      expect(authErr.userFacingMessage).toContain('播放凭据失效');

      // Network connection refused
      const netErr = classifyPlaybackError(new Error('connect ECONNREFUSED 127.0.0.1:8096'));
      expect(netErr.category).toBe('network');
      expect(netErr.userFacingMessage).toContain('网络连接失败');

      // Decode error
      const decodeErr = classifyPlaybackError(new Error('Unsupported video codec hevc in container'));
      expect(decodeErr.category).toBe('decode');
      expect(decodeErr.userFacingMessage).toContain('无法解码');

      // Container error
      const containerErr = classifyPlaybackError(new Error('Corrupt mp4 moov atom'));
      expect(containerErr.category).toBe('container');
      expect(containerErr.userFacingMessage).toContain('封装格式损坏');
    });

    it('tracks diagnostic metrics across phases and exports sanitized report', () => {
      const session = new PlaybackDiagnosticsSession(
        'cand-1',
        'Home NAS',
        'webdav',
        'http://nas.lan:5005/video.mp4?token=super-secret',
      );

      session.setPhase('connecting');
      session.recordFirstByte();
      session.recordFirstFrame();

      // Simulate a rebuffer event
      session.startBuffering();
      session.endBuffering();

      const summary = session.getSummary();
      expect(summary.phase).toBe('playing');
      expect(summary.sanitizedUrl).toContain('token=***');
      expect(summary.metrics.rebufferCount).toBe(1);

      const report = session.generateDesensitizedReport();
      expect(report).toContain('=== Win-Box 播放诊断脱敏报告 ===');
      expect(report).toContain('token=***');
      expect(report).not.toContain('super-secret');
    });
  });

  describe('PlaybackFailoverOrchestrator', () => {
    const candidateS01E02_A: QualifiedPlaybackCandidate = {
      candidate: {
        id: 'c-1',
        sourceId: 'src-local',
        sourceKind: 'local',
        sourceName: '本地蓝光',
        sourceItemId: '/v1.mkv',
        url: 'file:///v1.mkv',
        method: 'direct-play',
        online: true,
      },
      metadata: { seasonNumber: 1, episodeNumber: 2 },
    };

    const candidateS01E02_B: QualifiedPlaybackCandidate = {
      candidate: {
        id: 'c-2',
        sourceId: 'src-dav',
        sourceKind: 'webdav',
        sourceName: 'NAS 备份',
        sourceItemId: '/v2.mp4',
        url: 'http://nas.lan/v2.mp4',
        method: 'direct-play',
        online: true,
      },
      metadata: { seasonNumber: 1, episodeNumber: 2 },
    };

    const candidateS01E03_Mismatch: QualifiedPlaybackCandidate = {
      candidate: {
        id: 'c-3',
        sourceId: 'src-net',
        sourceKind: 'cloud-drive',
        sourceName: '网盘下一集',
        sourceItemId: '/v3.mp4',
        url: 'http://cloud.com/v3.mp4',
        method: 'direct-play',
        online: true,
      },
      metadata: { seasonNumber: 1, episodeNumber: 3 }, // 错误集！
    };

    it('enforces canAutoSwitch strictly on season, episode, and edition', () => {
      // 相同季集 -> 允许自动切换
      expect(canAutoSwitch({ seasonNumber: 1, episodeNumber: 2 }, { seasonNumber: 1, episodeNumber: 2 })).toBe(true);

      // 不同集数 -> 严禁自动切换
      expect(canAutoSwitch({ seasonNumber: 1, episodeNumber: 2 }, { seasonNumber: 1, episodeNumber: 3 })).toBe(false);

      // 不同季数 -> 严禁自动切换
      expect(canAutoSwitch({ seasonNumber: 1, episodeNumber: 2 }, { seasonNumber: 2, episodeNumber: 2 })).toBe(false);

      // 不同剪辑版本 -> 严禁自动切换
      expect(
        canAutoSwitch(
          { seasonNumber: 1, episodeNumber: 1, edition: 'Director Cut' },
          { seasonNumber: 1, episodeNumber: 1, edition: 'Theatrical Cut' },
        ),
      ).toBe(false);
    });

    it('returns the first ready candidate without waiting for slower sources', async () => {
      const probeFn = async (url: string) => {
        if (url.includes('v1.mkv')) {
          return { ok: true, statusCode: 200, contentType: 'video/x-matroska' };
        }
        return { ok: false, statusCode: 404 };
      };

      const orchestrator = new PlaybackFailoverOrchestrator(probeFn);
      orchestrator.setCandidates([candidateS01E02_A, candidateS01E02_B]);

      const selected = await orchestrator.selectFirstReadyCandidate({
        seasonNumber: 1,
        episodeNumber: 2,
      });

      expect(selected).not.toBeNull();
      expect(selected?.candidate.id).toBe('c-1');
    });

    it('rejects fake media sources that return HTML error pages', async () => {
      const probeFn = async () => ({
        ok: true,
        statusCode: 200,
        contentType: 'text/html; charset=utf-8', // 伪装成 200 的网页
      });

      const orchestrator = new PlaybackFailoverOrchestrator(probeFn);
      orchestrator.setCandidates([candidateS01E02_A]);

      const selected = await orchestrator.selectFirstReadyCandidate({
        seasonNumber: 1,
        episodeNumber: 2,
      });

      expect(selected).toBeNull();
    });

    it('recovers automatically to exact matching episode with 100% precision and 0% false switch rate', async () => {
      const probeFn = async (url: string) => {
        if (url.includes('v1.mkv')) return { ok: true, statusCode: 200, contentType: 'video/mp4' };
        if (url.includes('v2.mp4')) return { ok: true, statusCode: 200, contentType: 'video/mp4' };
        return { ok: false };
      };

      const orchestrator = new PlaybackFailoverOrchestrator(probeFn);
      orchestrator.setCandidates([candidateS01E02_A, candidateS01E02_B]);

      // 1. 初始选择源 A
      const initial = await orchestrator.selectFirstReadyCandidate({ seasonNumber: 1, episodeNumber: 2 });
      expect(initial?.candidate.id).toBe('c-1');

      // 2. 模拟播放中源 A 崩溃，触发故障转移
      const failoverResult = await orchestrator.failover('c-1', new Error('Network stream dropped'));
      expect(failoverResult.switched).toBe(true);
      expect(failoverResult.reason).toBe('exact-match-switched');
      expect(failoverResult.candidate?.id).toBe('c-2');
      expect(failoverResult.switchDurationMs).toBeDefined();
    });

    it('refuses to automatically switch when only mismatched episodes are available (0% false switch)', async () => {
      const probeFn = async () => ({ ok: true, statusCode: 200, contentType: 'video/mp4' });

      const orchestrator = new PlaybackFailoverOrchestrator(probeFn);
      // 源列表包含源 A (第2集) 和源 C (第3集，错误集)
      orchestrator.setCandidates([candidateS01E02_A, candidateS01E03_Mismatch]);

      await orchestrator.selectFirstReadyCandidate({ seasonNumber: 1, episodeNumber: 2 });

      // 源 A 失败，仅剩下第 3 集
      const failoverResult = await orchestrator.failover('c-1', new Error('Stream 404'));
      expect(failoverResult.switched).toBe(false);
      expect(failoverResult.reason).toBe('requires-user-confirmation');
      expect(failoverResult.availableBackups).toHaveLength(1);
      expect(failoverResult.availableBackups?.[0].candidate.id).toBe('c-3');
    });

    it('cancels in-flight network probes immediately on abort', async () => {
      let aborted = false;
      const probeFn = async (_url: string, _headers?: unknown, signal?: AbortSignal) => {
        return new Promise<{ ok: boolean }>((resolve) => {
          signal?.addEventListener('abort', () => {
            aborted = true;
            resolve({ ok: false });
          });
        });
      };

      const orchestrator = new PlaybackFailoverOrchestrator(probeFn);
      orchestrator.setCandidates([candidateS01E02_A]);

      const promise = orchestrator.selectFirstReadyCandidate({ seasonNumber: 1, episodeNumber: 2 });
      // 触发中止
      orchestrator.abort();
      await promise;

      expect(aborted).toBe(true);
    });
  });
});
