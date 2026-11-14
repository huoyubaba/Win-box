export type PlaybackDiagnosticPhase =
  | 'idle'
  | 'resolving'
  | 'connecting'
  | 'probing'
  | 'buffering'
  | 'first-frame'
  | 'playing'
  | 'failed';

export type PlaybackErrorCategory =
  | 'network'
  | 'http-auth'
  | 'container'
  | 'decode'
  | 'timeout'
  | 'aborted'
  | 'unknown';

export interface PlaybackDiagnosticMetrics {
  phase: PlaybackDiagnosticPhase;
  startedAt: number;
  timeToFirstByteMs?: number;
  timeToFirstFrameMs?: number;
  rebufferCount: number;
  rebufferTotalDurationMs: number;
  switchSourceDurationMs?: number;
  lastBufferStartAt?: number;
  errorCategory?: PlaybackErrorCategory;
  rawErrorMessage?: string;
  statusCode?: number;
}

export interface PlaybackDiagnosticSummary {
  candidateId: string;
  sourceName: string;
  sourceKind: string;
  sanitizedUrl: string;
  phase: PlaybackDiagnosticPhase;
  metrics: PlaybackDiagnosticMetrics;
  userFacingMessage: string;
}

const SENSITIVE_PARAM_NAMES = new Set([
  'token',
  'api_key',
  'apikey',
  'auth',
  'sign',
  'signature',
  'secret',
  'password',
  'pwd',
  'key',
  'access_token',
]);

export function desensitizeUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  try {
    const parsed = new URL(rawUrl);
    if (parsed.password) {
      parsed.password = '***';
    }
    for (const [key] of parsed.searchParams.entries()) {
      if (SENSITIVE_PARAM_NAMES.has(key.toLowerCase())) {
        parsed.searchParams.set(key, '***');
      }
    }
    return parsed.toString();
  } catch {
    // 非标准 URL 简单替换
    return rawUrl.replace(/([?&](?:token|api_key|sign|password)=)[^&]+/gi, '$1***');
  }
}

