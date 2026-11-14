import type { MetaExtra, PersonProfile, VodDetail } from '../../../../shared/types';

export interface MovieDetailSelectionMemory {
  flag: string;
  ep: number;
  scrollTop: number;
}

export type DetailSelectionMemory = MovieDetailSelectionMemory;

export interface MovieDetailSelectionMemoryPort {
  readSelection(key: string): MovieDetailSelectionMemory | undefined;
  rememberSelection(key: string, selection: MovieDetailSelectionMemory): void;
}

export type DetailSelectionMemoryPort = MovieDetailSelectionMemoryPort;

/** 电影与剧集详情目录端口：提供档案状态、详情数据加载、元数据追加与演职员档案查询契约 */
export interface MovieDetailCatalogPort extends MovieDetailSelectionMemoryPort {
  readActiveProfileId(): Promise<string>;
  loadDetail(key: string, id: string, profileId: string): Promise<VodDetail | null>;
  fetchMetaExtra?: (title: string, year?: string) => Promise<MetaExtra | null>;
  loadPersonDetail?: (idOrName: string | number) => Promise<PersonProfile | null>;
}

export type DetailDataPort = MovieDetailCatalogPort;
