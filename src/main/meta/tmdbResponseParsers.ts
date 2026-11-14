import { LOCAL_PROXY_BASE } from '../../shared/constants';
import type { DiscoverGenre, DiscoverGenrePage, DiscoverItem, MediaCollection, MetaHit, PersonCreditItem, PersonProfile } from '../../shared/types';

export const DEFAULT_IMAGE_BASE = 'https://image.tmdb.org/t/p/w342';
const IMG_PROXY = `${LOCAL_PROXY_BASE}/img`;

function usable(h: Pick<MetaHit, 'poster' | 'overview'>): boolean {
  return !!(h.poster && h.poster.length > 10);
}

/**
 * 解析 TMDB search 响应 → MetaHit 候选（纯函数，供单测）。
 * json 形如 { results: [ { title|name, release_date|first_air_date, poster_path, overview } ] }。
 * poster_path 为空/不存在的条目跳过（该条目无封面可用）。
 */
export function parseTmdbSearch(json: unknown, type: 'movie' | 'tv', imageBase: string = DEFAULT_IMAGE_BASE): MetaHit[] {
  const j = json as { results?: unknown[] } | null;
  if (!j || !Array.isArray(j.results)) return [];
  const out: MetaHit[] = [];
  for (const r of j.results as Record<string, unknown>[]) {
    if (!r || typeof r !== 'object') continue;
    const posterPath = typeof r.poster_path === 'string' && r.poster_path ? r.poster_path : '';
    const backdropPath = typeof r.backdrop_path === 'string' && r.backdrop_path ? r.backdrop_path : '';
    const overview = typeof r.overview === 'string' ? r.overview : '';
    const title = String(r.title ?? r.name ?? '').trim();
    const date = String(r.release_date ?? r.first_air_date ?? '').trim();
    const year = /^(\d{4})/.exec(date)?.[1] ? Number(/^(\d{4})/.exec(date)![1]) : ('' as const);
    if (!title) continue;
    const id = Number(r.id);
    // ★ backdrop_path 必为横版剧照：详情/发现页背景只允许横版图，用它兜底（绝不退回竖版封面）
    const base = imageBase.replace(/\/+$/, '');
    const root = base.replace(/\/(?:w\d+|h\d+|original)$/i, '');
    const hit: MetaHit = {
      title,
      year: year as number | '',
      poster: posterPath ? `${base}${posterPath}` : '',
      overview,
      type,
      // ★ 2026-09-24：带出 TMDB id —— 详情页「演职员/相关推荐」用它再查一次详情
      ...(Number.isFinite(id) && id > 0 ? { tmdbId: id } : {}),
      ...(backdropPath ? { backdrop: `${root}/w1280${backdropPath}` } : {}),
    };
    if (usable(hit)) out.push(hit);
  }
  return out;
}


/** TMDB 详情（append_to_response=credits,recommendations,videos,reviews）解析结果（原样字段，供单测） */
export interface TmdbExtrasRaw {
  genres: string[];
  cast: Array<{ id?: number; name: string; character?: string; profilePath?: string; order?: number }>;
  recommendations: Array<{ title: string; year: number | ''; posterPath: string; tmdbId?: number; mediaType: 'movie' | 'tv' }>;
  /** ★ 2026-09-24：导演（电影取 crew[job=Director]；剧集再并入 created_by） */
  directors: string[];
  /** ★ 借鉴 Seerr: 播出平台 (Watch Providers) */
  watchProviders?: Array<{ id: number; name: string; logoPath: string }>;
  collection?: { id: number; name: string; posterPath?: string; backdropPath?: string };
  reviews?: Array<{ id: string; author: string; avatar?: string; content: string; rating?: number; createdAt?: string; url?: string }>;
  trailers?: Array<{ id: string; name: string; key: string; site: string; type: string; url?: string }>;
  synopsis?: string;
}

/**
 * 解析 `/movie/{id}?append_to_response=credits,recommendations,videos,reviews` 响应（纯函数）。
 * genres[].name / credits.cast[].{name,character,id,profile_path} / credits.crew[job=Director] /
 * created_by[].name（剧集）/ recommendations.results[].{title,poster_path,release_date,id}
 * 演员与导演按出现顺序去重，无封面的推荐项跳过（详情页卡片必须有图）。
 */
