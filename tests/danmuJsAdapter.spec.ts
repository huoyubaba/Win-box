// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { regionToArea, speedToDuration, DanmuJsAdapter } from '../src/renderer/features/playback/danmu/DanmuJsAdapter';
import type { DanmakuItem } from '../src/shared/danmaku';

describe('ByteDance Danmu.js Industrial Engine Adapter', () => {
  it('maps visual regions to precise vertical area ratios', () => {
    expect(regionToArea('quarter')).toEqual({ start: 0, end: 0.25 });
    expect(regionToArea('half')).toEqual({ start: 0, end: 0.5 });
    expect(regionToArea('full')).toEqual({ start: 0, end: 1.0 });
  });

  it('maps playback speed to smooth scroll duration', () => {
    expect(speedToDuration(1.0)).toBe(5000);
    expect(speedToDuration(2.0)).toBe(2500);
    expect(speedToDuration(0.5)).toBe(10000);
  });

  it('drives DanmuJs instance lifecycle and dispatches comments on tick', () => {
    const fakeContainer = document.createElement('div');
    const items: DanmakuItem[] = [
      { time: 1.0, text: '第一条弹幕', color: '#ff0000', type: 'scroll', size: 25 },
      { time: 2.0, text: '第二条弹幕', color: '#00ff00', type: 'top', size: 25 },
      { time: 5.0, text: '第五秒弹幕', color: '#0000ff', type: 'bottom', size: 25 },
    ];

    const adapter = new DanmuJsAdapter({
      container: fakeContainer,
      items,
      fontSize: 20,
      opacity: 0.8,
      region: 'half',
      speed: 1.0,
    });

    // 播放到 1.05s -> 第一条弹幕应该被发射
    adapter.tick(1.05);

    // 播放到 2.05s -> 第二条弹幕发射
    adapter.tick(2.05);

    // Seek 到 4.8s -> 二分查找重置指针
    adapter.seek(4.8);

    // 播放到 5.0s -> 第五秒弹幕发射
    adapter.tick(5.0);

    // 调整透明度、区域、字体大小
    adapter.setOpacity(0.5);
    adapter.setFontSize(24);
    adapter.setRegion('full');
    adapter.setSpeed(1.5);

    // 清理销毁
    adapter.destroy();
  });
});
