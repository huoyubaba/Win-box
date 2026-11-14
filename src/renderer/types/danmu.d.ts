// Ambient declaration for danmu.js and xgplayer-hls.js

declare module 'danmu.js' {
  export interface DanmuJsComment {
    id?: string;
    text?: string;
    txt?: string;
    mode?: 'scroll' | 'top' | 'bottom';
    color?: string;
    start?: number;
    style?: Record<string, string | number>;
    [key: string]: unknown;
  }

  export interface DanmuJsOptions {
    container: HTMLElement;
    area?: {
      start?: number;
      end?: number;
      lines?: number;
    };
    channelSize?: number;
    defaultColor?: string;
    comments?: DanmuJsComment[];
    speed?: number;
    fontSize?: number;
    engine?: 'css3' | 'canvas';
    overlap?: boolean;
    direction?: string;
    [key: string]: unknown;
  }

  export default class DanmuJs {
    constructor(options: DanmuJsOptions);
    start(): void;
    pause(): void;
    stop(): void;
    destroy(): void;
    sendComment(comment: DanmuJsComment): void;
    setCommentDuration(type: string, duration: number): void;
    setArea(area: { start?: number; end?: number; lines?: number }): void;
    setFontSize(size: number, channelSize?: number): void;
    setAllDuration(type: string, duration: number): void;
    clear(type?: string): void;
    hide(type?: string): void;
    show(type?: string): void;
    resize(): void;
  }
}

declare module 'xgplayer-hls.js' {
  const HlsPlugin: unknown;
  export default HlsPlugin;
}
