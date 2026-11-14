import type {
  MediaEntry,
  MediaLibraryItem,
  MediaLibraryProviderKind,
  MediaLocation,
  MediaSource,
  MediaWork,
} from '../../../shared/mediaLibrary';
import { parseMediaFilename } from './MediaFilenameParser';

export interface MediaWorkOverrideRecord {
  /** 手动合并：源 workId 映射到的目标 workId */
  mergedInto?: Record<string, string>;
  /** 手动拆分：locationId 强制独立为一个新 workId */
  splitLocations?: Record<string, string>;
  /** 用户隐藏的 locationId 列表 */
  hiddenLocations?: string[];
  /** 用户确认过的低置信度匹配 workId */
  confirmedWorks?: string[];
}

export interface AggregationResult {
  works: MediaWork[];
  entries: MediaEntry[];
  locations: MediaLocation[];
}

function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[\s._\-[\]():,!'"]/g, '')
    .trim();
}

function calculateStringSimilarity(a: string, b: string): number {
  if (a === b) return 1.0;
  if (!a || !b) return 0;
  const longer = a.length > b.length ? a : b;
  const shorter = a.length > b.length ? b : a;
  if (longer.includes(shorter)) {
    return shorter.length / longer.length;
  }
  let common = 0;
  const setB = new Set(b);
  for (const ch of a) {
    if (setB.has(ch)) common++;
  }
  return (2.0 * common) / (a.length + b.length);
}

export class MediaWorkAggregator {
  constructor(private overrides: MediaWorkOverrideRecord = {}) {}

  setOverrides(overrides: MediaWorkOverrideRecord): void {
    this.overrides = overrides;
  }

  getOverrides(): MediaWorkOverrideRecord {
    return this.overrides;
  }

