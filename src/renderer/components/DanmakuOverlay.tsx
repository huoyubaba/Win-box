import { memo } from 'react';
import { useDanmakuCanvasRenderer, type DanmakuOverlayProps } from './useDanmakuCanvasRenderer';
import { useDanmuJsRenderer } from './useDanmuJsRenderer';

export type { DanmakuOverlayProps } from './useDanmakuCanvasRenderer';

export interface DanmakuComponentProps extends DanmakuOverlayProps {
  engine?: 'danmujs' | 'canvas';
}

function DanmuJsSurface(props: DanmakuOverlayProps) {
  const containerRef = useDanmuJsRenderer(props);
  return (
    <div
      ref={containerRef}
      className="vp-danmaku vp-danmaku-danmujs"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 1,
        overflow: 'hidden',
      }}
    />
  );
}

function CanvasSurface(props: DanmakuOverlayProps) {
  const canvasRef = useDanmakuCanvasRenderer(props);
  return (
    <canvas
      ref={canvasRef}
      className="vp-danmaku"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 1 }}
    />
  );
}

/** Thin React surface; the canvas/danmujs renderer adapter owns DOM and animation lifecycles. */
export default memo(function DanmakuOverlay(props: DanmakuComponentProps) {
  if (props.engine === 'danmujs') {
    return <DanmuJsSurface {...props} />;
  }
  return <CanvasSurface {...props} />;
});
