import { IPC } from '../../shared/ipc-channels';
import type { ExploreQuery } from '../../shared/discover';
import type { ExplorePage, ExploreVocabulary } from '../../shared/discover';
import type { DiscoverBoardPage } from '../../shared/discoverBoards';
import type { MetaSettings, MetaSettingsView, MetaSuggestion } from '../../shared/meta';
import type {
  DiscoverGenre,
  DiscoverGenrePage,
  DiscoverSection,
  Logger,
  MetaExtra,
  MetaHit,
  MetaImages,
  MovieHotList,
  PersonProfile,
  MediaCollection,
} from '../../shared/types';
import { registerHandler, type IpcArgumentsValidator } from '../util/ipcGuard';

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const validText = (value: unknown, max = 512): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const validateMetaSearch: IpcArgumentsValidator = ([name, year, provider]) => validText(name, 256)
  && (year === undefined || (typeof year === 'string' && /^\d{4}$/.test(year)))
  && (provider === undefined || provider === 'tmdb' || provider === 'douban') ? undefined : '元数据搜索参数无效';
const validateNameYear: IpcArgumentsValidator = ([name, year]) => validText(name, 256)
  && (year === undefined || (typeof year === 'string' && /^\d{4}$/.test(year))) ? undefined : '片名或年份无效';
const validateRefresh: IpcArgumentsValidator = ([refresh]) => refresh === undefined || typeof refresh === 'boolean' ? undefined : '刷新参数无效';
const validateBoardPage: IpcArgumentsValidator = ([id, page, refresh]) => validText(id, 128)
  && typeof page === 'number' && Number.isSafeInteger(page) && page >= 1 && page <= 10000
  && (refresh === undefined || typeof refresh === 'boolean') ? undefined : '榜单分页参数无效';
const validateDiscoverImages: IpcArgumentsValidator = ([name, mediaType, year, kind, doubanId]) => validText(name, 256)
  && (mediaType === 'movie' || mediaType === 'tv')
  && (year === undefined || (typeof year === 'string' && /^\d{4}$/.test(year)))
  && (kind === undefined || kind === 'backdrop' || kind === 'poster')
  && (doubanId === undefined || (typeof doubanId === 'string' && /^\d{5,20}$/.test(doubanId))) ? undefined : '发现页图片参数无效';
const validateGenrePage: IpcArgumentsValidator = ([mediaType, genreId, page]) =>
  (mediaType === 'movie' || mediaType === 'tv') && typeof genreId === 'number' && Number.isSafeInteger(genreId) && genreId > 0
    && typeof page === 'number' && Number.isSafeInteger(page) && page >= 1 && page <= 10000 ? undefined : '分类分页参数无效';
const validateExploreQuery: IpcArgumentsValidator = ([query]) => isRecord(query)
  && (query.mediaType === 'movie' || query.mediaType === 'tv')
  && Array.isArray(query.tags) && query.tags.length <= 16 && query.tags.every((tag) => typeof tag === 'string' && tag.length <= 128)
  && (query.sort === undefined || (typeof query.sort === 'string' && query.sort.length <= 32))
  && (query.start === undefined || (typeof query.start === 'number' && Number.isSafeInteger(query.start) && query.start >= 0 && query.start <= 100000))
  && (query.count === undefined || (typeof query.count === 'number' && Number.isSafeInteger(query.count) && query.count >= 1 && query.count <= 100))
  && (query.refresh === undefined || typeof query.refresh === 'boolean') ? undefined : '发现页查询参数无效';
const validateMetaSettings: IpcArgumentsValidator = ([patch]) => isRecord(patch)
  && Object.keys(patch).every((key) => ['tmdbApiKey', 'tmdbApiBase', 'tmdbImageBase', 'metaSource'].includes(key))
  && ['tmdbApiKey', 'tmdbApiBase', 'tmdbImageBase'].every((key) => patch[key] === undefined || (typeof patch[key] === 'string' && patch[key].length <= 4096))
  && (patch.metaSource === undefined || ['auto', 'tmdb', 'douban', 'search'].includes(String(patch.metaSource)))
  ? undefined : '元数据设置无效';
const validateSuggest: IpcArgumentsValidator = ([query]) => validText(query, 256) ? undefined : '搜索建议关键词无效';
const validateImages: IpcArgumentsValidator = ([mediaType, tmdbId]) => (mediaType === 'movie' || mediaType === 'tv')
  && typeof tmdbId === 'number' && Number.isSafeInteger(tmdbId) && tmdbId > 0 ? undefined : '元数据图片参数无效';
const validatePersonDetail: IpcArgumentsValidator = ([personId, source]) =>
  (typeof personId === 'number' || validText(personId, 128))
  && (source === undefined || source === 'tmdb' || source === 'douban') ? undefined : '影人参数无效';
const validateCollection: IpcArgumentsValidator = ([collectionId]) =>
  (typeof collectionId === 'number' || validText(collectionId, 128)) ? undefined : '系列合集参数无效';