  aggregate(
    sources: readonly MediaSource[],
    itemsBySource: ReadonlyMap<string, readonly MediaLibraryItem[]>,
  ): AggregationResult {
    const sourceKindMap = new Map<string, MediaLibraryProviderKind>();
    const sourceOnlineMap = new Map<string, boolean>();

    for (const src of sources) {
      sourceKindMap.set(src.id, src.kind);
      sourceOnlineMap.set(src.id, src.state === 'connected' || src.state === 'scanning');
    }

    const worksMap = new Map<string, MediaWork>();
    const entriesMap = new Map<string, MediaEntry>();
    const locationsList: MediaLocation[] = [];

    // 辅助映射：可信外键 / 标题年份 -> workId
    const externalIdToWorkId = new Map<string, string>();
    const titleYearToWorkId = new Map<string, string>();

    let workCounter = 1;
    const generateWorkId = (prefix: string) => `work-${prefix}-${workCounter++}`;

    for (const [sourceId, items] of itemsBySource.entries()) {
      const sourceKind = sourceKindMap.get(sourceId) || 'local';
      const isOnline = sourceOnlineMap.get(sourceId) ?? false;

      for (const item of items) {
        const locationId = `loc-${item.ref.sourceId}-${item.ref.itemId}`;
        if (this.overrides.hiddenLocations?.includes(locationId)) {
          continue;
        }

        // 文件名或标题二次解析
        const parsed = parseMediaFilename(item.title);
        const resolvedTitle = item.title || parsed.cleanTitle;
        const normTitle = normalizeTitle(resolvedTitle);
        const year = item.year || parsed.year;
        const isEpisodeOrSpecial =
          item.kind === 'episode' ||
          item.kind === 'season' ||
          parsed.kind === 'episode' ||
          parsed.kind === 'special';
        const workKind: 'movie' | 'series' | 'other' = isEpisodeOrSpecial
          ? 'series'
          : item.kind === 'movie'
            ? 'movie'
            : 'other';

        // 查找或分配 workId
        let workId: string | undefined;

        // 1. 检查是否有手动拆分覆盖
        if (this.overrides.splitLocations?.[locationId]) {
          workId = this.overrides.splitLocations[locationId];
        }

        // 2. 检查可信外部 ID (tmdb, imdb, tvdb)
        if (!workId && item.externalIds) {
          for (const [provider, id] of Object.entries(item.externalIds)) {
            const extKey = `${provider}:${id}`;
            const existing = externalIdToWorkId.get(extKey);
            if (existing) {
              workId = existing;
              break;
            }
          }
        }

        // 3. 检查规范化标题 + 年份
        if (!workId && normTitle) {
          const titleYearKey = `${workKind}:${normTitle}:${year || 'unknown'}`;
          const existing = titleYearToWorkId.get(titleYearKey);
          if (existing) {
            workId = existing;
          }
        }

        // 4. 若未匹配，创建新 Work
        if (!workId) {
          workId = generateWorkId(workKind);
          if (normTitle) {
            titleYearToWorkId.set(`${workKind}:${normTitle}:${year || 'unknown'}`, workId);
          }
          if (item.externalIds) {
            for (const [provider, id] of Object.entries(item.externalIds)) {
              externalIdToWorkId.set(`${provider}:${id}`, workId);
            }
          }
        }

        // 检查手动合并映射
        if (this.overrides.mergedInto?.[workId]) {
          workId = this.overrides.mergedInto[workId];
        }

        // 注册或更新 Work
        let work = worksMap.get(workId);
        if (!work) {
          work = {
            id: workId,
            title: resolvedTitle,
            originalTitle: item.originalTitle,
            year,
            kind: workKind,
            externalIds: item.externalIds,
            overview: item.overview,
            poster: item.artwork?.imageKind === 'poster' ? locationId : undefined,
          };
          worksMap.set(workId, work);
        } else {
          // 合并补充外部 ID 与简介
          if (!work.year && year) work.year = year;
          if (!work.overview && item.overview) work.overview = item.overview;
          if (item.externalIds) {
            work.externalIds = { ...work.externalIds, ...item.externalIds };
          }
        }

        // 创建 Location
        const location: MediaLocation = {
          id: locationId,
          sourceId: item.ref.sourceId,
          sourceItemId: item.ref.itemId,
          sourceKind,
          path: item.ref.itemId,
          container: parsed.container,
          videoCodec: parsed.videoCodec,
          audioCodec: parsed.audioCodec,
          versionName: parsed.edition,
          online: isOnline,
          lastVerifiedAt: Date.now(),
        };
        locationsList.push(location);

        // 创建或归属到 Entry
        const season = item.seasonNumber ?? parsed.seasonNumber;
        const episode = item.episodeNumber ?? parsed.episodeNumber;

        let entryId: string;
        let entryKind: 'movie' | 'episode' | 'special' | 'clip';
        let entryTitle: string;

        if (parsed.isSpecial) {
          entryKind = 'special';
          entryId = `entry-${workId}-s0e${episode || 1}`;
          entryTitle = `特别篇 ${episode || 1}`;
        } else if (workKind === 'series') {
          entryKind = 'episode';
          const s = season ?? 1;
          const e = episode ?? 1;
          entryId = `entry-${workId}-s${s}e${e}`;
          entryTitle = `第 ${s} 季 第 ${e} 集`;
        } else {
          entryKind = 'movie';
          entryId = `entry-${workId}-feature`;
          entryTitle = work.title;
        }

        let entry = entriesMap.get(entryId);
        if (!entry) {
          entry = {
            id: entryId,
            workId,
            title: entryTitle,
            kind: entryKind,
            seasonNumber: season,
            episodeNumber: episode,
            durationMs: item.durationMs,
            locations: [location],
          };
          entriesMap.set(entryId, entry);
        } else {
          entry.locations = [...entry.locations, location];
          if (!entry.durationMs && item.durationMs) {
            entry.durationMs = item.durationMs;
          }
        }
      }
    }

    return {
      works: [...worksMap.values()],
      entries: [...entriesMap.values()],
      locations: locationsList,
    };
  }

  evaluateMatchConfidence(workA: MediaWork, workB: MediaWork): number {
    // 1. External ID 匹配 -> 1.0
    if (workA.externalIds && workB.externalIds) {
      for (const [k, v] of Object.entries(workA.externalIds)) {
        if (workB.externalIds[k] === v) return 1.0;
      }
    }

    // 2. 年份冲突 -> 0.1 (严禁静默合并)
    if (workA.year && workB.year && workA.year !== workB.year) {
      return 0.1;
    }

    // 3. 标题相似度
    const normA = normalizeTitle(workA.title);
    const normB = normalizeTitle(workB.title);
    const sim = calculateStringSimilarity(normA, normB);

    // 如果年份一致且相似度高
    if (workA.year && workB.year && workA.year === workB.year) {
      return sim >= 0.9 ? 0.98 : sim;
    }

    return sim;
  }
}
