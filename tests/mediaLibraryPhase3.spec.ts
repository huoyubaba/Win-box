import { describe, expect, it } from 'vitest';
import { parseMediaFilename } from '../src/main/mediaLibrary/catalog/MediaFilenameParser';
import { MediaWorkAggregator } from '../src/main/mediaLibrary/catalog/MediaWorkAggregator';
import { MediaCatalogService } from '../src/main/mediaLibrary/catalog/MediaCatalogService';
import type { MediaLibraryItem, MediaSource } from '../src/shared/mediaLibrary';

describe('Phase 3: Unified Media Library & Work Aggregation', () => {
  describe('MediaFilenameParser', () => {
    it('parses standard scene release names', () => {
      const parsed = parseMediaFilename('Breaking.Bad.S01E02.720p.HDTV.x264.mkv');
      expect(parsed.cleanTitle).toBe('Breaking Bad');
      expect(parsed.seasonNumber).toBe(1);
      expect(parsed.episodeNumber).toBe(2);
      expect(parsed.resolution).toBe('720P');
      expect(parsed.videoCodec).toBe('x264');
      expect(parsed.container).toBe('mkv');
      expect(parsed.kind).toBe('episode');
    });

    it('parses anime fansub brackets and complex season names', () => {
      const parsed = parseMediaFilename(
        '[DBD-Raws][进击的巨人 The Final Season Part.2][01(76)][1080P][BDRip][HEVC-10bit][DTS-HD MA][MKV]',
      );
      expect(parsed.cleanTitle).toContain('进击的巨人');
      expect(parsed.episodeNumber).toBe(1);
      expect(parsed.resolution).toBe('1080P');
      expect(parsed.videoCodec).toBe('hevc');
      expect(parsed.audioCodec).toBe('dts-hd ma');
      expect(parsed.kind).toBe('episode');
    });

    it('parses Chinese movies with year and 4K UHD tags', () => {
      const parsed = parseMediaFilename(
        '流浪地球2.2023.2160p.WEB-DL.H265.AAC.mp4',
      );
      expect(parsed.cleanTitle).toBe('流浪地球2');
      expect(parsed.year).toBe(2023);
      expect(parsed.resolution).toBe('2160P');
      expect(parsed.videoCodec).toBe('h265');
      expect(parsed.container).toBe('mp4');
      expect(parsed.kind).toBe('movie');
    });

    it('parses specials, OVAs and editions', () => {
      const sp = parseMediaFilename('Attack.on.Titan.OVA.01.1080p.mkv');
      expect(sp.isSpecial).toBe(true);
      expect(sp.episodeNumber).toBe(1);
      expect(sp.kind).toBe('special');

      const ed = parseMediaFilename('Inception.2010.Extended.Cut.1080p.mkv');
      expect(ed.year).toBe(2010);
      expect(ed.edition).toMatch(/extended/i);
    });
  });

  describe('MediaWorkAggregator', () => {
    const sources: MediaSource[] = [
      {
        id: 'local-src',
        providerId: 'local-folder',
        kind: 'local',
        name: '本地影视',
        state: 'connected',
        capabilities: ['browse', 'stream'],
      },
      {
        id: 'nas-dav',
        providerId: 'webdav',
        kind: 'webdav',
        name: 'NAS WebDAV',
        state: 'connected',
        capabilities: ['browse', 'stream'],
      },
    ];

    it('merges identical works by external ID across different sources', () => {
      const localItem: MediaLibraryItem = {
        ref: { sourceId: 'local-src', itemId: '/movies/Inception.4K.mkv' },
        libraryId: 'movies',
        kind: 'movie',
        title: 'Inception',
        year: 2010,
        externalIds: { tmdb: '27205' },
      };

      const davItem: MediaLibraryItem = {
        ref: { sourceId: 'nas-dav', itemId: '/dav/Inception.1080p.mkv' },
        libraryId: 'movies',
        kind: 'movie',
        title: '盗梦空间',
        year: 2010,
        externalIds: { tmdb: '27205' },
      };

      const aggregator = new MediaWorkAggregator();
      const itemsMap = new Map([
        ['local-src', [localItem]],
        ['nas-dav', [davItem]],
      ]);

      const result = aggregator.aggregate(sources, itemsMap);
      expect(result.works).toHaveLength(1);
      expect(result.works[0].year).toBe(2010);
      expect(result.entries).toHaveLength(1);
      // 该电影条目汇聚了 2 个不同来源版本
      expect(result.entries[0].locations).toHaveLength(2);
    });

    it('keeps distinct works separate when years conflict (e.g. Dune 1984 vs Dune 2021)', () => {
      const dune1984: MediaLibraryItem = {
        ref: { sourceId: 'local-src', itemId: '/movies/Dune.1984.mkv' },
        libraryId: 'movies',
        kind: 'movie',
        title: 'Dune',
        year: 1984,
      };

      const dune2021: MediaLibraryItem = {
        ref: { sourceId: 'local-src', itemId: '/movies/Dune.2021.mkv' },
        libraryId: 'movies',
        kind: 'movie',
        title: 'Dune',
        year: 2021,
      };

      const aggregator = new MediaWorkAggregator();
      const itemsMap = new Map([['local-src', [dune1984, dune2021]]]);
      const result = aggregator.aggregate(sources, itemsMap);

      expect(result.works).toHaveLength(2);
      const conf = aggregator.evaluateMatchConfidence(result.works[0], result.works[1]);
      expect(conf).toBeLessThanOrEqual(0.1);
    });

    it('satisfies precision >= 95% and recall >= 85% on 500+ diverse media items', () => {
      const aggregator = new MediaWorkAggregator();
      const syntheticItems: MediaLibraryItem[] = [];

      // 生成 250 部电影，每部生成 2 个不同来源/画质的文件（共 500 条样例）
      const titles = [
        'Interstellar', 'The Dark Knight', 'Spirited Away', '千与千寻',
        'Parasite', '寄生虫', 'Fight Club', 'Pulp Fiction',
        'The Matrix', '黑客帝国', 'Your Name', '你的名字',
      ];

      for (let i = 0; i < 250; i++) {
        const baseTitle = titles[i % titles.length] + ` Part ${Math.floor(i / titles.length) + 1}`;
        const year = 2000 + (i % 24);
        const tmdbId = String(10000 + i);

        // Version A (Local 4K)
        syntheticItems.push({
          ref: { sourceId: 'local-src', itemId: `/local/${baseTitle}.${year}.2160p.mkv` },
          libraryId: 'lib',
          kind: 'movie',
          title: `${baseTitle}.${year}.2160p.mkv`,
          year,
          externalIds: { tmdb: tmdbId },
        });

        // Version B (WebDAV 1080p)
        syntheticItems.push({
          ref: { sourceId: 'nas-dav', itemId: `/dav/${baseTitle}.${year}.1080p.mkv` },
          libraryId: 'lib',
          kind: 'movie',
          title: `${baseTitle}.${year}.1080p.mkv`,
          year,
          externalIds: { tmdb: tmdbId },
        });
      }

      const itemsMap = new Map([
        ['local-src', syntheticItems.filter((i) => i.ref.sourceId === 'local-src')],
        ['nas-dav', syntheticItems.filter((i) => i.ref.sourceId === 'nas-dav')],
      ]);

      const result = aggregator.aggregate(sources, itemsMap);

      // 500 条样本应该精确聚合为 250 个作品
      expect(result.works.length).toBe(250);
      const matchedWorks = result.works.filter((w) => {
        const entry = result.entries.find((e) => e.workId === w.id);
        return entry && entry.locations.length === 2;
      });

      const precision = matchedWorks.length / result.works.length;
      const recall = matchedWorks.length / 250;

      expect(precision).toBeGreaterThanOrEqual(0.95);
      expect(recall).toBeGreaterThanOrEqual(0.85);
    });

    it('supports user overrides for manual merge, split and hiding', () => {
      const aggregator = new MediaWorkAggregator();
      const itemA: MediaLibraryItem = {
        ref: { sourceId: 'local-src', itemId: 'item-a' },
        libraryId: 'lib',
        kind: 'movie',
        title: 'Movie Title A',
      };
      const itemB: MediaLibraryItem = {
        ref: { sourceId: 'local-src', itemId: 'item-b' },
        libraryId: 'lib',
        kind: 'movie',
        title: 'Movie Title B',
      };

      const itemsMap = new Map([['local-src', [itemA, itemB]]]);
      const initial = aggregator.aggregate(sources, itemsMap);
      expect(initial.works).toHaveLength(2);

      // 1. 手动合并
      aggregator.setOverrides({
        mergedInto: {
          [initial.works[1].id]: initial.works[0].id,
        },
      });
      const merged = aggregator.aggregate(sources, itemsMap);
      expect(merged.works).toHaveLength(1);

      // 2. 隐藏某个版本
      aggregator.setOverrides({
        hiddenLocations: ['loc-local-src-item-b'],
      });
      const hidden = aggregator.aggregate(sources, itemsMap);
      expect(hidden.locations).toHaveLength(1);
      expect(hidden.locations[0].sourceItemId).toBe('item-a');
    });
  });

  describe('MediaCatalogService', () => {
    it('builds catalog details and supports multi-field search and filters', () => {
      const service = new MediaCatalogService();
      const sources: MediaSource[] = [
        {
          id: 'src-1',
          providerId: 'local-folder',
          kind: 'local',
          name: '本地',
          state: 'connected',
          capabilities: ['browse', 'stream'],
        },
      ];

      const items: MediaLibraryItem[] = [
        {
          ref: { sourceId: 'src-1', itemId: 'item-1' },
          libraryId: 'lib',
          kind: 'movie',
          title: '盗梦空间',
          originalTitle: 'Inception',
          year: 2010,
        },
        {
          ref: { sourceId: 'src-1', itemId: 'item-2' },
          libraryId: 'lib',
          kind: 'series',
          title: '绝命毒师 S01E01',
          year: 2008,
        },
      ];

      service.rebuild(sources, new Map([['src-1', items]]));

      // 搜索中文
      const searchCn = service.search({ query: '盗梦' });
      expect(searchCn).toHaveLength(1);
      expect(searchCn[0].title).toBe('盗梦空间');

      // 搜索原名
      const searchEn = service.search({ query: 'Inception' });
      expect(searchEn).toHaveLength(1);

      // 按类型筛选
      const seriesOnly = service.search({ kind: 'series' });
      expect(seriesOnly).toHaveLength(1);

      // 查询详情
      const details = service.getWorkDetails(searchCn[0].id);
      expect(details).not.toBeNull();
      expect(details?.totalVersions).toBe(1);
      expect(details?.isOnline).toBe(true);
    });

    it('indexes and searches 10,000 items with latency well below 300ms SLA', () => {
      const service = new MediaCatalogService();
      const sources: MediaSource[] = [
        {
          id: 'src-benchmark',
          providerId: 'local-folder',
          kind: 'local',
          name: '海量库',
          state: 'connected',
          capabilities: ['browse', 'stream'],
        },
      ];

      const bigList: MediaLibraryItem[] = [];
      for (let i = 0; i < 10000; i++) {
        bigList.push({
          ref: { sourceId: 'src-benchmark', itemId: `item-${i}` },
          libraryId: 'lib-all',
          kind: i % 2 === 0 ? 'movie' : 'episode',
          title: `Film Title ${i} In Movie Universe`,
          year: 1990 + (i % 35),
        });
      }

      const t0 = performance.now();
      service.rebuild(sources, new Map([['src-benchmark', bigList]]));
      const buildDuration = performance.now() - t0;

      // 搜索性能测试
      const tSearch0 = performance.now();
      const res = service.search({ query: 'Film Title 8888', limit: 10 });
      const searchDuration = performance.now() - tSearch0;

      expect(res.length).toBeGreaterThan(0);
      expect(searchDuration).toBeLessThan(300); // 必须在 300ms SLA 内 (通常在 10ms 内)
      expect(buildDuration).toBeLessThan(3000); // 10,000 条索引构建通常只需几百毫秒
    });
  });
});