export function parseTmdbExtras(json: unknown, mediaType: 'movie' | 'tv'): TmdbExtrasRaw {
  const j = json as {
    overview?: unknown;
    genres?: unknown;
    credits?: unknown;
    recommendations?: unknown;
    created_by?: unknown;
    belongs_to_collection?: unknown;
    reviews?: unknown;
    videos?: unknown;
  } | null;
  const genres: string[] = [];
  if (Array.isArray(j?.genres)) {
    for (const g of j!.genres as Record<string, unknown>[]) {
      const n = String(g?.name ?? '').trim();
      if (n && !genres.includes(n)) genres.push(n);
    }
  }
  const directors: string[] = [];
  const pushDirector = (name: string): void => {
    const n = name.trim();
    if (n && !directors.includes(n)) directors.push(n);
  };
  const crewRaw = (j?.credits as { crew?: unknown } | undefined)?.crew;
  if (Array.isArray(crewRaw)) {
    for (const c of crewRaw as Record<string, unknown>[]) {
      if (String(c?.job ?? '').trim() !== 'Director') continue;
      pushDirector(String(c?.name ?? ''));
    }
  }
  // 剧集的「导演」在 TMDB 里通常记在 created_by（创作者）上
  if (Array.isArray(j?.created_by)) {
    for (const c of j!.created_by as Record<string, unknown>[]) pushDirector(String(c?.name ?? ''));
  }
  const cast: TmdbExtrasRaw['cast'] = [];
  const castRaw = (j?.credits as { cast?: unknown } | undefined)?.cast;
  if (Array.isArray(castRaw)) {
    for (const c of castRaw as Record<string, unknown>[]) {
      const name = String(c?.name ?? '').trim();
      if (!name || cast.some((x) => x.name === name)) continue;
      const character = String(c?.character ?? '').trim();
      const id = Number(c?.id);
      const profilePath = typeof c?.profile_path === 'string' ? c.profile_path : undefined;
      const order = typeof c?.order === 'number' ? c.order : undefined;
      cast.push({
        name,
        ...(character ? { character } : {}),
        ...(Number.isFinite(id) && id > 0 ? { id } : {}),
        ...(profilePath ? { profilePath } : {}),
        ...(order !== undefined ? { order } : {}),
      });
    }
  }
  const recommendations: TmdbExtrasRaw['recommendations'] = [];
  const recRaw = (j?.recommendations as { results?: unknown } | undefined)?.results;
  if (Array.isArray(recRaw)) {
    for (const r of recRaw as Record<string, unknown>[]) {
      const title = String(r?.title ?? r?.name ?? '').trim();
      const posterPath = typeof r?.poster_path === 'string' ? r.poster_path : '';
      if (!title || !posterPath) continue;
      const date = String(r?.release_date ?? r?.first_air_date ?? '').trim();
      const y = /^(\d{4})/.exec(date)?.[1];
      const id = Number(r?.id);
      recommendations.push({
        title,
        year: y ? Number(y) : ('' as const),
        posterPath,
        mediaType,
        ...(Number.isFinite(id) && id > 0 ? { tmdbId: id } : {}),
      });
    }
  }
  const watchProviders: Array<{ id: number; name: string; logoPath: string }> = [];
  const wpRaw = (j as Record<string, unknown> | null)?.['watch/providers'] as { results?: Record<string, { flatrate?: unknown[] }> } | undefined;
  if (wpRaw?.results) {
    const region = wpRaw.results['CN'] || wpRaw.results['US'] || wpRaw.results['HK'] || Object.values(wpRaw.results)[0];
    if (Array.isArray(region?.flatrate)) {
      for (const p of region.flatrate as Record<string, unknown>[]) {
        const id = Number(p?.provider_id);
        const name = String(p?.provider_name ?? '').trim();
        const logoPath = typeof p?.logo_path === 'string' ? p.logo_path : '';
        if (name && !watchProviders.some((x) => x.name === name)) {
          watchProviders.push({ id, name, logoPath });
        }
      }
    }
  }

  // 系列合集 (belongs_to_collection)
  let collection: TmdbExtrasRaw['collection'];
  const colRaw = j?.belongs_to_collection as Record<string, unknown> | null | undefined;
  if (colRaw && typeof colRaw === 'object') {
    const cid = Number(colRaw.id);
    const cname = String(colRaw.name ?? '').trim();
    if (Number.isFinite(cid) && cid > 0 && cname) {
      collection = {
        id: cid,
        name: cname,
        ...(typeof colRaw.poster_path === 'string' ? { posterPath: colRaw.poster_path } : {}),
        ...(typeof colRaw.backdrop_path === 'string' ? { backdropPath: colRaw.backdrop_path } : {}),
      };
    }
  }

  // 影评与观众评论 (reviews)
  const reviews: NonNullable<TmdbExtrasRaw['reviews']> = [];
  const revRaw = (j?.reviews as { results?: unknown } | undefined)?.results;
  if (Array.isArray(revRaw)) {
    for (const rev of revRaw as Record<string, unknown>[]) {
      const id = String(rev?.id ?? '').trim();
      const author = String(rev?.author ?? '').trim();
      const content = String(rev?.content ?? '').trim();
      if (!id || !content) continue;
      const authorDetails = rev?.author_details as Record<string, unknown> | undefined;
      const rating = typeof authorDetails?.rating === 'number' ? authorDetails.rating : undefined;
      const avatarPath = typeof authorDetails?.avatar_path === 'string' ? authorDetails.avatar_path : undefined;
      const createdAt = typeof rev?.created_at === 'string' ? rev.created_at : undefined;
      const url = typeof rev?.url === 'string' ? rev.url : undefined;
      reviews.push({
        id,
        author: author || '匿名观众',
        content,
        ...(rating !== undefined ? { rating } : {}),
        ...(avatarPath ? { avatar: avatarPath } : {}),
        ...(createdAt ? { createdAt } : {}),
        ...(url ? { url } : {}),
      });
      if (reviews.length >= 6) break;
    }
  }

  // 预告片与片段 (videos)
  const trailers: NonNullable<TmdbExtrasRaw['trailers']> = [];
  const vidRaw = (j?.videos as { results?: unknown } | undefined)?.results;
  if (Array.isArray(vidRaw)) {
    for (const v of vidRaw as Record<string, unknown>[]) {
      const vid = String(v?.id ?? '').trim();
      const vname = String(v?.name ?? '').trim();
      const key = String(v?.key ?? '').trim();
      const site = String(v?.site ?? '').trim();
      const type = String(v?.type ?? '').trim();
      if (!vid || !key) continue;
      let url: string | undefined;
      if (site.toLowerCase() === 'youtube') {
        url = `https://www.youtube.com/watch?v=${key}`;
      } else if (site.toLowerCase() === 'bilibili') {
        url = `https://www.bilibili.com/video/${key}`;
      }
      trailers.push({
        id: vid,
        name: vname || '预告片',
        key,
        site,
        type: type || 'Trailer',
        ...(url ? { url } : {}),
      });
      if (trailers.length >= 4) break;
    }
  }

  const synopsis = typeof j?.overview === 'string' ? j.overview.trim() : undefined;

  return {
    genres,
    cast,
    recommendations,
    directors,
    ...(watchProviders.length ? { watchProviders } : {}),
    ...(collection ? { collection } : {}),
    ...(reviews.length ? { reviews } : {}),
    ...(trailers.length ? { trailers } : {}),
    ...(synopsis ? { synopsis } : {}),
  };
}

