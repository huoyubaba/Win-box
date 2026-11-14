import { useEffect, useMemo, useState } from 'react';
import { useLivePlayback } from './useLivePlayback';
import { livePlaybackDependencies } from './adapters/livePlaybackAdapters';
import { liveExportAdapter } from './adapters/liveExportAdapter';
import { useLiveExportPresenter } from './useLiveExportPresenter';
import { standalonePlayerHandoffAdapter } from '../playback/adapters/standalonePlayerHandoffAdapter';
import { canSelectLowLatencyMode, effectiveLiveLatencyMode, type LiveLatencyMode } from '../playback/application/livePlaybackPolicy';
import type { LiveBean, LiveChannel, LiveGroup, LiveLine, LiveEpgEntry, EpgProgram } from '../../../shared/types';

export interface LivePageViewModel {
  profileId: string;
  lives: LiveBean[];
  liveIdx: number;
  loading: boolean;
  err: string;
  liveName: string;
  totalChannels: number;
  groups: LiveGroup[];
  groupName: string;
  curGroup?: LiveGroup;
  channelName: string;
  curChannel?: LiveChannel;
  filteredChannels: LiveChannel[];
  channelSearch: string;
  lines: LiveLine[];
  lineIdx: number;
  playUrl: string;
  liveToast: string;
  isCatchupActive: boolean;
  catchupTitle: string;
  effectiveLatencyMode?: 'stable' | 'low-latency';
  lowLatencyAvailable: boolean;
  liveLatencyMode: LiveLatencyMode;
  liveTelemetry: {
    url: string;
    isLive: boolean | null;
    latencySeconds: number | null;
    lowLatencySupported: boolean | null;
  } | null;
  handoffMessage: string;
  showSchedule: boolean;
  curEpg?: LiveEpgEntry | null;
  currentProgProgress: number | null;
  now: number;
  liveExport: ReturnType<typeof useLiveExportPresenter>;

  // Actions
  onPickLive(index: number): void;
  onRefreshLive(): void;
  onSelectGroup(group: LiveGroup): void;
  onSearchChannel(query: string): void;
  onSelectChannel(channel: LiveChannel): void;
  onSelectLine(lineIndex: number): void;
  onSetLiveLatencyMode(mode: LiveLatencyMode): void;
  onLivePlaybackTelemetry(telemetry: {
    isLive: boolean | null;
    latencySeconds: number | null;
    lowLatencySupported: boolean | null;
  }): void;
  onPlaybackFailure(reason: string): void;
  onOpenStandalonePlayer(): Promise<void>;
  onToggleSchedule(): void;
  onPlayCatchup(prog: EpgProgram): void;
  onExitCatchup(): void;
}

