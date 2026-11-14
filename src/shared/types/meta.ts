// src/shared/types/meta.ts
// 影视元数据与发现页类型定义

export interface MetaHit {
  title: string;
  year: number | '';
  poster: string;
  overview: string;
  type: 'movie' | 'tv';
  tmdbId?: number;
  backdrop?: string;
}

export interface MetaCastMember {
  id?: number | string;
  name: string;
  character?: string;
  avatar?: string;
  order?: number;
  originalName?: string;
  gender?: number;
  department?: string;
}

export interface PersonCreditItem {
  id: number | string;
  title: string;
  originalTitle?: string;
  mediaType: 'movie' | 'tv';
  releaseDate?: string;
  year?: number | '';
  poster?: string;
  character?: string;
  department?: string;
  voteAverage?: number;
  overview?: string;
}

export interface PersonProfile {
  id: number | string;
  name: string;
  originalName?: string;
  avatar?: string;
  gender?: string;
  birthday?: string;
  deathday?: string;
  placeOfBirth?: string;
  knownForDepartment?: string;
  biography?: string;
  aliases?: string[];
  credits: PersonCreditItem[];
  source?: 'tmdb' | 'douban' | 'bangumi';
}

export interface MediaCollectionPart {
  id: number | string;
  title: string;
  releaseDate?: string;
  year?: number | '';
  poster?: string;
  backdrop?: string;
  voteAverage?: number;
  overview?: string;
}

export interface MediaCollection {
  id: number | string;
  name: string;
  overview?: string;
  poster?: string;
  backdrop?: string;
  parts: MediaCollectionPart[];
}

export interface MediaReview {
  id: string;
  author: string;
  avatar?: string;
  content: string;
  rating?: number;
  createdAt?: string;
  url?: string;
}

export interface MediaTrailer {
  id: string;
  name: string;
  key: string;
  site: string;
  type: string;
  url?: string;
}

export interface MetaRecommendation {
  title: string;
  year: number | '';
  poster: string;
  tmdbId?: number;
  mediaType: 'movie' | 'tv';
}

export interface WatchProvider {
  id: number;
  name: string;
  logo: string;
}

export interface MetaExtra {
  cast: MetaCastMember[];
  genres: string[];
  recommendations: MetaRecommendation[];
  directors: string[];
  watchProviders?: WatchProvider[];
  collection?: MediaCollection;
  reviews?: MediaReview[];
  trailers?: MediaTrailer[];
  synopsis?: string;
  stills?: string[];
}

export interface DiscoverItem {
  title: string;
  year: number | '';
  poster: string;
  posterFallbacks?: string[];
  backdrop?: string;
  tmdbId?: number;
  doubanId?: string;
  imdbId?: string;
  rating?: number;
  rank?: number;
  mediaType: 'movie' | 'tv';
}

export interface MovieHotItem {
  title: string;
  rank: number;
  score: string;
}

export interface MovieHotList {
  source: 'baidu';
  items: MovieHotItem[];
  fetchedAt: number;
  stale: boolean;
}

export interface DiscoverSection {
  id: string;
  title: string;
  items: DiscoverItem[];
  mediaType?: 'movie' | 'tv';
  browseId?: string;
  fetchedAt?: number;
  stale?: boolean;
}

export interface MetaImages {
  backdrops: string[];
  posters: string[];
}

export interface DiscoverGenre {
  id: number;
  name: string;
}

export interface DiscoverGenrePage {
  items: DiscoverItem[];
  page: number;
  totalPages: number;
}