/**
 * 详情页增强查询：TMDB 搜索（拿 id）→ 详情（append credits/recommendations）→ MetaExtra。
 * - 无内置凭据 / 无 TMDB 命中 → null（渲染层用详情自带 actor 串兜底，不报错）；
 * - 命中条目来自旧缓存（无 tmdbId）→ forceFresh 重查一次拿 id；
 * - 内存缓存 24h（详情页来回切换不重复请求）。
 */

/**
 * ★ 2026-09-24：发现页 Hero「横版剧照轮播」用的图片集。
 *   - backdrops：`/movie|tv/{id}/images` 的横版剧照（w1280），按 vote_average 降序取前 N；
 *   - posters：同接口的竖版海报（w342），备用；
 *   - 全部包装为本地 /img 中继（渲染层直连图床可能被 DNS 污染 → 图裂）。
 * 纯解析函数（可单测）：过滤无 file_path / 过窄（backdrop < 1280）的条目并排序。
 */
export function parseTmdbImages(json: unknown): { backdrops: string[]; posters: string[] } {
  const j = json as { backdrops?: unknown[]; posters?: unknown[] } | null;
  const pick = (arr: unknown, opts: { minWidth: number; max: number; landscape?: boolean }): string[] => {
    if (!Array.isArray(arr)) return [];
    const rows = (arr as Record<string, unknown>[])
      .map((r) => ({
        path: typeof r?.file_path === 'string' ? r.file_path : '',
        width: Number(r?.width) || 0,
        height: Number(r?.height) || 0,
        vote: Number(r?.vote_average) || 0,
        /** 中文优先：有中文图时排前面（Hero 上的画面更贴合中文片名） */
        zh: r?.iso_639_1 === 'zh' ? 1 : 0,
      }))
      // ★ 2026-09-25：backdrops 里混有**竖版**图（用户上传时标错类型）→ 只看宽度会把竖图选成
      //   Hero/详情背景，铺满一个横向区域时被裁得只剩中间一条（用户报「竖版图被裁剪」）。
      //   故横版用途（landscape）必须同时满足 宽/高 ≥ 1.3。
      .filter(
        (r) =>
          r.path &&
          r.width >= opts.minWidth &&
          (!opts.landscape || (r.height > 0 && r.width / r.height >= 1.3)),
      );
    rows.sort((a, b) => b.zh - a.zh || b.vote - a.vote || b.width - a.width);
    return rows.slice(0, opts.max).map((r) => r.path);
  };
  return {
    backdrops: pick(j?.backdrops, { minWidth: 1280, max: MAX_HERO_BACKDROPS, landscape: true }),
    posters: pick(j?.posters, { minWidth: 0, max: MAX_HERO_POSTERS }),
  };
}

