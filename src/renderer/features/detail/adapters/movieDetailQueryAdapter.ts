import { client } from '../../../api/client';
import type { MovieDetailCatalogPort } from '../application/movieDetailCatalogPorts';
import { detailSelectionMemoryAdapter } from './detailSelectionMemoryAdapter';

/** 电影与剧集详情目录查询适配器：连接 IPC 与本地记忆存储 */
export const movieDetailQueryAdapter: MovieDetailCatalogPort = {
  async readActiveProfileId() {
    return (await client.cfgGet()).activeProfileId;
  },
  loadDetail: (key, id, profileId) => client.detail({ key, ids: [id], profileId }),
  fetchMetaExtra: (title, year) => client.metaExtra(title, year),
  loadPersonDetail: (idOrName) => client.metaPersonDetail(idOrName),
  ...detailSelectionMemoryAdapter,
};

export const detailDataAdapter = movieDetailQueryAdapter;