export function useLivePagePresenter(): LivePageViewModel {
  const {
    profileId, lives, liveIdx, groups, groupName, channelName, lineIdx, playUrl,
    loading, err, liveName, curGroup, curChannel, curEpg, lines, liveToast,
    isCatchupActive, catchupTitle, playCatchup, exitCatchup, failoverToNextLine,
    pickLive, pickChannel,
  } = useLivePlayback(livePlaybackDependencies);

  const [showSchedule, setShowSchedule] = useState(false);
  const [handoffMessage, setHandoffMessage] = useState('');
  const [channelSearch, setChannelSearch] = useState('');

  const liveStreamKey = `${liveIdx}:${groupName}:${channelName}:${lineIdx}:${playUrl}`;

  // Derive latency state per-stream key to avoid cascading renders
  const [streamState, setStreamState] = useState<{
    key: string;
    mode: LiveLatencyMode;
    telemetry: {
      url: string;
      isLive: boolean | null;
      latencySeconds: number | null;
      lowLatencySupported: boolean | null;
    } | null;
  }>({
    key: liveStreamKey,
    mode: 'stable',
    telemetry: null,
  });

  const liveLatencyMode = streamState.key === liveStreamKey ? streamState.mode : 'stable';
  const liveTelemetry = streamState.key === liveStreamKey ? streamState.telemetry : null;

  const currentTelemetry = liveTelemetry?.url === playUrl ? liveTelemetry : null;
  const lowLatencyAvailable = currentTelemetry !== null && canSelectLowLatencyMode(currentTelemetry);
  const effectiveLatencyMode = effectiveLiveLatencyMode({
    requestedMode: liveLatencyMode,
    isCurrentStream: currentTelemetry !== null,
    isLive: currentTelemetry?.isLive ?? null,
    lowLatencySupported: currentTelemetry?.lowLatencySupported ?? null,
  });

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const currentProg = curEpg?.current;
  const currentProgProgress = currentProg && currentProg.endTime > currentProg.startTime
    ? Math.max(0, Math.min(100, Math.round(((now - currentProg.startTime) / (currentProg.endTime - currentProg.startTime)) * 100)))
    : null;

  const exportKey = JSON.stringify([profileId, liveIdx, liveName]);
  const liveExport = useLiveExportPresenter(exportKey, liveExportAdapter);

  const totalChannels = useMemo(() => groups.reduce((acc, g) => acc + g.channels.length, 0), [groups]);

  const filteredChannels = useMemo(() => {
    if (!curGroup) return [];
    const search = channelSearch.trim().toLowerCase();
    if (!search) return curGroup.channels;
    return curGroup.channels.filter(c => c.name.toLowerCase().includes(search));
  }, [curGroup, channelSearch]);

  const openInStandalonePlayer = async () => {
    setHandoffMessage('正在打开独立播放器…');
    try {
      await standalonePlayerHandoffAdapter.open({
        url: playUrl,
        title: isCatchupActive ? `${channelName} - ${catchupTitle}` : channelName,
        playbackKind: isCatchupActive ? 'live-catchup' : 'live',
        profileId,
        sourceName: liveName,
      });
      setHandoffMessage('已在独立播放器窗口打开');
    } catch (error) {
      setHandoffMessage(error instanceof Error ? `打开失败：${error.message}` : '打开独立播放器失败');
    }
  };

  return {
    profileId,
    lives,
    liveIdx,
    loading,
    err,
    liveName,
    totalChannels,
    groups,
    groupName,
    curGroup,
    channelName,
    curChannel,
    filteredChannels,
    channelSearch,
    lines,
    lineIdx,
    playUrl,
    liveToast,
    isCatchupActive,
    catchupTitle,
    effectiveLatencyMode,
    lowLatencyAvailable,
    liveLatencyMode,
    liveTelemetry,
    handoffMessage,
    showSchedule,
    curEpg,
    currentProgProgress,
    now,
    liveExport,

    onPickLive: (index: number) => pickLive(index),
    onRefreshLive: () => pickLive(liveIdx),
    onSelectGroup: (group: LiveGroup) => {
      setChannelSearch('');
      pickChannel(group, group.channels[0]?.name ?? '', 0);
    },
    onSearchChannel: (query: string) => setChannelSearch(query),
    onSelectChannel: (channel: LiveChannel) => {
      if (curGroup) {
        pickChannel(curGroup, channel.name, 0);
      }
    },
    onSelectLine: (index: number) => {
      if (curGroup) {
        pickChannel(curGroup, channelName, index);
      }
    },
    onSetLiveLatencyMode: (mode: LiveLatencyMode) => {
      setStreamState((prev) => ({
        key: liveStreamKey,
        mode,
        telemetry: prev.key === liveStreamKey ? prev.telemetry : null,
      }));
    },
    onLivePlaybackTelemetry: (telemetry) => {
      setStreamState((prev) => ({
        key: liveStreamKey,
        mode: prev.key === liveStreamKey ? prev.mode : 'stable',
        telemetry: { url: playUrl, ...telemetry },
      }));
    },
    onPlaybackFailure: (reason: string) => failoverToNextLine(reason),
    onOpenStandalonePlayer: openInStandalonePlayer,
    onToggleSchedule: () => setShowSchedule(!showSchedule),
    onPlayCatchup: (prog: EpgProgram) => playCatchup(prog),
    onExitCatchup: () => exitCatchup(),
  };
}