const MAX_HERO_BACKDROPS = 6;
const MAX_HERO_POSTERS = 8;

/** TMDB 列表项 → 发现页条目（封面包装为本地 /img 中继，渲染层直连图床可能被 DNS 污染） */
export function toDiscoverItems(json: unknown, mediaType: 'movie' | 'tv'): DiscoverItem[] {
  return parseTmdbSearch(json, mediaType).map((h) => ({
    title: h.title,
    year: h.year,
    tmdbId: h.tmdbId,
    mediaType,
    poster: h.poster ? `${IMG_PROXY}?u=${encodeURIComponent(h.poster)}` : '',
    // ★ 横版剧照（Hero 背景只用横版图，见 DiscoverPage）——同样走本地中继
    ...(h.backdrop ? { backdrop: `${IMG_PROXY}?u=${encodeURIComponent(h.backdrop)}` } : {}),
  })).filter((it) => it.poster);
}


/** 解析 `/genre/{type}/list` 响应（纯函数）：{ genres: [{ id, name }] } */
export function parseGenreList(json: unknown): DiscoverGenre[] {
  const j = json as { genres?: unknown } | null;
  if (!Array.isArray(j?.genres)) return [];
  const out: DiscoverGenre[] = [];
  for (const g of j!.genres as Record<string, unknown>[]) {
    const id = Number(g?.id);
    const name = String(g?.name ?? '').trim();
    if (Number.isFinite(id) && id > 0 && name) out.push({ id, name });
  }
  return out;
}

/** 解析 `/discover/{type}` 响应（纯函数）：条目 + 分页信息 */
export function parseGenrePage(json: unknown, mediaType: 'movie' | 'tv'): DiscoverGenrePage {
  const j = json as { page?: unknown; total_pages?: unknown } | null;
  const page = Number(j?.page);
  const totalPages = Number(j?.total_pages);
  return {
    items: toDiscoverItems(json, mediaType),
    page: Number.isFinite(page) && page > 0 ? page : 1,
    totalPages: Number.isFinite(totalPages) && totalPages > 0 ? Math.min(totalPages, 500) : 1, // TMDB 上限 500 页
  };
}

