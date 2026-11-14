// src/shared/types/config.ts
// 站源配置与订阅管理类型定义

export interface SiteConfig {
  sites: SourceBean[];
  parses: ParseBean[];
  lives: LiveBean[];
  flags: string[];
  spider: string;
  jarCache: string;
  danmaku: string;
  wallpaper: string;
  hosts: Record<string, string>;
  rules: RuleItem[];
  doh: string[];
  ads: string[];
  proxy: ProxyRule[];
  urls?: MultiConfigEntry[];
}

export interface MultiConfigEntry {
  name: string;
  url: string;
}

export interface SourceBean {
  key: string;
  runtimeScope?: string;
  name: string;
  type: number;
  api: string;
  searchable: number;
  quickSearch: number;
  changeable: number;
  filterable: number;
  playUrl: string;
  ext: string;
  jar: string;
  playerType: number;
  categories: string[] | null;
  timeout: number;
  click: string;
  style: string;
  homePage?: string;
}

export interface ParseBean {
  name: string;
  url: string;
  ext: string;
  type: number;
}

export interface LiveBean {
  name: string;
  api: string;
  type: string;
  url: string;
  jar: string;
  ext: string;
  epg: string;
  playerType: string;
  timeout: number;
  timeZone?: string;
  header?: Record<string, string>;
  ua?: string;
}

export interface RuleScriptItem {
  name: string;
  hosts: string[];
  regex: string[];
  script: string[];
}

export interface RuleItem {
  host?: string;
  rule?: string[];
  filter?: string[];
  hosts?: string[];
  regex?: string[];
  script?: string[];
  name?: string;
}

export interface ProxyRule {
  name?: string;
  type?: number;
  host?: string;
  server?: string;
  hosts?: string[];
  regex?: string[];
  [k: string]: unknown;
}

export type SourceMoveDirection = 'up' | 'down' | 'top' | 'bottom';

export type MutableSourceField =
  | 'name'
  | 'ext'
  | 'jar'
  | 'playUrl'
  | 'searchable'
  | 'quickSearch'
  | 'filterable'
  | 'changeable'
  | 'timeout'
  | 'categories'
  | 'style'
  | 'click';

export type SourceUpdatePatch = Partial<Pick<SourceBean, MutableSourceField>>;

export interface SourceDebugReport {
  key: string;
  type: number;
  api: string;
  kind: 'cms-xml' | 'cms-json' | 'js' | 'jar' | 'py' | 'unsupported' | 'unknown';
  ext: { present: boolean; jsonOk: boolean; preview: string };
  jarUrl: string;
  probe?: {
    url: string;
    status: number;
    bytes: number;
    contentType: string;
    preview: string;
    parsedOk: boolean;
    classes: number;
    items: number;
    error?: string;
  };
  run?: { ok: boolean; ms: number; classes: number; items: number; head: string; error?: string };
  verdict: string;
}

export type SiteStatus = 'OK' | 'SKIP' | 'DEGRADE';
export type SiteReason =
  | 'MISSING_KEY'
  | 'MISSING_TYPE'
  | 'MISSING_API'
  | 'UNKNOWN_TYPE'
  | 'UNSUPPORTED_JAR'
  | 'UNSUPPORTED_PY'
  | 'UNSUPPORTED_BYTECODE'
  | 'UNSUPPORTED_PUSH';

export interface SiteReportItem {
  index: number;
  key: string;
  name: string;
  type: number;
  api: string;
  status: SiteStatus;
  reason?: SiteReason;
  message: string;
}

export interface ImportReport {
  total: number;
  ok: number;
  skipped: number;
  degraded: number;
  items: SiteReportItem[];
}

export interface ConfigImportResult {
  config: SiteConfig;
  report: ImportReport;
  urls?: MultiConfigEntry[];
  warnings: string[];
}

export interface UserGlobalConfig {
  spider: string;
  flags: string[];
}

export interface UserUiState {
  activeSourceKey: string;
  activeLiveIndex: number;
}

export interface UserProfile {
  id: string;
  name: string;
  apiUrl: string;
  json: string;
  sourceCount: number;
  importedAt: string;
  upstreamJson?: string;
  pendingUpstreamJson?: string;
  sourceOverridesJson?: string;
  groupId?: string;
  memberId?: string;
}

export type SubscriptionMemberStatus = 'ready' | 'failed' | 'pending' | 'pending-removal' | 'needs-review';

export interface SubscriptionSourceRefreshDiff {
  addedKeys: string[];
  removedKeys: string[];
  changed: Array<{ key: string; fields: string[] }>;
}

export interface SubscriptionGroupMember {
  id: string;
  profileId?: string;
  name: string;
  url: string;
  line?: number;
  status: SubscriptionMemberStatus;
  error?: string;
  lastAttemptAt?: string;
  lastSuccessAt?: string;
  refreshDiff?: SubscriptionSourceRefreshDiff;
}

export type SubscriptionRefreshResolution = 'keep-current' | 'use-upstream';

export interface SubscriptionGroup {
  id: string;
  name: string;
  url: string;
  members: SubscriptionGroupMember[];
  status: 'complete' | 'partial' | 'failed';
  createdAt: string;
  updatedAt: string;
  lastRefreshAt?: string;
}

export type SubscriptionImportJobState = 'resolving' | 'running' | 'completed' | 'partial' | 'failed' | 'cancelled' | 'interrupted';

export interface SubscriptionImportProgressEvent {
  jobId: string;
  revision: number;
  url: string;
  name: string;
  state: SubscriptionImportJobState;
  total: number;
  completed: number;
  succeeded: number;
  failed: number;
  pending: number;
  currentName?: string;
  message?: string;
  updatedAt: string;
}

export interface UserConfig {
  version: number;
  apiUrl: string;
  global: UserGlobalConfig;
  sources: SourceBean[];
  lives: LiveBean[];
  parses: ParseBean[];
  ui: UserUiState;
  profiles: UserProfile[];
  activeProfileId: string;
  subscriptionGroups: SubscriptionGroup[];
  deletedSourceKeys: string[];
  deletedSourceKeysByProfile?: Record<string, string[]>;
  globallyBlockedSourceKeys?: string[];
}

export type ConfigRuntimeSyncStatus =
  | { status: 'synchronized'; revision: number; pendingRevision: null }
  | { status: 'pending'; revision: number; pendingRevision: number }
  | { status: 'failed'; revision: number; pendingRevision: number; error: { name: string; message: string } };

export type ConfigRuntimeSyncRetryResult =
  | { status: 'synchronized'; revision: number }
  | { status: 'runtime-sync-failed'; revision: number; error: { name: string; message: string } }
  | { status: 'not-pending'; revision: number }
  | { status: 'not-configured'; revision: number };

export interface ProfileSitesView {
  activeId: string;
  profiles: Array<{
    id: string;
    name: string;
    sites: Array<{ key: string; name: string }>;
    restorable?: boolean;
    unavailableReason?: string;
  }>;
}
