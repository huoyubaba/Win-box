import type { MediaLibraryCacheStats } from '../../../../shared/mediaLibrary';

export interface MediaSyncModalProps {
  isOpen: boolean;
  cacheStats: MediaLibraryCacheStats | null;
  syncJsonText: string;
  onClose(): void;
  onClearCache(): void;
  onExportSync(): void;
  onImportSync(json: string): void;
  onSyncJsonTextChange(text: string): void;
}

export function MediaSyncModal({
  isOpen,
  cacheStats,
  syncJsonText,
  onClose,
  onClearCache,
  onExportSync,
  onImportSync,
  onSyncJsonTextChange,
}: MediaSyncModalProps) {
  if (!isOpen) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.65)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
      }}
    >
      <button
        type="button"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', background: 'transparent', border: 'none' }}
        onClick={onClose}
        aria-label="关闭同步抽屉背景"
        tabIndex={-1}
      />
      <div
        style={{
          position: 'relative',
          width: 'min(90vw, 540px)',
          maxHeight: '85vh',
          background: 'var(--surface-1)',
          borderRadius: 10,
          boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
          padding: 24,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          overflowY: 'auto',
          zIndex: 1,
        }}
        aria-label="多端同步与离线缓存"
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 18 }}>⚡</span>
            <h2 style={{ margin: 0, fontSize: 16 }}>离线缓存与多端进度同步</h2>
          </div>
          <button type="button" className="linkbtn" onClick={onClose}>✕ 关闭</button>
        </div>

        {/* 缓存状态卡片 */}
        <div style={{ padding: 14, borderRadius: 8, background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
          <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>本地离线元数据与海报缓存</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 8 }}>
            <span className="muted">当前缓存空间占用：</span>
            <span style={{ fontWeight: 600 }}>{((cacheStats?.totalBytes || 0) / (1024 * 1024)).toFixed(1)} MB</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 12 }}>
            <span className="muted">缓存容量上限限制：</span>
            <span style={{ fontWeight: 600 }}>{((cacheStats?.capacityLimitBytes || 0) / (1024 * 1024 * 1024)).toFixed(0)} GB ({cacheStats?.itemCount || 0} 项条目)</span>
          </div>
          <button
            type="button"
            onClick={onClearCache}
            style={{ fontSize: 12, padding: '5px 12px', width: '100%' }}
          >
            🗑 清理本地离线缓存
          </button>
        </div>

        {/* 跨设备数据同步 */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontWeight: 600, fontSize: 13 }}>跨设备观看进度同步 (Sync Package)</div>
          <p className="muted" style={{ margin: 0, fontSize: 12, lineHeight: 1.5 }}>
            将本设备的断点进度与收藏列表导出为跨端通用的标准 JSON 数据包，在其他电脑或客户端导入即可无缝合并。
          </p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="primary"
              onClick={onExportSync}
              style={{ fontSize: 12 }}
            >
              导出同步数据包
            </button>
            <button
              type="button"
              onClick={() => onImportSync(syncJsonText)}
              disabled={!syncJsonText.trim()}
              style={{ fontSize: 12 }}
            >
              导入并合并进度
            </button>
          </div>
          <textarea
            className="ui-input"
            rows={4}
            placeholder="点击「导出同步数据包」生成文本，或在此粘贴来自其他设备的同步 JSON 进行恢复..."
            value={syncJsonText}
            onChange={(e) => onSyncJsonTextChange(e.target.value)}
            style={{ fontFamily: 'monospace', fontSize: 11 }}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 6 }}>
          <button type="button" className="primary" onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