export function desensitizeHeaders(
  headers?: Readonly<Record<string, string>>,
): Record<string, string> {
  if (!headers) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    const lk = k.toLowerCase();
    if (lk === 'authorization') {
      out[k] = v.startsWith('Bearer ') ? 'Bearer ***' : '***';
    } else if (lk === 'cookie' || lk.includes('token') || lk.includes('secret')) {
      out[k] = '***';
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function classifyPlaybackError(err: unknown, statusCode?: number): {
  category: PlaybackErrorCategory;
  userFacingMessage: string;
} {
  if (statusCode === 401 || statusCode === 403) {
    return {
      category: 'http-auth',
      userFacingMessage: '播放凭据失效或无权访问（401/403），请重新登录或检查权限',
    };
  }
  if (statusCode === 404) {
    return {
      category: 'network',
      userFacingMessage: '媒体资源不存在或已被删除（404）',
    };
  }
  if (statusCode && statusCode >= 500) {
    return {
      category: 'network',
      userFacingMessage: `媒体服务器暂时不可用 (${statusCode})`,
    };
  }

  const message = (err instanceof Error ? err.message : String(err)).toLowerCase();

  if (message.includes('abort') || message.includes('cancelled')) {
    return {
      category: 'aborted',
      userFacingMessage: '播放已取消',
    };
  }

  if (message.includes('timeout') || message.includes('timed out')) {
    return {
      category: 'timeout',
      userFacingMessage: '媒体源连接超时，请检查网络或切换备用线路',
    };
  }

  if (
    message.includes('econnrefused') ||
    message.includes('enotfound') ||
    message.includes('network') ||
    message.includes('failed to fetch')
  ) {
    return {
      category: 'network',
      userFacingMessage: '网络连接失败，无法访问媒体服务器',
    };
  }

  if (
    message.includes('codec') ||
    message.includes('demux') ||
    message.includes('unsupported')
  ) {
    return {
      category: 'decode',
      userFacingMessage: '播放器无法解码该视频编码，建议使用服务器转码模式',
    };
  }

  if (message.includes('format') || message.includes('corrupt') || message.includes('html')) {
    return {
      category: 'container',
      userFacingMessage: '媒体封装格式损坏或返回了非视频网页',
    };
  }

  return {
    category: 'unknown',
    userFacingMessage: '播放发生未知异常，已记录诊断日志',
  };
}

export class PlaybackDiagnosticsSession {
  private metrics: PlaybackDiagnosticMetrics;

  constructor(
    readonly candidateId: string,
    readonly sourceName: string,
    readonly sourceKind: string,
    readonly rawUrl: string,
  ) {
    this.metrics = {
      phase: 'idle',
      startedAt: Date.now(),
      rebufferCount: 0,
      rebufferTotalDurationMs: 0,
    };
  }

  setPhase(phase: PlaybackDiagnosticPhase): void {
    this.metrics.phase = phase;
  }

  recordFirstByte(): void {
    if (this.metrics.timeToFirstByteMs === undefined) {
      this.metrics.timeToFirstByteMs = Date.now() - this.metrics.startedAt;
      this.metrics.phase = 'probing';
    }
  }

  recordFirstFrame(): void {
    if (this.metrics.timeToFirstFrameMs === undefined) {
      this.metrics.timeToFirstFrameMs = Date.now() - this.metrics.startedAt;
      this.metrics.phase = 'playing';
    }
  }

  startBuffering(): void {
    this.metrics.phase = 'buffering';
    this.metrics.lastBufferStartAt = Date.now();
    this.metrics.rebufferCount++;
  }

  endBuffering(): void {
    if (this.metrics.lastBufferStartAt) {
      this.metrics.rebufferTotalDurationMs += Date.now() - this.metrics.lastBufferStartAt;
      this.metrics.lastBufferStartAt = undefined;
    }
    this.metrics.phase = 'playing';
  }

  recordFailoverDuration(durationMs: number): void {
    this.metrics.switchSourceDurationMs = durationMs;
  }

  recordError(err: unknown, statusCode?: number): void {
    this.metrics.phase = 'failed';
    this.metrics.statusCode = statusCode;
    this.metrics.rawErrorMessage = err instanceof Error ? err.message : String(err);
    const classified = classifyPlaybackError(err, statusCode);
    this.metrics.errorCategory = classified.category;
  }

  getSummary(): PlaybackDiagnosticSummary {
    const classified = this.metrics.rawErrorMessage
      ? classifyPlaybackError(this.metrics.rawErrorMessage, this.metrics.statusCode)
      : { category: this.metrics.errorCategory || 'unknown', userFacingMessage: '正常' };

    return {
      candidateId: this.candidateId,
      sourceName: this.sourceName,
      sourceKind: this.sourceKind,
      sanitizedUrl: desensitizeUrl(this.rawUrl),
      phase: this.metrics.phase,
      metrics: { ...this.metrics },
      userFacingMessage: classified.userFacingMessage,
    };
  }

  generateDesensitizedReport(): string {
    const summary = this.getSummary();
    const lines = [
      '=== Win-Box 播放诊断脱敏报告 ===',
      `时间: ${new Date().toISOString()}`,
      `候选源 ID: ${summary.candidateId}`,
      `来源名称: ${summary.sourceName} (${summary.sourceKind})`,
      `脱敏地址: ${summary.sanitizedUrl}`,
      `当前阶段: ${summary.phase}`,
      `首字节响应: ${summary.metrics.timeToFirstByteMs ?? 'N/A'} ms`,
      `首帧耗时: ${summary.metrics.timeToFirstFrameMs ?? 'N/A'} ms`,
      `重缓冲次数: ${summary.metrics.rebufferCount}`,
      `卡顿总时长: ${summary.metrics.rebufferTotalDurationMs} ms`,
      `切源耗时: ${summary.metrics.switchSourceDurationMs ?? 'N/A'} ms`,
      `故障类别: ${summary.metrics.errorCategory ?? '无'}`,
      `用户提示: ${summary.userFacingMessage}`,
    ];
    return lines.join('\n');
  }
}