/**
 * 解析 `/person/{id}` 及 `combined_credits` 响应为 PersonProfile（纯函数，供单测）
 */
export function parseTmdbPersonProfile(
  personJson: unknown,
  creditsJson: unknown,
  imageBase: string = DEFAULT_IMAGE_BASE,
): PersonProfile {
  const p = personJson as Record<string, unknown> | null;
  const c = creditsJson as { cast?: unknown[]; crew?: unknown[] } | null;

  const id = Number(p?.id) || 0;
  const name = String(p?.name ?? '').trim();
  const originalName = typeof p?.also_known_as === 'object' && Array.isArray(p?.also_known_as) && p?.also_known_as.length > 0
    ? String(p.also_known_as[0])
    : undefined;
  const profilePath = typeof p?.profile_path === 'string' && p.profile_path ? p.profile_path : '';
  const avatar = profilePath ? `${IMG_PROXY}?u=${encodeURIComponent(`${imageBase}${profilePath}`)}` : undefined;

  let genderStr: string | undefined;
  if (p?.gender === 1) genderStr = '女';
  else if (p?.gender === 2) genderStr = '男';

  const birthday = typeof p?.birthday === 'string' ? p.birthday : undefined;
  const deathday = typeof p?.deathday === 'string' ? p.deathday : undefined;
  const placeOfBirth = typeof p?.place_of_birth === 'string' ? p.place_of_birth : undefined;
  const knownForDepartment = typeof p?.known_for_department === 'string' ? p.known_for_department : undefined;
  const biography = typeof p?.biography === 'string' ? p.biography : undefined;
  const aliases = Array.isArray(p?.also_known_as) ? (p!.also_known_as as unknown[]).map(String).filter(Boolean) : undefined;

  const credits: PersonCreditItem[] = [];
  const seenWorkIds = new Set<string>();

  const processCreditList = (list: unknown[], isCast: boolean) => {
    if (!Array.isArray(list)) return;
    for (const item of list as Record<string, unknown>[]) {
      const workId = Number(item?.id);
      const mediaType = item?.media_type === 'tv' ? 'tv' : 'movie';
      const key = `${mediaType}:${workId}`;
      if (!Number.isFinite(workId) || workId <= 0 || seenWorkIds.has(key)) continue;

      const title = String(item?.title ?? item?.name ?? '').trim();
      if (!title) continue;

      const posterPath = typeof item?.poster_path === 'string' && item.poster_path ? item.poster_path : '';
      const poster = posterPath ? `${IMG_PROXY}?u=${encodeURIComponent(`${imageBase}${posterPath}`)}` : undefined;
      const dateStr = String(item?.release_date ?? item?.first_air_date ?? '').trim();
      const year = /^(\d{4})/.exec(dateStr)?.[1] ? Number(/^(\d{4})/.exec(dateStr)![1]) : ('' as const);
      const voteAverage = typeof item?.vote_average === 'number' ? Number(item.vote_average.toFixed(1)) : undefined;
      const character = isCast ? (typeof item?.character === 'string' ? item.character.trim() : undefined) : (typeof item?.job === 'string' ? item.job.trim() : undefined);
      const department = typeof item?.department === 'string' ? item.department.trim() : (isCast ? 'Acting' : undefined);
      const overview = typeof item?.overview === 'string' ? item.overview : undefined;

      seenWorkIds.add(key);
      credits.push({
        id: workId,
        title,
        ...(item?.original_title || item?.original_name ? { originalTitle: String(item?.original_title ?? item?.original_name).trim() } : {}),
        mediaType,
        ...(dateStr ? { releaseDate: dateStr } : {}),
        year,
        ...(poster ? { poster } : {}),
        ...(character ? { character } : {}),
        ...(department ? { department } : {}),
        ...(voteAverage !== undefined ? { voteAverage } : {}),
        ...(overview ? { overview } : {}),
      });
    }
  };

  processCreditList(c?.cast || [], true);
  processCreditList(c?.crew || [], false);

  // 默认按年份与热度综合排序
  credits.sort((a, b) => {
    const yA = typeof a.year === 'number' ? a.year : 0;
    const yB = typeof b.year === 'number' ? b.year : 0;
    if (yB !== yA) return yB - yA;
    return (b.voteAverage || 0) - (a.voteAverage || 0);
  });

  return {
    id,
    name,
    ...(originalName ? { originalName } : {}),
    ...(avatar ? { avatar } : {}),
    ...(genderStr ? { gender: genderStr } : {}),
    ...(birthday ? { birthday } : {}),
    ...(deathday ? { deathday } : {}),
    ...(placeOfBirth ? { placeOfBirth } : {}),
    ...(knownForDepartment ? { knownForDepartment } : {}),
    ...(biography ? { biography } : {}),
    ...(aliases && aliases.length > 0 ? { aliases } : {}),
    credits,
    source: 'tmdb',
  };
}

