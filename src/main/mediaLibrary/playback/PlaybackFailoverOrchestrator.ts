import type { PlaybackCandidate } from '../../../shared/mediaLibrary';
import {
  PlaybackDiagnosticsSession,
  type PlaybackDiagnosticSummary,
} from './PlaybackDiagnostics';

export interface PlaybackCandidateMetadata {
  seasonNumber?: number;
  episodeNumber?: number;
  edition?: string;
}

export interface QualifiedPlaybackCandidate {
  candidate: PlaybackCandidate;
  metadata: PlaybackCandidateMetadata;
}

export type ProbeFn = (
  url: string,
  headers?: Readonly<Record<string, string>>,
  signal?: AbortSignal,
) => Promise<{
  ok: boolean;
  statusCode?: number;
  contentType?: string;
  errorMessage?: string;
}>;

export interface FailoverResult {
  switched: boolean;
  candidate?: PlaybackCandidate;
  reason?: 'exact-match-switched' | 'requires-user-confirmation' | 'no-candidates-left';
  switchDurationMs?: number;
  diagnosticSummary?: PlaybackDiagnosticSummary;
  availableBackups?: readonly QualifiedPlaybackCandidate[];
}

export function canAutoSwitch(
  current: PlaybackCandidateMetadata,
  candidate: PlaybackCandidateMetadata,
): boolean {
  const currentSeason = current.seasonNumber ?? 1;
  const candidateSeason = candidate.seasonNumber ?? 1;
  if (currentSeason !== candidateSeason) {
    return false;
  }

  const currentEp = current.episodeNumber ?? 1;
  const candidateEp = candidate.episodeNumber ?? 1;
  if (currentEp !== candidateEp) {
    return false;
  }

  if (
    current.edition &&
    candidate.edition &&
    current.edition.toLowerCase() !== candidate.edition.toLowerCase()
  ) {
    return false;
  }

  return true;
}

export class PlaybackFailoverOrchestrator {
  private abortController = new AbortController();
  private activeCandidate?: QualifiedPlaybackCandidate;
  private currentSession?: PlaybackDiagnosticsSession;
  private candidates: QualifiedPlaybackCandidate[] = [];
  private readonly probeTimeoutMs: number;
  private readonly maxConcurrency: number;

  constructor(
    private readonly probeFn: ProbeFn,
    options: { probeTimeoutMs?: number; maxConcurrency?: number } = {},
  ) {
    this.probeTimeoutMs = options.probeTimeoutMs ?? 5000;
    this.maxConcurrency = options.maxConcurrency ?? 3;
  }

  abort(): void {
    this.abortController.abort();
    this.abortController = new AbortController();
    if (this.currentSession) {
      this.currentSession.setPhase('failed');
      this.currentSession.recordError(new Error('Playback cancelled by user'));
    }
  }

  setCandidates(
    candidates: readonly QualifiedPlaybackCandidate[],
  ): void {
    this.candidates = [...candidates];
  }

  async selectFirstReadyCandidate(
    targetMetadata: PlaybackCandidateMetadata,
    externalSignal?: AbortSignal,
  ): Promise<QualifiedPlaybackCandidate | null> {
    const signal = externalSignal
      ? AbortSignal.any([this.abortController.signal, externalSignal])
      : this.abortController.signal;

    // 优先筛选同集同版本的候选
    const compatibleCandidates = this.candidates.filter((c) =>
      canAutoSwitch(targetMetadata, c.metadata),
    );

    const candidatesToProbe = compatibleCandidates.length > 0
      ? compatibleCandidates
      : this.candidates;

    if (candidatesToProbe.length === 0) return null;

    // 分批并发探测，最多 maxConcurrency 个并发
    for (let i = 0; i < candidatesToProbe.length; i += this.maxConcurrency) {
      if (signal.aborted) break;
      const batch = candidatesToProbe.slice(i, i + this.maxConcurrency);

      const probePromises = batch.map(async (item) => {
        const timeoutController = new AbortController();
        const probeSignal = AbortSignal.any([signal, timeoutController.signal]);
        const timeoutTimer = setTimeout(() => timeoutController.abort(), this.probeTimeoutMs);

        try {
          const res = await this.probeFn(
            item.candidate.url,
            item.candidate.headers,
            probeSignal,
          );
          clearTimeout(timeoutTimer);

          // 拦截返回 HTML 的虚假源
          if (res.contentType?.toLowerCase().includes('text/html')) {
            return { item, ok: false, error: '返回了网页而非媒体流' };
          }
          return { item, ok: res.ok, statusCode: res.statusCode, error: res.errorMessage };
        } catch (err) {
          clearTimeout(timeoutTimer);
          return {
            item,
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          };
        }
      });

      // 只要批次中有任一候选探测成功，立即返回该候选进入播放
      const results = await Promise.all(probePromises);
      const healthy = results.find((r) => r.ok);
      if (healthy) {
        this.activeCandidate = healthy.item;
        this.currentSession = new PlaybackDiagnosticsSession(
          healthy.item.candidate.id,
          healthy.item.candidate.sourceName,
          healthy.item.candidate.sourceKind,
          healthy.item.candidate.url,
        );
        this.currentSession.setPhase('connecting');
        this.currentSession.recordFirstByte();
        return healthy.item;
      }
    }

    return null;
  }

  async failover(
    failedCandidateId: string,
    failureError?: unknown,
    statusCode?: number,
  ): Promise<FailoverResult> {
    const switchStartTime = Date.now();

    if (this.currentSession && this.currentSession.candidateId === failedCandidateId) {
      this.currentSession.recordError(failureError || new Error('Playback interrupted'), statusCode);
    }
    const diagnosticSummary = this.currentSession?.getSummary();

    // 剔除已失败的候选
    this.candidates = this.candidates.filter(
      (c) => c.candidate.id !== failedCandidateId,
    );

    if (this.candidates.length === 0 || !this.activeCandidate) {
      return {
        switched: false,
        reason: 'no-candidates-left',
        diagnosticSummary,
      };
    }

    const currentMetadata = this.activeCandidate.metadata;

    // 检查是否有高置信度同集候选
    const autoSwitchCandidates = this.candidates.filter((c) =>
      canAutoSwitch(currentMetadata, c.metadata),
    );

    if (autoSwitchCandidates.length === 0) {
      // 仅剩不同季/不同集/不同剪辑版本：严禁静默切换，必须交由用户手动确认
      return {
        switched: false,
        reason: 'requires-user-confirmation',
        diagnosticSummary,
        availableBackups: this.candidates,
      };
    }

    // 探测下一个可用同集候选
    const nextItem = await this.selectFirstReadyCandidate(currentMetadata);
    if (!nextItem) {
      return {
        switched: false,
        reason: 'no-candidates-left',
        diagnosticSummary,
        availableBackups: this.candidates,
      };
    }

    const switchDuration = Date.now() - switchStartTime;
    if (this.currentSession) {
      this.currentSession.recordFailoverDuration(switchDuration);
    }

    return {
      switched: true,
      candidate: nextItem.candidate,
      reason: 'exact-match-switched',
      switchDurationMs: switchDuration,
      diagnosticSummary,
      availableBackups: this.candidates,
    };
  }

  getCurrentSession(): PlaybackDiagnosticsSession | undefined {
    return this.currentSession;
  }

  getActiveCandidate(): QualifiedPlaybackCandidate | undefined {
    return this.activeCandidate;
  }
}
