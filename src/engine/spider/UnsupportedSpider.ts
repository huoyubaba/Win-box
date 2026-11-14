// src/engine/spider/UnsupportedSpider.ts
// 降级爬虫：导入时已知不支持（jar dex / py / bytecode / push），运行时把失败抛给上层。
// 任务 A1：不再静默返回空 + logOnce —— 失败必须能由上层捕获并上屏，只写日志用户看不到原因。
// 每个方法覆写抛 SourceProblemError，code 由 reason 映射（PY_UNSUPPORTED / JAR_NO_RUNTIME / ...）。
import { Spider, type SpiderInit } from './Spider';
import {
  SourceProblemError,
  sourceProblemCodeForReason,
  sourceProblemTextForReason,
} from './errors';

export class UnsupportedSpider extends Spider {
  readonly reason: string;
  readonly message: string;

  constructor(init: SpiderInit, reason: string, message: string) {
    super(init);
    this.reason = reason;
    this.message = message;
  }

  override isSupported(): boolean {
    return false;
  }

  override getSupportStatus(): { supported: boolean; reason: string; message: string } {
    return {
      supported: false,
      reason: this.reason,
      message: this.message,
    };
  }

  /** 统一抛错：code 由 reason 推导，message 优先用调用方传入的人读文案 */
  private unsupported(method: string): never {
    const code = sourceProblemCodeForReason(this.reason);
    const fallback = sourceProblemTextForReason(this.reason);
    throw new SourceProblemError(
      code,
      this.message || fallback || `spider:${this.siteKey} ${method} 不支持（${this.reason}）`,
    );
  }

  /** 安全结果获取器 (Result Pattern 扩展)，便于不期望捕获异常的调用方 */
  safeExecute(_method: string): { ok: false; error: SourceProblemError } {
    const code = sourceProblemCodeForReason(this.reason);
    const fallback = sourceProblemTextForReason(this.reason);
    return {
      ok: false,
      error: new SourceProblemError(
        code,
        this.message || fallback || `spider:${this.siteKey} 不支持（${this.reason}）`,
      ),
    };
  }

  override homeContent(_filter: boolean): string {
    return this.unsupported('homeContent');
  }
  override homeVideoContent(): string {
    return this.unsupported('homeVideoContent');
  }
  override categoryContent(_tid: string, _pg: string, _filter: boolean, _extend: Record<string, string>): string {
    return this.unsupported('categoryContent');
  }
  override detailContent(_ids: string[]): string {
    return this.unsupported('detailContent');
  }
  override searchContent(_key: string, _quick: boolean): string {
    return this.unsupported('searchContent');
  }
  override searchContentPage(_key: string, _quick: boolean, _pg: string): string {
    return this.unsupported('searchContentPage');
  }
  override playerContent(_flag: string, _id: string, _vipFlags: string[], _signal?: AbortSignal): string {
    return this.unsupported('playerContent');
  }
  override liveContent(_url: string): string {
    return this.unsupported('liveContent');
  }
}
