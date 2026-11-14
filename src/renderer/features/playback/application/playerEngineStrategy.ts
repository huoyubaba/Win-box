import type { PlayerEngineCapability } from '../../../../shared/plugin/playerEngine';
import type { Kernel } from '../../../lib/kernel';

export const HTML5_PLAYER_CAPABILITIES: readonly PlayerEngineCapability[] = ['seek', 'rate', 'subtitle', 'fit'];
export const XGPLAYER_PLAYER_CAPABILITIES: readonly PlayerEngineCapability[] = ['seek', 'rate', 'subtitle', 'fit'];
export const MPV_PLAYER_CAPABILITIES: readonly PlayerEngineCapability[] = ['seek', 'rate', 'tracks', 'subtitle', 'fit'];

export interface PlayerEngineStrategy {
  readonly id: Kernel;
  readonly label: string;
  readonly capabilities: readonly PlayerEngineCapability[];
  readonly isMpvNative: boolean;
  readonly usesHtmlMediaElement: boolean;
  observeReadiness(input: { htmlReadyState?: number | null; mpvLoaded?: boolean | null }): boolean | undefined;
  supportsSuperResolution(): boolean;
}

export const html5EngineStrategy: PlayerEngineStrategy = {
  id: 'html5',
  label: '标准播放 (HTML5)',
  capabilities: HTML5_PLAYER_CAPABILITIES,
  isMpvNative: false,
  usesHtmlMediaElement: true,
  observeReadiness({ htmlReadyState }) {
    return Number.isFinite(htmlReadyState) ? Number(htmlReadyState) >= 2 : undefined;
  },
  supportsSuperResolution() {
    return false;
  },
};

export const xgplayerEngineStrategy: PlayerEngineStrategy = {
  id: 'xgplayer',
  label: '西瓜播放 (XgPlayer)',
  capabilities: XGPLAYER_PLAYER_CAPABILITIES,
  isMpvNative: false,
  usesHtmlMediaElement: true,
  observeReadiness({ htmlReadyState }) {
    return Number.isFinite(htmlReadyState) ? Number(htmlReadyState) >= 2 : undefined;
  },
  supportsSuperResolution() {
    return false;
  },
};

export const mpvEngineStrategy: PlayerEngineStrategy = {
  id: 'mpv',
  label: '兼容播放 (MPV)',
  capabilities: MPV_PLAYER_CAPABILITIES,
  isMpvNative: true,
  usesHtmlMediaElement: false,
  observeReadiness({ mpvLoaded }) {
    return typeof mpvLoaded === 'boolean' ? mpvLoaded : undefined;
  },
  supportsSuperResolution() {
    return true;
  },
};

export class PlayerEngineRegistry {
  private strategies = new Map<Kernel, PlayerEngineStrategy>();

  constructor() {
    this.register(html5EngineStrategy);
    this.register(xgplayerEngineStrategy);
    this.register(mpvEngineStrategy);
  }

  register(strategy: PlayerEngineStrategy): void {
    this.strategies.set(strategy.id, strategy);
  }

  get(id: Kernel): PlayerEngineStrategy | undefined {
    return this.strategies.get(id);
  }

  getOrFallback(id: Kernel): PlayerEngineStrategy {
    return this.strategies.get(id) || html5EngineStrategy;
  }

  list(): readonly PlayerEngineStrategy[] {
    return [...this.strategies.values()];
  }
}

export const playerEngineRegistry = new PlayerEngineRegistry();