/** Consumer-owned metadata capability required by the IPC adapter. */
export interface MetadataIpcPort {
  search(name: string, year?: string, provider?: 'tmdb' | 'douban'): Promise<MetaHit | null>;
  extras(name: string, year?: string): Promise<MetaExtra | null>;
  personDetail(personId: number | string, source?: string): Promise<PersonProfile | null>;
  collection(collectionId: number | string): Promise<MediaCollection | null>;
  discover(refresh?: boolean): Promise<DiscoverSection[]>;
  boardPage(id: string, page: number, refresh?: boolean): Promise<DiscoverBoardPage>;
  movieHot(): Promise<MovieHotList>;
  discoverImages(name: string, mediaType: 'movie' | 'tv', year?: string, kind?: 'backdrop' | 'poster', doubanId?: string): Promise<MetaImages>;
  genres(): Promise<{ movie: DiscoverGenre[]; tv: DiscoverGenre[] }>;
  genrePage(mediaType: string, genreId: number, page: number): Promise<DiscoverGenrePage>;
  discoverQuery(query: ExploreQuery): Promise<ExplorePage>;
  exploreVocabulary(): Promise<ExploreVocabulary>;
  getSettings(): MetaSettingsView;
  setSettings(patch: Partial<MetaSettings>): MetaSettingsView;
  suggest(query: string): Promise<MetaSuggestion[]>;
  images(mediaType: 'movie' | 'tv', tmdbId: number): Promise<MetaImages>;
}

/** Register the metadata, discovery, and catalog-settings RPC surface as one feature. */
export function registerMetadataIpc(metadata: MetadataIpcPort, logger: Logger): void {
  registerHandler(IPC.META_SEARCH, (_e: unknown, name: string, year?: string, provider?: string) =>
    metadata.search(String(name || ''), year ? String(year) : undefined,
      provider === 'tmdb' || provider === 'douban' ? provider : undefined), logger, validateMetaSearch);
  registerHandler(IPC.META_EXTRA, (_e: unknown, name: string, year?: string) =>
    metadata.extras(String(name || ''), year ? String(year) : undefined), logger, validateNameYear);
  registerHandler(IPC.META_PERSON_DETAIL, (_e: unknown, personId: number | string, source?: string) =>
    metadata.personDetail(personId, source), logger, validatePersonDetail);
  registerHandler(IPC.META_COLLECTION, (_e: unknown, collectionId: number | string) =>
    metadata.collection(collectionId), logger, validateCollection);
  registerHandler(IPC.META_DISCOVER, (_e: unknown, refresh?: boolean) => metadata.discover(!!refresh), logger, validateRefresh);
  registerHandler(IPC.META_BOARD_PAGE, (_e: unknown, id: string, page: number, refresh?: boolean) =>
    metadata.boardPage(id, page, !!refresh), logger, validateBoardPage);
  registerHandler(IPC.META_MOVIE_HOT, () => metadata.movieHot(), logger);
  registerHandler(IPC.META_DISCOVER_IMAGES, (_e: unknown, name: string, mediaType: string, year?: string, kind?: string, doubanId?: string) =>
    metadata.discoverImages(
      String(name || ''),
      mediaType === 'tv' ? 'tv' : 'movie',
      /^\d{4}$/.test(String(year)) ? String(year) : undefined,
      kind === 'poster' ? 'poster' : 'backdrop',
      /^\d{5,}$/.test(String(doubanId || '')) ? String(doubanId) : undefined,
    ), logger, validateDiscoverImages);
  registerHandler(IPC.META_GENRES, () => metadata.genres(), logger);
  registerHandler(IPC.META_GENRE_PAGE, (_e: unknown, mediaType: string, genreId: number, page: number) =>
    metadata.genrePage(mediaType === 'tv' ? 'tv' : 'movie', genreId, page), logger, validateGenrePage);
  registerHandler(IPC.META_DISCOVER_QUERY, (_e: unknown, query: ExploreQuery) =>
    metadata.discoverQuery(query), logger, validateExploreQuery);
  registerHandler(IPC.META_EXPLORE_VOCAB, () => metadata.exploreVocabulary(), logger);
  registerHandler(IPC.META_GET_SETTINGS, () => metadata.getSettings(), logger);
  registerHandler(IPC.META_SET_SETTINGS, (_e: unknown, patch: unknown) =>
    metadata.setSettings(patch as Partial<MetaSettings>), logger, validateMetaSettings);
  registerHandler(IPC.META_SUGGEST, (_e: unknown, query: string) => metadata.suggest(query), logger, validateSuggest);
  registerHandler(IPC.META_IMAGES, (_e: unknown, mediaType: string, tmdbId: number) =>
    metadata.images(mediaType === 'tv' ? 'tv' : 'movie', tmdbId), logger, validateImages);
}
