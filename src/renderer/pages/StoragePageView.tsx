import type { MediaLibraryPageViewProps } from './MediaLibraryPageView';
import type { WebDavExplorerPageViewProps } from './WebDavExplorerPageView';
import { MediaLibraryPageView } from './MediaLibraryPageView';
import { WebDavExplorerPageView } from './WebDavExplorerPageView';

export type StoragePageViewProps = MediaLibraryPageViewProps &
  WebDavExplorerPageViewProps & {
    activeTab: 'library' | 'explorer';
    onTabChange(tab: 'library' | 'explorer'): void;
    error: string;
    message: string;
  };

/**
 * StoragePageView: 统一媒体库与存储的 Tab 路由与装配入口视图 (Passive View)
 * 将高阶媒体库管理与低级 WebDAV 文件浏览器物理解耦。
 */
export function StoragePageView(props: StoragePageViewProps) {
  const { activeTab, onTabChange, error, message, works } = props;

  return (
    <div className="content storage-content">
      <header className="page-heading">
        <div>
          <h1>统一媒体库与存储</h1>
          <p>管理个人本地文件夹、局域网共享、Emby/Jellyfin、网盘及 WebDAV 统一影视资源。</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <div className="selection-button-group" role="tablist">
            <button
              type="button"
              className={`selection-button ui-action ${activeTab === 'library' ? 'selected' : ''}`}
              onClick={() => onTabChange('library')}
            >
              统一影视库 {works.length > 0 && `(${works.length})`}
            </button>
            <button
              type="button"
              className={`selection-button ui-action ${activeTab === 'explorer' ? 'selected' : ''}`}
              onClick={() => onTabChange('explorer')}
            >
              文件目录浏览
            </button>
          </div>
        </div>
      </header>

      {error && (
        <div className="err" role="alert" style={{ marginBottom: 12 }}>
          {error}
        </div>
      )}
      {message && (
        <output className="status" style={{ display: 'block', marginBottom: 12 }}>
          {message}
        </output>
      )}

      {/* 选项卡 1：统一影视库 */}
      {activeTab === 'library' && <MediaLibraryPageView {...props} />}

      {/* 选项卡 2：WebDAV 文件目录浏览 */}
      {activeTab === 'explorer' && <WebDavExplorerPageView {...props} />}
    </div>
  );
}
