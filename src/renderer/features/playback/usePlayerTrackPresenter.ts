import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Kernel } from '../../lib/kernel';
import { normalizeSpdif, type MpvCommand } from '../../../shared/player';
import { usePlayerAudioTracks } from './usePlayerAudioTracks';
import type { PlayerAudioTracksPort } from './application/playerAudioTracks';
import type { PlayerPreferencesPort } from './application/playerPreferences';
import type { SessionAudioPreferencePort } from './application/sessionAudioPreference';
import { subtitlePreferenceKey } from './application/playerWorkPreferences';

export interface UsePlayerTrackPresenterOptions {
  url: string;
  kernel: Kernel;
  workPreferenceKey: string;
  audioPort: PlayerAudioTracksPort;
  scopedAudioPreference: SessionAudioPreferencePort;
  playerPreferences: PlayerPreferencesPort;
  technicalSubtitles: readonly { id: number; title?: string; lang?: string; external?: boolean; selected?: boolean }[];
  technicalSid?: number;
  effectiveSpdif?: string;
  initialSpdif: string;
  sendKernelCommandWithFeedback: (command: MpvCommand) => void;
  openPanel: (panel: 'audio' | 'fit' | 'superResolution') => void;
  containerRef: RefObject<HTMLDivElement | null>;
}

export function usePlayerTrackPresenter({
  url,
  kernel,
  workPreferenceKey,
  audioPort,
  scopedAudioPreference,
  playerPreferences,
  technicalSubtitles,
  technicalSid,
  effectiveSpdif,
  initialSpdif,
  sendKernelCommandWithFeedback,
  openPanel,
  containerRef,
}: UsePlayerTrackPresenterOptions) {
  const [spdif, setSpdif] = useState<string>(initialSpdif);

  const audio = usePlayerAudioTracks(url, kernel, audioPort, scopedAudioPreference);

  const subtitleTrackPreferenceRef = useRef({
    workKey: workPreferenceKey,
    trackKey: workPreferenceKey ? playerPreferences.loadForWork?.(workPreferenceKey)?.subtitleTrackKey || '' : '',
  });

  useLayoutEffect(() => {
    subtitleTrackPreferenceRef.current = {
      workKey: workPreferenceKey,
      trackKey: workPreferenceKey ? playerPreferences.loadForWork?.(workPreferenceKey)?.subtitleTrackKey || '' : '',
    };
  }, [playerPreferences, workPreferenceKey]);

  const subtitlePreferenceAppliedRef = useRef('');

  const selectPreferredSubtitleTrack = useCallback((id: number) => {
    const track = technicalSubtitles.find((candidate) => candidate.id === id);
    const trackKey = track ? subtitlePreferenceKey(track) : '';
    if (workPreferenceKey && trackKey) {
      subtitleTrackPreferenceRef.current = { workKey: workPreferenceKey, trackKey };
      playerPreferences.saveForWork?.(workPreferenceKey, { subtitleTrackKey: trackKey });
      subtitlePreferenceAppliedRef.current = `${workPreferenceKey}\u0000${url}`;
    }
    sendKernelCommandWithFeedback({ type: 'sid', value: id });
  }, [technicalSubtitles, workPreferenceKey, playerPreferences, url, sendKernelCommandWithFeedback]);

  useEffect(() => {
    if (!workPreferenceKey || kernel !== 'mpv' || !technicalSubtitles.length) return;
    const attemptKey = `${workPreferenceKey}\u0000${url}`;
    if (subtitlePreferenceAppliedRef.current === attemptKey) return;
    const preferredKey = subtitleTrackPreferenceRef.current.workKey === workPreferenceKey
      ? subtitleTrackPreferenceRef.current.trackKey
      : '';
    if (!preferredKey) return;
    const match = technicalSubtitles.find((track) => subtitlePreferenceKey(track) === preferredKey);
    if (!match) return; // Track list may arrive later; retry when the engine publishes it.
    subtitlePreferenceAppliedRef.current = attemptKey;
    if (technicalSid !== match.id) sendKernelCommandWithFeedback({ type: 'sid', value: match.id });
  }, [workPreferenceKey, kernel, technicalSubtitles, technicalSid, url, sendKernelCommandWithFeedback]);

  const onSpdifChange = useCallback((value: string) => {
    const next = normalizeSpdif(value);
    setSpdif(next);
    if (kernel === 'mpv') sendKernelCommandWithFeedback({ type: 'audio-spdif', value: next });
  }, [kernel, sendKernelCommandWithFeedback]);

  const audioViewModel = useMemo(() => ({
    spdif,
    effectiveSpdif,
    onSpdifChange,
    open: audio.open,
    tracks: audio.tracks,
    aid: audio.aid,
    isMpv: kernel === 'mpv',
    containerRef,
    onOpen: () => openPanel('audio'),
    onClose: () => audio.setOpen(false),
    onSelect: audio.apply,
  }), [spdif, effectiveSpdif, onSpdifChange, audio, kernel, containerRef, openPanel]);

  return {
    audioViewModel,
    audioTracks: audio.tracks,
    selectPreferredSubtitleTrack,
    spdif,
    setSpdif,
  };
}
