import { useMemo, type RefObject } from 'react';
import { formatPlaybackTime } from './formatting';
import { formatDanmakuCandidateLabel } from './presentation/formatDanmakuCandidateLabel';
import { useDanmakuController } from './useDanmakuController';
import type { DanmakuControllerPorts } from './application/danmakuControllerPorts';
import type { DanmakuItem } from '../../../shared/danmaku';

export interface UsePlayerDanmakuPresenterOptions {
  url: string;
  resourceName?: string;
  danmakuTitle?: string;
  ports: DanmakuControllerPorts;
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  hover: {
    enter: (isPanel?: boolean) => void;
    leave: () => void;
    cancel: () => void;
  };
  panelRef: RefObject<HTMLDivElement | null>;
}

export function usePlayerDanmakuPresenter({
  url,
  resourceName,
  danmakuTitle,
  ports,
  panelOpen,
  setPanelOpen,
  hover,
  panelRef,
}: UsePlayerDanmakuPresenterOptions) {
  const {
    enabled: dmEnabled,
    settings: dmCfg,
    onSettingsCommand: dispatchDanmakuSettings,
    items: dmItems,
    candidates: dmCands,
    searching: dmSearching,
    message: dmMsg,
    activeEpisodeId: dmActiveEp,
    sourcesOpen: dmSrcPanel,
    onToggleSources: toggleDanmakuSources,
    customText: dmCustomText,
    setCustomText: setDmCustomText,
    query: dmQuery,
    updateQuery: setDmQuery,
    episode: dmEp,
    setEpisode: setDmEp,
    matchDanmaku,
    applyCandidate: applyDanmaku,
    toggle: toggleDanmaku,
  } = useDanmakuController({
    url,
    resourceName,
    danmakuTitle,
    autoMatch: true,
    formatTime: formatPlaybackTime,
    formatCandidateLabel: formatDanmakuCandidateLabel,
    ports,
  });

  const danmakuViewModel = useMemo(() => ({
    enabled: dmEnabled,
    enabledSourceCount: dmCfg.endpoints.filter((endpoint) => endpoint.enabled !== false).length,
    open: panelOpen,
    activeEpisodeId: dmActiveEp,
    message: dmMsg,
    settings: dmCfg,
    candidates: dmCands,
    searching: dmSearching,
    query: dmQuery,
    episode: dmEp,
    sourcesOpen: dmSrcPanel,
    customText: dmCustomText,
    panelRef,
    onAnchorPointerEnter: () => hover.enter(),
    onAnchorPointerLeave: () => hover.leave(),
    onClose: () => {
      hover.cancel();
      setPanelOpen(false);
    },
    onPanelPointerEnter: () => hover.enter(true),
    onPanelPointerLeave: () => hover.leave(),
    onToggle: toggleDanmaku,
    onSettingsCommand: dispatchDanmakuSettings,
    onQueryChange: setDmQuery,
    onEpisodeChange: setDmEp,
    onToggleSources: toggleDanmakuSources,
    onCustomEndpointsTextChange: setDmCustomText,
    onSearch: () => {
      void matchDanmaku(dmQuery, dmEp, { fresh: true });
    },
    onCandidateSelect: applyDanmaku,
  }), [
    dmEnabled,
    dmCfg,
    panelOpen,
    dmActiveEp,
    dmMsg,
    dmCands,
    dmSearching,
    dmQuery,
    dmEp,
    dmSrcPanel,
    dmCustomText,
    panelRef,
    hover,
    setPanelOpen,
    toggleDanmaku,
    dispatchDanmakuSettings,
    setDmQuery,
    setDmEp,
    toggleDanmakuSources,
    setDmCustomText,
    matchDanmaku,
    applyDanmaku,
  ]);

  return {
    dmEnabled,
    dmCfg,
    dmItems: dmItems as DanmakuItem[],
    danmakuViewModel,
  };
}
