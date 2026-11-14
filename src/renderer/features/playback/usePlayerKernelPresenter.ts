import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import type { KernelPref } from '../../lib/kernel';
import { usePlayerKernelSelection } from './usePlayerKernelSelection';
import { usePlayerKernelTransitions } from './usePlayerKernelTransitions';
import { usePlayerResolution } from './usePlayerResolution';
import { useSuperResolution } from './useSuperResolution';
import { useMpvTechnicalState } from './useMpvTechnicalState';
import { useHtmlMediaSource } from './useHtmlMediaSource';
import { createPlaybackHandoffPort } from './application/playbackHandoff';
import {
  HTML5_PLAYER_CAPABILITIES,
  XGPLAYER_PLAYER_CAPABILITIES,
  MPV_PLAYER_CAPABILITIES,
  resolveSuperResolutionState,
} from './application/playerCapabilitySummary';
import type { MpvStatusQueryPort } from './application/mpvPlaybackPorts';
import type { PluginPlaybackEnginesPort } from './application/pluginPlaybackEngines';
import type { PlayerKernelWindowPort } from './application/playerKernelTransitions';
import type { HtmlMediaSourcePort } from './application/htmlMediaSource';
import type { SuperResolutionPort } from './application/superResolutionPort';

export interface UsePlayerKernelPresenterOptions {
  url: string;
  progressKey: string;
  allowMpv: boolean;
  kernelPref: KernelPref;
  isImage: boolean;
  isAudio: boolean;
  _mediaKind?: string;
  videoRef: RefObject<HTMLVideoElement | null>;
  containerRef: RefObject<HTMLDivElement | null>;
  fullscreenRef: RefObject<boolean>;
  setFullscreen: (full: boolean) => void;
  getTime: () => number;
  isPaused: () => boolean;
  isManagedKernel: () => boolean;
  hasError: boolean;
  getLivePlaybackKind: () => any;
  releaseTemporaryRate: () => void;
  clearAutoNext: () => void;
  rememberKernelPreference: (pref: KernelPref) => void;
  applyPlaybackSettings: (settings: { volume?: number; rate?: number }) => void;
  updatePlaybackStatus: (status: any) => void;
  onResolutionChange?: (resolution: string) => void;
  nativeWindow: boolean;
  mpvStatusQuery: MpvStatusQueryPort;
  pluginPlaybackEngines: PluginPlaybackEnginesPort;
  playerKernelWindow: PlayerKernelWindowPort;
  htmlMediaSource: HtmlMediaSourcePort;
  superResolutionPort: SuperResolutionPort;
  kernelSelectorVisible: boolean;
  superResolutionVisible: boolean;
  superResolutionActive: boolean;
  openPanel: (panel: 'audio' | 'fit' | 'superResolution') => void;
  revealControls: () => void;
}

