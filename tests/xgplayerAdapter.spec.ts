// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { fitModeToVideoFillMode, XgPlayerAdapter } from '../src/renderer/features/playback/xgplayer/XgPlayerAdapter';

describe('ByteDance XGPlayer (西瓜播放器) Industrial Kernel Adapter', () => {
  it('correctly maps application fit modes to xgplayer video fill modes', () => {
    expect(fitModeToVideoFillMode('contain')).toBe('contain');
    expect(fitModeToVideoFillMode('cover')).toBe('cover');
    expect(fitModeToVideoFillMode('fill')).toBe('fill');
    expect(fitModeToVideoFillMode('none')).toBe('auto');
    expect(fitModeToVideoFillMode(undefined)).toBe('contain');
  });

  it('manages XgPlayerAdapter lifecycle, event binding, and method invocation', () => {
    const fakeEl = document.createElement('div');
    const onTimeUpdate = vi.fn();
    const onPlay = vi.fn();
    const onPause = vi.fn();

    const adapter = new XgPlayerAdapter({
      el: fakeEl,
      url: 'http://cdn.test/movie.mp4',
      autoplay: false,
      volume: 0.8,
      callbacks: {
        onTimeUpdate,
        onPlay,
        onPause,
      },
    });

    expect(typeof adapter.play).toBe('function');
    expect(typeof adapter.pause).toBe('function');
    expect(typeof adapter.seek).toBe('function');
    expect(typeof adapter.setVolume).toBe('function');
    expect(typeof adapter.setPlaybackRate).toBe('function');
    expect(typeof adapter.switchUrl).toBe('function');

    adapter.setVolume(0.5);
    adapter.setPlaybackRate(1.5);
    adapter.seek(60);

    adapter.destroy();
    expect(adapter.isPaused()).toBe(true);
  });
});