/**
 * 解析 `/collection/{id}` 响应为 MediaCollection（纯函数，供单测）
 */
export function parseTmdbCollection(
  collectionJson: unknown,
  imageBase: string = DEFAULT_IMAGE_BASE,
): MediaCollection | null {
  const col = collectionJson as Record<string, unknown> | null;
  const id = Number(col?.id);
  const name = String(col?.name ?? '').trim();
  if (!Number.isFinite(id) || id <= 0 || !name) return null;

  const base = imageBase.replace(/\/+$/, '');
  const root = base.replace(/\/(?:w\d+|h\d+|original)$/i, '');
  const posterPath = typeof col?.poster_path === 'string' && col.poster_path ? col.poster_path : '';
  const backdropPath = typeof col?.backdrop_path === 'string' && col.backdrop_path ? col.backdrop_path : '';
  const overview = typeof col?.overview === 'string' ? col.overview : undefined;

  const partsRaw = Array.isArray(col?.parts) ? (col!.parts as Record<string, unknown>[]) : [];
  const parts = partsRaw.map((p) => {
    const pid = Number(p?.id) || 0;
    const title = String(p?.title ?? p?.name ?? '').trim();
    const date = String(p?.release_date ?? '').trim();
    const year = /^(\d{4})/.exec(date)?.[1] ? Number(/^(\d{4})/.exec(date)![1]) : ('' as const);
    const pPoster = typeof p?.poster_path === 'string' && p.poster_path ? `${IMG_PROXY}?u=${encodeURIComponent(`${base}${p.poster_path}`)}` : undefined;
    const pBackdrop = typeof p?.backdrop_path === 'string' && p.backdrop_path ? `${IMG_PROXY}?u=${encodeURIComponent(`${root}/w1280${p.backdrop_path}`)}` : undefined;
    const voteAverage = typeof p?.vote_average === 'number' ? Number(p.vote_average.toFixed(1)) : undefined;
    const partOverview = typeof p?.overview === 'string' ? p.overview : undefined;

    return {
      id: pid,
      title,
      ...(date ? { releaseDate: date } : {}),
      year,
      ...(pPoster ? { poster: pPoster } : {}),
      ...(pBackdrop ? { backdrop: pBackdrop } : {}),
      ...(voteAverage !== undefined ? { voteAverage } : {}),
      ...(partOverview ? { overview: partOverview } : {}),
    };
  }).filter((p) => p.title);

  parts.sort((a, b) => {
    const yA = typeof a.year === 'number' ? a.year : 0;
    const yB = typeof b.year === 'number' ? b.year : 0;
    return yA - yB;
  });

  return {
    id,
    name,
    ...(overview ? { overview } : {}),
    ...(posterPath ? { poster: `${IMG_PROXY}?u=${encodeURIComponent(`${base}${posterPath}`)}` } : {}),
    ...(backdropPath ? { backdrop: `${IMG_PROXY}?u=${encodeURIComponent(`${root}/w1280${backdropPath}`)}` } : {}),
    parts,
  };
}

