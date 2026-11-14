// src/shared/types/live.ts
// 直播与 EPG 节目单类型定义

export interface LiveGroup {
  group: string;
  channels: LiveChannel[];
}

export interface LiveChannel {
  name: string;
  urls: string[];
  logo: string;
  epg: string;
  ua: string;
  click: string;
  format: string;
  origin: string;
  referer: string;
  'tvg-id': string;
  'tvg-name': string;
  'tvg-chno': string;
  parse?: number;
  header?: Record<string, string>;
  catchup?: { type: string; source: string; replace: string };
}

export interface LiveLine {
  index: number;
  name: string;
  url: string;
}

export interface EpgProgram {
  title: string;
  start: string;
  end: string;
  startTime: number;
  endTime: number;
}

export interface EpgChannelRef {
  tvgId: string;
  tvgName: string;
  name: string;
  epg?: string;
}

export interface LiveEpgEntry {
  current?: EpgProgram;
  next?: EpgProgram;
  programs?: EpgProgram[];
}

export interface LiveEpgResult {
  byKey: Record<string, LiveEpgEntry>;
}
