// src/renderer/features/playback/xgplayer/XgPlayerAdapter.ts — 字节跳动西瓜播放器 (xgplayer v3) 工业级内核适配器
import Player, { Events } from 'xgplayer';
import HlsPlugin from 'xgplayer-hls.js';
import type { PlayerFit } from '../application/playerPreferences';

export interface XgPlayerCallbacks {
  onTimeUpdate?: (currentTime: number, duration: number) => void;
  onPlay?: () => void;
  onPause?: () => void;
  onEnded?: () => void;
  onWaiting?: () => void;
  onPlaying?: () => void;
  onError?: (error: unknown) => void;
  onVolumeChange?: (volume: number) => void;
  onPlaybackRateChange?: (rate: number) => void;
}

export interface XgPlayerConfig {
  el: HTMLElement;
  url: string;
  autoplay?: boolean;
  volume?: number;
  startTime?: number;
  fit?: PlayerFit;
  playbackRate?: number;
  callbacks?: XgPlayerCallbacks;
}

/** 画面缩放模式映射为 xgplayer 支持的填充模式 */
export function fitModeToVideoFillMode(fit?: PlayerFit): 'auto' | 'contain' | 'cover' | 'fill' {
  switch (fit) {
    case 'cover':
      return 'cover';
    case 'fill':
      return 'fill';
    case 'none':
      return 'auto';
    case 'contain':
    default:
      return 'contain';
  }
}

export class XgPlayerAdapter {
  private player: Player | null = null;
  private callbacks?: XgPlayerCallbacks;
  private destroyed = false;

  constructor(config: XgPlayerConfig) {
    this.callbacks = config.callbacks;

    const isHls = config.url.includes('.m3u8') || config.url.includes('/hls/');
    const plugins = isHls ? [HlsPlugin] : [];

    const PlayerConstructor = (Player as unknown as { default?: typeof Player }).default || Player;

    this.player = new PlayerConstructor({
      el: config.el,
      url: config.url,
      plugins,
      autoplay: config.autoplay ?? true,
      volume: config.volume ?? 1.0,
      startTime: config.startTime ?? 0,
      playbackRate: [0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 3.0],
      defaultPlaybackRate: config.playbackRate ?? 1.0,
      width: '100%',
      height: '100%',
      videoFillMode: fitModeToVideoFillMode(config.fit),
      closeVideoClick: false, // 允许单击播放/暂停
      closeVideoDblclick: false, // 允许双击全屏
      keyShortcut: false, // 快捷键由外层宿主统一协调，避免热键冲突
    });

    this.bindEvents();
  }

  private bindEvents(): void {
    if (!this.player) return;

    this.player.on(Events.TIME_UPDATE, () => {
      if (this.destroyed || !this.player) return;
      this.callbacks?.onTimeUpdate?.(this.player.currentTime || 0, this.player.duration || 0);
    });

    this.player.on(Events.PLAY, () => {
      this.callbacks?.onPlay?.();
    });

    this.player.on(Events.PAUSE, () => {
      this.callbacks?.onPause?.();
    });

    this.player.on(Events.ENDED, () => {
      this.callbacks?.onEnded?.();
    });

    this.player.on(Events.WAITING, () => {
      this.callbacks?.onWaiting?.();
    });

    this.player.on(Events.PLAYING, () => {
      this.callbacks?.onPlaying?.();
    });

    this.player.on(Events.ERROR, (err: unknown) => {
      this.callbacks?.onError?.(err);
    });

    this.player.on(Events.VOLUME_CHANGE, () => {
      if (this.player) {
        this.callbacks?.onVolumeChange?.(this.player.volume);
      }
    });

    this.player.on(Events.RATE_CHANGE, () => {
      if (this.player) {
        this.callbacks?.onPlaybackRateChange?.(this.player.playbackRate);
      }
    });
  }

  play(): Promise<void> | void {
    return this.player?.play();
  }

  pause(): void {
    this.player?.pause();
  }

  seek(seconds: number): void {
    if (!this.player) return;
    this.player.currentTime = Math.max(0, seconds);
  }

  setVolume(volume: number): void {
    if (!this.player) return;
    this.player.volume = Math.max(0, Math.min(1.0, volume));
  }

  setPlaybackRate(rate: number): void {
    if (!this.player) return;
    this.player.playbackRate = Math.max(0.25, Math.min(4.0, rate));
  }

  switchUrl(url: string): void {
    if (!this.player) return;
    this.player.switchURL(url);
  }

  getCurrentTime(): number {
    return this.player?.currentTime || 0;
  }

  getDuration(): number {
    return this.player?.duration || 0;
  }

  isPaused(): boolean {
    return this.player?.paused ?? true;
  }

  destroy(): void {
    this.destroyed = true;
    if (this.player) {
      this.player.destroy();
      this.player = null;
    }
  }
}