export function usePlayerKernelPresenter({
  url,
  progressKey,
  allowMpv,
  kernelPref,
  isImage,
  isAudio,
  _mediaKind,
  videoRef,
  containerRef,
  fullscreenRef,
  setFullscreen,
  getTime,
  isPaused,
  isManagedKernel,
  hasError,
  getLivePlaybackKind,
  releaseTemporaryRate,
  clearAutoNext,
  rememberKernelPreference,
  applyPlaybackSettings,
  updatePlaybackStatus,
  onResolutionChange,
  nativeWindow,
  mpvStatusQuery,
  pluginPlaybackEngines,
  playerKernelWindow,
  htmlMediaSource,
  superResolutionPort,
  kernelSelectorVisible,
  superResolutionVisible,
  superResolutionActive,
  openPanel,
  revealControls,
}: UsePlayerKernelPresenterOptions) {
  const kernelSelection = usePlayerKernelSelection(
    { allowMpv, preference: kernelPref, url, progressKey },
    mpvStatusQuery,
    pluginPlaybackEngines,
  );
  const { mpvInfo, kernel, setKernel, kernelRef, engines, htmlPlaybackReady: htmlKernelReady, resolvePreference, setCompatibilitySource } = kernelSelection;
  const technical = useMpvTechnicalState(url, kernel);

  const superResolution = useSuperResolution(allowMpv, `${url}\u0000${progressKey}`, superResolutionPort, kernel === 'mpv');
  const playbackHandoff = useMemo(() => createPlaybackHandoffPort(), []);
  const recoverHtmlPlaybackRef = useRef<() => boolean>(() => false);

  const htmlSource = useHtmlMediaSource({
    url,
    progressKey,
    enabled: kernel === 'html5' && htmlKernelReady && !isAudio && !isImage,
    port: htmlMediaSource,
    nativePlayback: { allowed: allowMpv, available: !!mpvInfo?.available, preference: kernelPref },
    onCompatibilityDetected: setCompatibilitySource,
    onNativeHandoff: playbackHandoff.stage,
    updatePlaybackStatus,
    recoverHtmlPlayback: () => recoverHtmlPlaybackRef.current(),
  });

  const htmlUrl = htmlSource?.source === url ? htmlSource.url : '';
  const { resolution: resText } = usePlayerResolution({
    url,
    progressKey,
    kernel,
    videoRef,
    htmlUrl,
    htmlEnabled: !isImage && !isAudio,
    sourceWidth: htmlSource?.width,
    sourceHeight: htmlSource?.height,
    onResolutionChange,
  });

  const { switchKernel, recoverWithKernel, recoverHtmlPlayback } = usePlayerKernelTransitions(url, progressKey, {
    window: playerKernelWindow,
    snapshot: () => ({
      url,
      progressKey,
      kernel: kernelRef.current,
      preference: kernelPref,
      allowMpv,
      mpvAvailable: !!mpvInfo?.available,
      live: getLivePlaybackKind(),
      nativeWindow,
      fullscreen: fullscreenRef.current,
      position: getTime(),
      paused: isPaused(),
      hasPlaybackError: hasError,
      htmlSettings: !isManagedKernel() && videoRef.current ? { volume: videoRef.current.volume, rate: videoRef.current.playbackRate } : null,
    }),
    releaseTemporaryRate,
    clearAutoNext,
    retryPluginEngine: engines.retry,
    stageHandoff: (handoff, settings) => {
      playbackHandoff.stage(handoff);
      if (settings) applyPlaybackSettings(settings);
    },
    activateKernel: (target) => {
      setFullscreen(false);
      setKernel(target);
    },
    rememberPreference: rememberKernelPreference,
  });

  useLayoutEffect(() => {
    recoverHtmlPlaybackRef.current = recoverHtmlPlayback;
  }, [recoverHtmlPlayback]);

  const activeEngineChoice = engines.choices.find((choice) => choice.id === kernel);
  const declaredCapabilities = kernel === 'html5'
    ? HTML5_PLAYER_CAPABILITIES
    : kernel === 'xgplayer'
      ? XGPLAYER_PLAYER_CAPABILITIES
      : kernel === 'mpv' ? MPV_PLAYER_CAPABILITIES : activeEngineChoice?.capabilities;

  const superResolutionState = resolveSuperResolutionState({
    kernel,
    pluginAvailable: kernel === 'mpv' ? superResolution.info?.available : false,
    renderState: superResolution.renderStatus?.state,
  });

  const superResolutionDetail = kernel !== 'mpv'
    ? '当前播放内核不是 MPV；已集成的超分着色器只作用于 MPV 渲染管线'
    : superResolution.renderStatus?.state === 'observed'
      ? `已在 MPV 渲染 pass 中观察到：${(superResolution.renderStatus.matchingPasses ?? []).slice(0, 2).join('、')}`
      : superResolution.renderStatus?.state === 'not-observed'
        ? 'MPV 当前渲染 pass 未发现所选超分着色器'
        : superResolution.info?.available === false
          ? '未检测到可用的超分插件或渲染后端'
          : superResolution.mode === 'off'
            ? '超分插件可用，但当前档位为关闭'
            : '尚未取得当前渲染 pass 回执，无法确认超分是否生效';

  const kernelViewModel = useMemo(() => {
    if (!kernelSelectorVisible) return null;
    return {
      kernel,
      preference: kernelPref,
      choices: engines.choices,
      containerRef,
      onSelect: (preference: KernelPref) => switchKernel(resolvePreference(preference), true, preference),
      onOpen: revealControls,
    };
  }, [kernelSelectorVisible, kernel, kernelPref, engines.choices, containerRef, switchKernel, resolvePreference, revealControls]);

  const superResolutionViewModel = useMemo(() => ({
    visible: superResolutionVisible,
    active: superResolutionActive,
    mpvStatusResolved: mpvInfo !== null,
    mpvAvailable: !!mpvInfo?.available,
    capabilityLoading: superResolution.loading,
    capabilityError: superResolution.error,
    info: superResolution.info,
    mode: superResolution.mode,
    feedback: superResolution.feedback,
    renderStatus: superResolution.renderStatus,
    renderStatusLoading: superResolution.renderStatusLoading,
    renderStatusError: superResolution.renderStatusError,
    open: superResolution.open,
    containerRef,
    onOpen: () => openPanel('superResolution'),
    onClose: () => superResolution.setOpen(false),
    onSwitchToMpv: () => {
      switchKernel('mpv', true, 'mpv');
      revealControls();
    },
    onSelect: (value: any) => {
      void superResolution.apply(value);
      revealControls();
    },
  }), [
    superResolutionVisible,
    superResolutionActive,
    mpvInfo,
    superResolution,
    containerRef,
    openPanel,
    switchKernel,
    revealControls,
  ]);

  return {
    kernel,
    setKernel,
    kernelRef,
    mpvInfo,
    engines,
    activeEngineChoice,
    declaredCapabilities,
    technical,
    htmlSource,
    resText,
    switchKernel,
    recoverWithKernel,
    recoverHtmlPlayback,
    superResolution,
    superResolutionState,
    superResolutionDetail,
    kernelViewModel,
    superResolutionViewModel,
  };
}
