import type {
  MediaCatalogQuery,
  MediaEntry,
  MediaLibraryItem,
  MediaLocation,
  MediaSource,
  MediaWork,
  MediaWorkDetail,
} from '../../../shared/mediaLibrary';
import {
  MediaWorkAggregator,
  type AggregationResult,
  type MediaWorkOverrideRecord,
} from './MediaWorkAggregator';

export type { MediaCatalogQuery, MediaWorkDetail };

export interface CatalogStorePort {
  loadOverrides(): Promise<MediaWorkOverrideRecord>;
  saveOverrides(overrides: MediaWorkOverrideRecord): Promise<void>;
}

export class MediaCatalogService {
  private readonly aggregator: MediaWorkAggregator;
  private currentAggregation: AggregationResult = {
    works: [],
    entries: [],
    locations: [],
  };

  private readonly workById = new Map<string, MediaWork>();
  private readonly entriesByWorkId = new Map<string, MediaEntry[]>();
  private readonly locationById = new Map<string, MediaLocation>();

  // 搜索倒排索引: token -> Set<workId>
  private readonly searchIndex = new Map<string, Set<string>>();

  constructor(private readonly store?: CatalogStorePort) {
    this.aggregator = new MediaWorkAggregator();
  }

  async initialize(): Promise<void> {
    if (this.store) {
      const overrides = await this.store.loadOverrides();
      this.aggregator.setOverrides(overrides);
    }
  }

  rebuild(
    sources: readonly MediaSource[],
    itemsBySource: ReadonlyMap<string, readonly MediaLibraryItem[]>,
  ): AggregationResult {
    const result = this.aggregator.aggregate(sources, itemsBySource);
    this.currentAggregation = result;

    this.workById.clear();
    this.entriesByWorkId.clear();
    this.locationById.clear();
    this.searchIndex.clear();

    for (const work of result.works) {
      this.workById.set(work.id, work);
      this.indexWork(work);
    }

    for (const entry of result.entries) {
      if (entry.workId) {
        let list = this.entriesByWorkId.get(entry.workId);
        if (!list) {
          list = [];
          this.entriesByWorkId.set(entry.workId, list);
        }
        list.push(entry);
      }
    }

    // 季集排序
    for (const list of this.entriesByWorkId.values()) {
      list.sort((a, b) => {
        const sa = a.seasonNumber ?? 1;
        const sb = b.seasonNumber ?? 1;
        if (sa !== sb) return sa - sb;
        const ea = a.episodeNumber ?? 1;
        const eb = b.episodeNumber ?? 1;
        return ea - eb;
      });
    }

    for (const loc of result.locations) {
      this.locationById.set(loc.id, loc);
    }

    return result;
  }

  private indexWork(work: MediaWork): void {
    const tokens = new Set<string>();

    const addTokens = (str?: string) => {
      if (!str) return;
      const lower = str.toLowerCase();
      // 分词：空格、标点分词
      const words = lower.split(/[\s._\-[\]():,!'"]+/).filter((w) => w.length > 0);
      for (const w of words) tokens.add(w);
      tokens.add(lower.replace(/[\s._\-[\]():,!'"]/g, ''));
    };

    addTokens(work.title);
    addTokens(work.originalTitle);
    if (work.year) tokens.add(String(work.year));
    if (work.genres) {
      for (const g of work.genres) addTokens(g);
    }
    if (work.externalIds) {
      for (const id of Object.values(work.externalIds)) tokens.add(id.toLowerCase());
    }

    for (const token of tokens) {
      if (!token) continue;
      let set = this.searchIndex.get(token);
      if (!set) {
        set = new Set();
        this.searchIndex.set(token, set);
      }
      set.add(work.id);
    }
  }

  search(params: MediaCatalogQuery = {}): readonly MediaWork[] {
    let candidateIds: Set<string> | undefined;

    if (params.query && params.query.trim()) {
      const q = params.query.trim().toLowerCase();
      const queryClean = q.replace(/[\s._\-[\]():,!'"]/g, '');
      const matched = new Set<string>();

      for (const [token, ids] of this.searchIndex.entries()) {
        if (token.includes(q) || token.includes(queryClean) || queryClean.includes(token)) {
          for (const id of ids) matched.add(id);
        }
      }
      candidateIds = matched;
    }

    let results: MediaWork[] = candidateIds
      ? [...candidateIds].map((id) => this.workById.get(id)!).filter(Boolean)
      : [...this.workById.values()];

    if (params.kind) {
      results = results.filter((w) => w.kind === params.kind);
    }

    if (params.sourceId || params.onlyOnline) {
      results = results.filter((w) => {
        const entries = this.entriesByWorkId.get(w.id) || [];
        const locations = entries.flatMap((e) => e.locations);
        if (params.sourceId && !locations.some((l) => l.sourceId === params.sourceId)) {
          return false;
        }
        if (params.onlyOnline && !locations.some((l) => l.online)) {
          return false;
        }
        return true;
      });
    }

    const offset = params.offset ?? 0;
    const limit = params.limit ?? results.length;
    return results.slice(offset, offset + limit);
  }

  getWorkDetails(workId: string): MediaWorkDetail | null {
    const work = this.workById.get(workId);
    if (!work) return null;

    const entries = this.entriesByWorkId.get(workId) || [];
    const allLocations = entries.flatMap((e) => e.locations);
    const sourceIds = [...new Set(allLocations.map((l) => l.sourceId))];
    const isOnline = allLocations.some((l) => l.online);

    return {
      work,
      entries,
      availableSources: sourceIds,
      totalVersions: allLocations.length,
      isOnline,
    };
  }

  async mergeWorks(
    primaryWorkId: string,
    secondaryWorkId: string,
    sources: readonly MediaSource[],
    itemsBySource: ReadonlyMap<string, readonly MediaLibraryItem[]>,
  ): Promise<AggregationResult> {
    const overrides = { ...this.aggregator.getOverrides() };
    overrides.mergedInto = {
      ...overrides.mergedInto,
      [secondaryWorkId]: primaryWorkId,
    };
    this.aggregator.setOverrides(overrides);
    if (this.store) {
      await this.store.saveOverrides(overrides);
    }
    return this.rebuild(sources, itemsBySource);
  }

  async splitLocation(
    workId: string,
    locationId: string,
    sources: readonly MediaSource[],
    itemsBySource: ReadonlyMap<string, readonly MediaLibraryItem[]>,
  ): Promise<AggregationResult> {
    const overrides = { ...this.aggregator.getOverrides() };
    const newWorkId = `work-split-${Date.now()}`;
    overrides.splitLocations = {
      ...overrides.splitLocations,
      [locationId]: newWorkId,
    };
    this.aggregator.setOverrides(overrides);
    if (this.store) {
      await this.store.saveOverrides(overrides);
    }
    return this.rebuild(sources, itemsBySource);
  }

  async hideLocation(
    locationId: string,
    sources: readonly MediaSource[],
    itemsBySource: ReadonlyMap<string, readonly MediaLibraryItem[]>,
  ): Promise<AggregationResult> {
    const overrides = { ...this.aggregator.getOverrides() };
    const list = new Set(overrides.hiddenLocations || []);
    list.add(locationId);
    overrides.hiddenLocations = [...list];
    this.aggregator.setOverrides(overrides);
    if (this.store) {
      await this.store.saveOverrides(overrides);
    }
    return this.rebuild(sources, itemsBySource);
  }
}
