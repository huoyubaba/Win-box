// src/shared/types/vod.ts
// 点播与聚合搜索类型定义

export interface FilterOption {
  tab: string;
  n: string;
  v: string;
}

export interface FilterGroup {
  key: string;
  name: string;
  value: FilterOption[];
}

export interface SourceRef {
  profileId: string;
  key: string;
}

export interface VodItem {
  id: string;
  name: string;
  pic: string;
  remarks: string;
  year: string;
  area: string;
  type: string;
  sourceKey: string;
  sourceRef?: SourceRef;
  tag?: string;
}

export interface Episode {
  name: string;
  url: string;
}

export interface VodDetail {
  id: string;
  name: string;
  pic: string;
  type: string;
  year: string;
  area: string;
  director: string;
  actor: string;
  des: string;
  remarks: string;
  flags: string[];
  episodes: Record<string, Episode[]>;
  sourceRef?: SourceRef;
}

export interface PlayResult {
  parse: number;
  url: string;
  playUrl: string;
  flag: string;
  header?: Record<string, string>;
  message?: string;
  parseName?: string;
  jx?: number | string;
  needDriveCookieBind?: string;
  externalLink?: string;
}

export interface AggVodItem extends VodItem {
  sourceName?: string;
  sourceProfileName?: string;
  sameFromOtherSources?: number;
}

export interface SearchPerSource {
  profileId?: string;
  profileName?: string;
  profileOrder?: number;
  sourceOrder?: number;
  key: string;
  name: string;
  status: 'ok' | 'empty' | 'error';
  count?: number;
  error?: string;
  ms?: number;
}

export interface AuditItem {
  key: string;
  name: string;
  type: number;
  kind: 'cms-xml' | 'cms-json' | 'js' | 'jar' | 'py' | 'unsupported' | 'unknown';
  items: number;
  classes: number;
  homeFallback?: boolean;
  extEmpty: boolean;
  error?: string;
  ms: number;
  health: 'ok-content' | 'ok-classes' | 'needs-ext' | 'empty' | 'error';
  usable: boolean;
  needsExt: boolean;
  advice: string;
}

export interface SearchAllReport {
  items: AggVodItem[];
  perSource: SearchPerSource[];
  hitSources: number;
  failedSources: number;
  totalRaw: number;
  cachedAt?: number;
  pendingSources?: number;
}

export interface SearchAllProgressEvent {
  wd: string;
  profileId?: string;
  profileName?: string;
  profileOrder?: number;
  sourceOrder?: number;
  source?: {
    profileId?: string;
    profileName?: string;
    key: string;
    name: string;
    status: 'ok' | 'empty' | 'error';
    items?: VodItem[];
    error?: string;
    ms?: number;
  };
  done: number;
  total: number;
  pending?: number;
}

export interface VodClass {
  type_id: string;
  type_name: string;
}

export interface VodListResult {
  page: number;
  pagecount: number;
  limit: number;
  total: number;
  list: VodItem[];
  class?: VodClass[];
  filters?: Record<string, FilterGroup[]>;
}
