import type {
  MediaLibraryCacheStats,
  MediaLibraryCompatibilityTarget,
  MediaLibraryConnectionCheck,
  MediaLibraryDiagnosticsSummary,
  MediaSource,
  MediaWork,
  MediaWorkDetail,
} from '../../shared/mediaLibrary';
import type { NewSourceFormState } from '../features/mediaLibrary/useMediaLibraryPresenter';
import { MediaSourceAddModal } from '../features/mediaLibrary/components/MediaSourceAddModal';
import { MediaDiagnosticsModal } from '../features/mediaLibrary/components/MediaDiagnosticsModal';
import { MediaSyncModal } from '../features/mediaLibrary/components/MediaSyncModal';
import { MediaCompatibilityModal } from '../features/mediaLibrary/components/MediaCompatibilityModal';

export interface MediaLibraryPageViewProps {
  sources: readonly MediaSource[];
  works: readonly MediaWork[];
  selectedWorkDetail: MediaWorkDetail | null;
  searchQuery: string;
  loading: boolean;
  scanningSourceId: string | null;
  showAddModal: boolean;
  addForm: NewSourceFormState;
  testingConnection: boolean;
  testResult: MediaLibraryConnectionCheck | null;

  // 播放诊断
  showDiagnosticsModal: boolean;
  diagnosticsData: MediaLibraryDiagnosticsSummary | null;
  onOpenDiagnostics(): void;
  onCloseDiagnostics(): void;

  // 离线缓存与多端同步
  showSyncModal: boolean;
  cacheStats: MediaLibraryCacheStats | null;
  syncJsonText: string;
  onOpenSync(): void;
  onCloseSync(): void;
  onClearCache(): void;
  onExportSync(): void;
  onImportSync(json: string): void;
  onSyncJsonTextChange(text: string): void;

  // 协议兼容矩阵
  showCompatibilityModal: boolean;
  compatibilityTargets: readonly MediaLibraryCompatibilityTarget[];
  onOpenCompatibility(): void;
  onCloseCompatibility(): void;

  // 统一影视库动作
  onSearch(query: string): void;
  onOpenAddModal(): void;
  onCloseAddModal(): void;
  onFormChange(patch: Partial<NewSourceFormState>): void;
  onPickDirectory(): void;
  onTestConnection(): void;
  onSaveSource(): void;
  onScanSource(source: MediaSource): void;
  onRemoveSource(sourceId: string): void;
  onOpenWorkDetail(workId: string): void;
  onCloseWorkDetail(): void;
  onPlayWork(sourceId: string, itemId: string, title: string): void;
}

