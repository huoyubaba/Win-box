import { describe, expect, it } from 'vitest';
import {
  html5EngineStrategy,
  xgplayerEngineStrategy,
  mpvEngineStrategy,
  playerEngineRegistry,
  PlayerEngineRegistry,
  type PlayerEngineStrategy,
} from '../src/renderer/features/playback/application/playerEngineStrategy';

describe('PlayerEngineStrategy & Registry (OCP)', () => {
  it('registers and retrieves built-in strategies correctly', () => {
    expect(playerEngineRegistry.get('html5')).toBe(html5EngineStrategy);
    expect(playerEngineRegistry.get('xgplayer')).toBe(xgplayerEngineStrategy);
    expect(playerEngineRegistry.get('mpv')).toBe(mpvEngineStrategy);

    expect(html5EngineStrategy.isMpvNative).toBe(false);
    expect(xgplayerEngineStrategy.isMpvNative).toBe(false);
    expect(mpvEngineStrategy.isMpvNative).toBe(true);

    expect(html5EngineStrategy.supportsSuperResolution()).toBe(false);
    expect(xgplayerEngineStrategy.supportsSuperResolution()).toBe(false);
    expect(mpvEngineStrategy.supportsSuperResolution()).toBe(true);
  });

  it('observes readiness accurately per engine contract', () => {
    expect(html5EngineStrategy.observeReadiness({ htmlReadyState: 2 })).toBe(true);
    expect(html5EngineStrategy.observeReadiness({ htmlReadyState: 1 })).toBe(false);
    expect(html5EngineStrategy.observeReadiness({ htmlReadyState: null })).toBeUndefined();

    expect(xgplayerEngineStrategy.observeReadiness({ htmlReadyState: 3 })).toBe(true);
    expect(xgplayerEngineStrategy.observeReadiness({ htmlReadyState: 0 })).toBe(false);

    expect(mpvEngineStrategy.observeReadiness({ mpvLoaded: true })).toBe(true);
    expect(mpvEngineStrategy.observeReadiness({ mpvLoaded: false })).toBe(false);
    expect(mpvEngineStrategy.observeReadiness({ mpvLoaded: null })).toBeUndefined();
  });

  it('allows registering custom player engine strategies dynamically without modifying existing code (OCP)', () => {
    const customRegistry = new PlayerEngineRegistry();
    const customStrategy: PlayerEngineStrategy = {
      id: 'engine:vlc',
      label: 'VLC Media Player',
      capabilities: ['seek', 'rate'],
      isMpvNative: false,
      usesHtmlMediaElement: false,
      observeReadiness: () => true,
      supportsSuperResolution: () => false,
    };

    customRegistry.register(customStrategy);
    expect(customRegistry.get('engine:vlc')).toBe(customStrategy);
    expect(customRegistry.getOrFallback('engine:vlc').label).toBe('VLC Media Player');
    expect(customRegistry.getOrFallback('unknown:engine' as any)).toBe(html5EngineStrategy);
  });
});
