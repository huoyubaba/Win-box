// src/renderer/features/playback/danmu/DanmuJsAdapter.ts — 字节跳动 Danmu.js 工业级弹幕引擎适配器
import DanmuJs from 'danmu.js';
import type { DanmakuItem, DanmakuRegion } from '../../../../shared/danmaku';

export interface DanmuJsAdapterOptions {
  container: HTMLElement;
  items: DanmakuItem[];
  fontSize: number;
  opacity: number;
  region: DanmakuRegion;
  speed: number;
  offsetSeconds?: number;
}

/** 区域映射为 0~1 的纵向覆盖比例 */
export function regionToArea(region: DanmakuRegion): { start: number; end: number } {
  switch (region) {
    case 'quarter':
      return { start: 0, end: 0.25 };
    case 'half':
      return { start: 0, end: 0.5 };
    case 'full':
    default:
      return { start: 0, end: 1.0 };
  }
}

/** 速度倍率映射为弹幕停留时长 (毫秒，基础 5000ms) */
export function speedToDuration(speed: number): number {
  const s = Math.max(0.5, Math.min(2.5, speed || 1.0));
  return Math.round(5000 / s);
}

export class DanmuJsAdapter {
  private engine: DanmuJs | null = null;
  private container: HTMLElement;
  private offsetMs = 0;
  private sortedItems: DanmakuItem[] = [];
  private itemIndex = 0;
  private currentPlayheadMs = 0;

  constructor(options: DanmuJsAdapterOptions) {
    this.container = options.container;
    this.offsetMs = (options.offsetSeconds || 0) * 1000;
    this.setItems(options.items);

    const area = regionToArea(options.region);
    // 实例化 Danmu.js 工业级引擎（支持 CSS3 硬件加速与防碰撞重叠）
    const DanmuClass = (DanmuJs as unknown as { default?: typeof DanmuJs }).default || DanmuJs;
    this.engine = new DanmuClass({
      container: this.container,
      area: {
        start: area.start,
        end: area.end,
      },
      overlap: false, // 禁用碰撞重叠，保证画面清洁度
      direction: 'r2l', // 默认从右向左滚动
      comments: [],
    });

    this.setOpacity(options.opacity);
    this.setFontSize(options.fontSize);
    this.setSpeed(options.speed);
    this.engine.start();
  }

  /** 更新全部弹幕列表 */
  setItems(items: DanmakuItem[]): void {
    this.sortedItems = [...(items || [])].sort((a, b) => a.time - b.time);
    this.seek(this.currentPlayheadMs / 1000);
  }

  /** 播放时间推进（由 HTML5 video timeupdate 或 MPV 时钟触发） */
  tick(currentTimeSeconds: number): void {
    if (!this.engine) return;
    const nowMs = Math.round(currentTimeSeconds * 1000) + this.offsetMs;
    this.currentPlayheadMs = nowMs;

    // 向后查找到达当前时间戳的待发射弹幕 (窗口为 [nowMs - 200, nowMs + 100])
    while (this.itemIndex < this.sortedItems.length) {
      const item = this.sortedItems[this.itemIndex];
      const itemMs = Math.round(item.time * 1000);

      if (itemMs > nowMs + 100) {
        break; // 尚未到达
      }

      if (itemMs >= nowMs - 300) {
        // 在发射时间窗内
        this.emitItem(item);
      }
      this.itemIndex++;
    }
  }

  private emitItem(item: DanmakuItem): void {
    if (!this.engine) return;
    const mode = item.type || 'scroll';
    this.engine.sendComment({
      id: `${item.time}_${Math.random().toString(36).slice(2, 7)}`,
      txt: item.text,
      mode: mode === 'scroll' ? 'scroll' : mode === 'top' ? 'top' : 'bottom',
      style: {
        color: item.color || '#FFFFFF',
        textShadow: '0 0 2px #000, 1px 1px 2px #000',
      },
    });
  }

  /** 跳转/拖动进度条 (Seek) */
  seek(timeSeconds: number): void {
    this.currentPlayheadMs = Math.round(timeSeconds * 1000) + this.offsetMs;
    this.engine?.clear();

    // 二分定位 itemIndex
    let low = 0;
    let high = this.sortedItems.length - 1;
    let found = this.sortedItems.length;

    while (low <= high) {
      const mid = (low + high) >> 1;
      const t = Math.round(this.sortedItems[mid].time * 1000);
      if (t >= this.currentPlayheadMs) {
        found = mid;
        high = mid - 1;
      } else {
        low = mid + 1;
      }
    }
    this.itemIndex = found;
  }

  play(): void {
    this.engine?.start();
  }

  pause(): void {
    this.engine?.pause();
  }

  clear(): void {
    this.engine?.clear();
  }

  setOpacity(opacity: number): void {
    const clamped = Math.max(0.1, Math.min(1.0, opacity));
    this.container.style.opacity = String(clamped);
  }

  setFontSize(fontSize: number): void {
    this.engine?.setFontSize(Math.max(12, Math.min(48, fontSize)));
  }

  setRegion(region: DanmakuRegion): void {
    const area = regionToArea(region);
    this.engine?.setArea(area);
  }

  setSpeed(speed: number): void {
    this.engine?.setAllDuration('scroll', speedToDuration(speed));
  }

  destroy(): void {
    if (this.engine) {
      this.engine.destroy();
      this.engine = null;
    }
  }
}
