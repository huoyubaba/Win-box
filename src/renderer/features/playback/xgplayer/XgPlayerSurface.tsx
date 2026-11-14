// src/renderer/features/playback/xgplayer/XgPlayerSurface.tsx — 西瓜播放器 (xgplayer) React 组件表面
import { memo, useEffect, useRef } from 'react';
import { XgPlayerAdapter, type XgPlayerCallbacks } from './XgPlayerAdapter';
import type { PlayerFit } from '../application/playerPreferences';
import 'xgplayer/dist/index.min.css';

export interface XgPlayerSurfaceProps {
  url: string;
  autoplay?: boolean;
  startTime?: number;
  volume?: number;
  fit?: PlayerFit;
  playbackRate?: number;
  callbacks?: XgPlayerCallbacks;
  className?: string;
  style?: React.CSSProperties;
}

export const XgPlayerSurface = memo(function XgPlayerSurface(props: XgPlayerSurfaceProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const adapterRef = useRef<XgPlayerAdapter | null>(null);
  const callbacksRef = useRef(props.callbacks);
  useEffect(() => {
    callbacksRef.current = props.callbacks;
  }, [props.callbacks]);

  const { url, autoplay, startTime, volume, fit, playbackRate } = props;

  useEffect(() => {
    if (!containerRef.current || !url) return;

    const adapter = new XgPlayerAdapter({
      el: containerRef.current,
      url,
      autoplay,
      startTime,
      volume,
      fit,
      playbackRate,
      callbacks: callbacksRef.current,
    });
    adapterRef.current = adapter;

    return () => {
      adapter.destroy();
      adapterRef.current = null;
    };
  }, [url, autoplay, startTime, volume, fit, playbackRate]);

  useEffect(() => {
    if (adapterRef.current && props.volume !== undefined) {
      adapterRef.current.setVolume(props.volume);
    }
  }, [props.volume]);

  useEffect(() => {
    if (adapterRef.current && props.playbackRate !== undefined) {
      adapterRef.current.setPlaybackRate(props.playbackRate);
    }
  }, [props.playbackRate]);

  return (
    <div
      ref={containerRef}
      className={`xgplayer-container ${props.className || ''}`}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor: '#000',
        ...props.style,
      }}
    />
  );
});