export function MediaLibraryPageView(props: MediaLibraryPageViewProps) {
  const {
    sources,
    works,
    selectedWorkDetail,
    searchQuery,
    loading,
    scanningSourceId,
    showAddModal,
    addForm,
    testingConnection,
    testResult,
  } = props;

  return (
    <div className="media-library-panel">
      {/* 顶部工具栏 */}
      <div className="storage-toolbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 260 }}>
          <input
            type="search"
            className="ui-input"
            placeholder="搜索库中影片、剧集或来源..."
            value={searchQuery}
            onChange={(e) => props.onSearch(e.target.value)}
            style={{ maxWidth: 360, padding: '6px 12px', fontSize: 13 }}
          />
          <output className="muted">
            {loading ? '正在查询...' : `${works.length} 部作品`}
          </output>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="ui-action"
            onClick={props.onOpenDiagnostics}
            title="查看实时播放诊断指标、网络抖动与故障转移日志"
            style={{ fontSize: 12.5, padding: '5px 10px', display: 'flex', alignItems: 'center', gap: 4 }}
          >
            🩺 播放诊断
          </button>
          <button
            type="button"
            className="ui-action"
            onClick={props.onOpenSync}
            title="管理离线海报与元数据缓存容量，导出/导入跨设备观看进度"
            style={{ fontSize: 12.5, padding: '5px 10px', display: 'flex', alignItems: 'center', gap: 4 }}
          >
            ⚡ 同步与缓存
          </button>
          <button
            type="button"
            className="ui-action"
            onClick={props.onOpenCompatibility}
            title="查看各协议与连接器（Local / SMB / WebDAV / Emby / Jellyfin / AliDrive）功能支持矩阵"
            style={{ fontSize: 12.5, padding: '5px 10px', display: 'flex', alignItems: 'center', gap: 4 }}
          >
            📋 协议矩阵
          </button>
          <button
            type="button"
            className="primary ui-action"
            onClick={props.onOpenAddModal}
            style={{ fontSize: 12.5, padding: '5px 12px' }}
          >
            + 添加媒体来源
          </button>
        </div>
      </div>

      {/* 媒体来源连接概览条 */}
      {sources.length > 0 && (
        <div style={{ margin: '14px 0', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {sources.map((s) => (
            <div
              key={s.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 12px',
                borderRadius: 6,
                background: 'var(--surface-2)',
                border: '1px solid var(--border)',
                fontSize: 12.5,
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: s.state === 'connected' ? '#28a745' : s.state === 'scanning' ? '#17a2b8' : '#dc3545',
                }}
                title={s.state}
              />
              <span style={{ fontWeight: 600 }}>{s.name}</span>
              <span className="muted" style={{ fontSize: 11 }}>
                ({s.kind} · {s.itemCount ? `${s.itemCount} 项` : '未扫描'})
              </span>
              <button
                type="button"
                className="linkbtn"
                style={{ fontSize: 11, padding: '2px 4px' }}
                disabled={scanningSourceId === s.id}
                onClick={() => props.onScanSource(s)}
              >
                {scanningSourceId === s.id ? '扫描中...' : '重新扫描'}
              </button>
              <button
                type="button"
                className="linkbtn"
                style={{ fontSize: 11, padding: '2px 4px', color: 'var(--text-danger, #dc3545)' }}
                onClick={() => props.onRemoveSource(s.id)}
              >
                移除
              </button>
            </div>
          ))}
        </div>
      )}

      {/* 影视海报网格 */}
      {works.length === 0 && !loading ? (
        <div className="empty" style={{ padding: '60px 0' }}>
          <h2>影视库空空如也</h2>
          <p>点击上方「+ 添加媒体来源」，连接你的本地文件夹、局域网 SMB、Emby 或 Jellyfin 个人影视库。</p>
          <button className="primary" onClick={props.onOpenAddModal} style={{ marginTop: 12 }}>
            立即添加媒体源
          </button>
        </div>
      ) : (
        <div
          className="media-works-grid"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
            gap: 16,
            marginTop: 14,
          }}
        >
          {works.map((work) => (
            <button
              type="button"
              key={work.id}
              className="media-work-card ui-action"
              onClick={() => props.onOpenWorkDetail(work.id)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                borderRadius: 8,
                overflow: 'hidden',
                background: 'var(--surface-2)',
                border: '1px solid var(--border)',
                cursor: 'pointer',
                textAlign: 'left',
                padding: 0,
                color: 'inherit',
                transition: 'transform 0.15s ease, box-shadow 0.15s ease',
              }}
            >
              <div style={{ width: '100%', aspectRatio: '2/3', background: 'var(--surface-1)', position: 'relative', overflow: 'hidden' }}>
                {work.poster ? (
                  <img
                    src={work.poster}
                    alt={work.title}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    loading="lazy"
                  />
                ) : (
                  <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
                    {work.kind === 'movie' ? '🎬 电影' : '📺 剧集'}
                  </div>
                )}
                {work.year && (
                  <span
                    style={{
                      position: 'absolute',
                      top: 6,
                      right: 6,
                      background: 'rgba(0,0,0,0.7)',
                      color: '#fff',
                      fontSize: 11,
                      padding: '2px 6px',
                      borderRadius: 4,
                    }}
                  >
                    {work.year}
                  </span>
                )}
                {work.rating && (
                  <span
                    style={{
                      position: 'absolute',
                      bottom: 6,
                      left: 6,
                      background: 'rgba(245, 166, 35, 0.9)',
                      color: '#000',
                      fontWeight: 700,
                      fontSize: 11,
                      padding: '2px 6px',
                      borderRadius: 4,
                    }}
                  >
                    ★ {work.rating.toFixed(1)}
                  </span>
                )}
              </div>
              <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ fontWeight: 600, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {work.title}
                </span>
                <span className="muted" style={{ fontSize: 11 }}>
                  {work.genres?.slice(0, 2).join(' / ') || (work.kind === 'movie' ? '电影' : '电视剧')}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* 详情抽屉 */}
      {selectedWorkDetail && (
        <dialog
          open
          aria-modal="true"
          style={{
            position: 'fixed',
            top: 0,
            right: 0,
            bottom: 0,
            width: 460,
            maxWidth: '100vw',
            background: 'var(--surface-overlay, #1c1c1e)',
            boxShadow: '-4px 0 24px rgba(0,0,0,0.5)',
            zIndex: 100,
            display: 'flex',
            flexDirection: 'column',
            overflowY: 'auto',
            padding: 24,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--primary)' }}>
              {selectedWorkDetail.work.kind === 'movie' ? '电影详情' : '剧集详情'}
            </span>
            <button type="button" className="ui-action" onClick={props.onCloseWorkDetail} style={{ padding: '4px 8px' }}>
              ✕ 关闭
            </button>
          </div>

          <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
            {selectedWorkDetail.work.poster && (
              <img
                src={selectedWorkDetail.work.poster}
                alt={selectedWorkDetail.work.title}
                style={{ width: 110, height: 160, objectFit: 'cover', borderRadius: 6 }}
              />
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
              <h2 style={{ margin: 0, fontSize: 18 }}>{selectedWorkDetail.work.title}</h2>
              {selectedWorkDetail.work.originalTitle && (
                <span className="muted" style={{ fontSize: 12 }}>{selectedWorkDetail.work.originalTitle}</span>
              )}
              <div className="muted" style={{ fontSize: 12 }}>
                {selectedWorkDetail.work.year} · {(selectedWorkDetail.work.genres || []).join(' / ')}
              </div>
              {selectedWorkDetail.work.rating && (
                <div style={{ color: '#f5a623', fontWeight: 700, fontSize: 14 }}>
                  ★ {selectedWorkDetail.work.rating.toFixed(1)} / 10
                </div>
              )}
            </div>
          </div>

          {selectedWorkDetail.work.overview && (
            <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--text-secondary)', marginBottom: 20 }}>
              {selectedWorkDetail.work.overview}
            </p>
          )}

          {/* 播放文件项列表 */}
          <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 style={{ fontSize: 14, margin: 0 }}>播放来源 ({selectedWorkDetail.entries.length})</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {selectedWorkDetail.entries.map((entry) => (
                <div
                  key={entry.id}
                  style={{
                    padding: 10,
                    borderRadius: 6,
                    background: 'var(--surface-2)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{entry.title}</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {entry.locations.map((loc) => (
                      <div
                        key={loc.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontSize: 12,
                          padding: '4px 8px',
                          borderRadius: 4,
                          background: 'var(--surface-1)',
                        }}
                      >
                        <div>
                          <span>{loc.sourceKind}</span>
                          {loc.videoCodec && <span className="muted" style={{ marginLeft: 6 }}>{loc.videoCodec.toUpperCase()}</span>}
                          {loc.container && <span className="muted" style={{ marginLeft: 4 }}>.{loc.container}</span>}
                        </div>
                        <button
                          type="button"
                          className="primary ui-action"
                          style={{ fontSize: 11, padding: '3px 10px' }}
                          onClick={() => props.onPlayWork(loc.sourceId, loc.sourceItemId, entry.title)}
                        >
                          播放
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </dialog>
      )}

      {/* 1. 添加媒体源弹窗 */}
      <MediaSourceAddModal
        isOpen={showAddModal}
        addForm={addForm}
        testingConnection={testingConnection}
        testResult={testResult}
        onClose={props.onCloseAddModal}
        onOpenCompatibility={props.onOpenCompatibility}
        onFormChange={props.onFormChange}
        onPickDirectory={props.onPickDirectory}
        onTestConnection={props.onTestConnection}
        onSave={props.onSaveSource}
      />

      {/* 2. 播放诊断与连接健康监控弹窗 */}
      <MediaDiagnosticsModal
        isOpen={props.showDiagnosticsModal}
        diagnosticsData={props.diagnosticsData}
        onClose={props.onCloseDiagnostics}
      />

      {/* 3. 多端同步与离线缓存管理抽屉 */}
      <MediaSyncModal
        isOpen={props.showSyncModal}
        cacheStats={props.cacheStats}
        syncJsonText={props.syncJsonText}
        onClose={props.onCloseSync}
        onClearCache={props.onClearCache}
        onExportSync={props.onExportSync}
        onImportSync={props.onImportSync}
        onSyncJsonTextChange={props.onSyncJsonTextChange}
      />

      {/* 4. 协议与连接器兼容性矩阵弹窗 */}
      <MediaCompatibilityModal
        isOpen={props.showCompatibilityModal}
        compatibilityTargets={props.compatibilityTargets}
        onClose={props.onCloseCompatibility}
      />
    </div>
  );
}
