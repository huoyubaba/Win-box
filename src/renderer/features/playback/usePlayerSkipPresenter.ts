import { useCallback, useMemo } from 'react';
import { formatPlaybackTime } from './formatting';
import { useSkipSegmentsController } from './useSkipSegmentsController';
import type { SkipSegmentsControllerPorts } from './application/skipSegmentsControllerPorts';
import { usePlayerSegmentLoop } from './usePlayerSegmentLoop';
import { resolveProgressMenuPosition, type PlayerViewport } from './application/playerWindow';
import type { Kernel } from '../../lib/kernel';

export interface UsePlayerSkipPresenterOptions {
  resourceKey?: string;
  episodeKey?: string;
  episodeLabel?: string;
  resourceName?: string;
  isLive: boolean;
  isAudio: boolean;
  isImage: boolean;
  progressKey: string;
  currentTime: number;
  duration: number;
  kernel: Kernel;
  choices: readonly { id: string; capabilities?: readonly string[] }[];
  seekTo: (time: number) => void;
  canNext: boolean;
  onNext?: () => void;
  viewport(): PlayerViewport;
  dependencies: SkipSegmentsControllerPorts;
  skipPromptVisible: boolean;
  skipSegmentsVisible: boolean;
}

export function usePlayerSkipPresenter({
  resourceKey,
  episodeKey,
  episodeLabel,
  resourceName,
  isLive,
  isAudio,
  isImage,
  progressKey,
  currentTime,
  duration,
  kernel,
  choices,
  seekTo,
  canNext,
  onNext,
  viewport,
  dependencies,
  skipPromptVisible,
  skipSegmentsVisible,
}: UsePlayerSkipPresenterOptions) {
  const {
    segments: skipSeg,
    inheritedFrom: skipInheritFrom,
    panelOpen: skipPanel,
    setPanelOpen: setSkipPanel,
    menu: skipMenu,
    setMenu: setSkipMenu,
    toast: skipToast,
    draft: skipDraft,
    dispatchDraftCommand: dispatchSkipDraftCommand,
    playbackMarkers: skipPlaybackMarkers,
    menuElementRef: skipMenuRef,
    showToast: showSkipToast,
    saveDraft: saveSkipDraft,
    captureIntroFromMenu,
    captureOutroFromMenu,
    clearSegments: clearSkipSegments,
    clearFromMenu: clearSkipFromMenu,
    dismissMenu: dismissSkipMenu,
  } = useSkipSegmentsController({
    resourceKey,
    episodeKey,
    episodeLabel,
    resourceName,
    isLive,
  }, dependencies);

  const toggleSkipPanel = useCallback(() => setSkipPanel((open) => !open), [setSkipPanel]);

  const segmentLoop = usePlayerSegmentLoop({
    identity: progressKey,
    currentTime,
    duration,
    available: !isLive && duration > 0 && !isAudio && !isImage
      && (kernel === 'html5' || kernel === 'mpv' || choices.find((c) => c.id === kernel)?.capabilities?.includes('seek') === true),
    seekTo,
    formatTime: formatPlaybackTime,
  });

  const skipPrompt = useMemo(() => {
    if (!skipPromptVisible) return null;
    return {
      text: skipToast,
      onSkip: () => {
        if (currentTime < skipSeg.intro) seekTo(skipSeg.intro);
        else if (duration > 0 && currentTime >= duration - skipSeg.outro) {
          if (canNext && onNext) onNext();
          else seekTo(duration);
        }
      },
      onCancel: () => showSkipToast(''),
      onOpenMenu: (position: { clientX: number; clientY: number }, time: number) => {
        const point = resolveProgressMenuPosition(position, viewport(), { width: 248, height: 196 });
        setSkipMenu({ x: point.clientX, y: point.clientY, t: time });
        return true;
      },
    };
  }, [skipPromptVisible, skipToast, currentTime, skipSeg.intro, skipSeg.outro, duration, canNext, onNext, seekTo, showSkipToast, viewport, setSkipMenu]);

  const skipMenuActions = useMemo(() => ({
    setIntro: () => {
      const intro = captureIntroFromMenu();
      if (intro !== undefined) showSkipToast('片头结束点设为 ' + formatPlaybackTime(intro));
    },
    setOutro: () => {
      const outro = captureOutroFromMenu(duration);
      if (outro !== undefined) showSkipToast('片尾起点设为剩 ' + formatPlaybackTime(outro));
    },
    clear: () => {
      clearSkipFromMenu();
      showSkipToast('已清除本集跳过点');
    },
    cancel: dismissSkipMenu,
  }), [captureIntroFromMenu, captureOutroFromMenu, duration, clearSkipFromMenu, dismissSkipMenu, showSkipToast]);

  const skipSegments = useMemo(() => {
    if (!skipSegmentsVisible) return null;
    return {
      segments: skipSeg,
      hasSegments: skipSeg.intro > 0 || skipSeg.outro > 0,
      inheritedFrom: skipInheritFrom,
      draft: skipDraft,
      open: skipPanel,
      onDraftCommand: dispatchSkipDraftCommand,
      onToggle: toggleSkipPanel,
      onSave: saveSkipDraft,
      onClear: () => {
        clearSkipSegments();
        showSkipToast('已清除本集跳过点');
      },
    };
  }, [skipSegmentsVisible, skipSeg, skipInheritFrom, skipDraft, skipPanel, dispatchSkipDraftCommand, toggleSkipPanel, saveSkipDraft, clearSkipSegments, showSkipToast]);

  return {
    skipSeg,
    skipPanel,
    setSkipPanel,
    skipToast,
    showSkipToast,
    skipPlaybackMarkers,
    skipPrompt,
    skipMenu,
    skipMenuRef,
    hasSkipSegments: skipSeg.intro > 0 || skipSeg.outro > 0,
    skipMenuActions,
    skipSegments,
    segmentLoopModel: segmentLoop.model.available ? segmentLoop.model : null,
  };
}
