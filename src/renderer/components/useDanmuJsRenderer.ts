// src/renderer/components/useDanmuJsRenderer.ts — 字节跳动 Danmu.js 渲染 Hook
import { useEffect, useRef } from 'react';
import type { DanmakuOverlayProps } from './useDanmakuCanvasRenderer';
import { DanmuJsAdapter } from '../features/playback/danmu/DanmuJsAdapter';

export function useDanmuJsRenderer({
  videoRef,
  mpv = null,
  items,
  enabled,
  region,
  fontSize,
  opacity,
  speed,
  offset,
}: DanmakuOverlayProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const adapterRef = useRef<DanmuJsAdapter | null>(null);

  const configRef = useRef({ items, fontSize, opacity, region, speed, offset });
  useEffect(() => {
    configRef.current = { items, fontSize, opacity, region, speed, offset };
  }, [items, fontSize, opacity, region, speed, offset]);

  const mpvTimeRef = mpv?.time ?? null;

  useEffect(() => {
    if (!containerRef.current || !enabled) {
      if (adapterRef.current) {
        adapterRef.current.destroy();
        adapterRef.current = null;
      }
      return;
    }

    const {
      items: initItems,
      fontSize: initFontSize,
      opacity: initOpacity,
      region: initRegion,
      speed: initSpeed,
      offset: initOffset,
    } = configRef.current;

    const adapter = new DanmuJsAdapter({
      container: containerRef.current,
      items: initItems,
      fontSize: initFontSize,
      opacity: initOpacity,
      region: initRegion,
      speed: initSpeed,
      offsetSeconds: initOffset,
    });
    adapterRef.current = adapter;

    const video = videoRef.current;

    // 1. HTML5 视频播放事件绑定
    const handleTimeUpdate = () => {
      if (video) adapter.tick(video.currentTime);
    };
    const handlePlay = () => adapter.play();
    const handlePause = () => adapter.pause();
    const handleSeeked = () => {
      if (video) adapter.seek(video.currentTime);
    };

    if (video) {
      video.addEventListener('timeupdate', handleTimeUpdate);
      video.addEventListener('play', handlePlay);
      video.addEventListener('pause', handlePause);
      video.addEventListener('seeked', handleSeeked);
    }

    // 2. MPV 内核时间驱动 (当通过 MPV 播放时)
    let mpvTimer: ReturnType<typeof setInterval> | null = null;
    if (mpvTimeRef) {
      let lastTime = -1;
      mpvTimer = setInterval(() => {
        const t = mpvTimeRef.current;
        if (Math.abs(t - lastTime) > 1.5) {
          adapter.seek(t);
        } else {
          adapter.tick(t);
        }
        lastTime = t;
      }, 250);
    }

    return () => {
      if (video) {
        video.removeEventListener('timeupdate', handleTimeUpdate);
        video.removeEventListener('play', handlePlay);
        video.removeEventListener('pause', handlePause);
        video.removeEventListener('seeked', handleSeeked);
      }
      if (mpvTimer !== null) {
        clearInterval(mpvTimer);
      }
      adapter.destroy();
      adapterRef.current = null;
    };
  }, [videoRef, mpvTimeRef, enabled]);

  // 动态属性同步
  useEffect(() => {
    if (adapterRef.current) {
      adapterRef.current.setItems(items);
    }
  }, [items]);

  useEffect(() => {
    adapterRef.current?.setOpacity(opacity);
  }, [opacity]);

  useEffect(() => {
    adapterRef.current?.setFontSize(fontSize);
  }, [fontSize]);

  useEffect(() => {
    adapterRef.current?.setRegion(region);
  }, [region]);

  useEffect(() => {
    adapterRef.current?.setSpeed(speed);
  }, [speed]);

  return containerRef;
}
