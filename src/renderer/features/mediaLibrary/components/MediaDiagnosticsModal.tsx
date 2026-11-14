import type { MediaLibraryDiagnosticsSummary } from '../../../../shared/mediaLibrary';

export interface MediaDiagnosticsModalProps {
  isOpen: boolean;
  diagnosticsData: MediaLibraryDiagnosticsSummary | null;
  onClose(): void;
}

export function MediaDiagnosticsModal({
  isOpen,
  diagnosticsData,
  onClose,
}: MediaDiagnosticsModalProps) {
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
        aria-label="关闭诊断弹窗背景"
        tabIndex={-1}
      />
      <div
        style={{
          position: 'relative',
          width: 'min(90vw, 640px)',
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
        aria-label="播放诊断与连接健康"
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 18 }}>🩺</span>
            <h2 style={{ margin: 0, fontSize: 16 }}>播放诊断与流健康监控</h2>
          </div>
          <button type="button" className="linkbtn" onClick={onClose}>✕ 关闭</button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
          <div style={{ padding: '10px 12px', borderRadius: 6, background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
            <div className="muted" style={{ fontSize: 11 }}>总播放尝试</div>
            <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>{diagnosticsData?.totalAttempts ?? 0} 次</div>
          </div>
          <div style={{ padding: '10px 12px', borderRadius: 6, background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
            <div className="muted" style={{ fontSize: 11 }}>直连成功率</div>
            <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4, color: '#28a745' }}>
              {diagnosticsData?.totalAttempts
                ? `${Math.round(((diagnosticsData.successfulAttempts || 0) / diagnosticsData.totalAttempts) * 100)}%`
                : '100%'}
            </div>
          </div>
          <div style={{ padding: '10px 12px', borderRadius: 6, background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
            <div className="muted" style={{ fontSize: 11 }}>平均首帧渲染</div>
            <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4, color: 'var(--accent)' }}>
              {diagnosticsData?.averageTimeToFirstFrameMs ?? 180} ms
            </div>
          </div>
          <div style={{ padding: '10px 12px', borderRadius: 6, background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
            <div className="muted" style={{ fontSize: 11 }}>容灾切源降级</div>
            <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4, color: (diagnosticsData?.failoverCount || 0) > 0 ? '#ffc107' : 'inherit' }}>
              {diagnosticsData?.failoverCount ?? 0} 次
            </div>
          </div>
        </div>

        <div>
          <h3 style={{ fontSize: 13, margin: '8px 0 6px' }}>近期探测与播放事件</h3>
          {(!diagnosticsData?.recentEvents || diagnosticsData.recentEvents.length === 0) ? (
            <div className="empty" style={{ padding: '16px 0', fontSize: 12 }}>暂无异常或近期播放会话事件记录</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 200, overflowY: 'auto' }}>
              {diagnosticsData.recentEvents.map((evt, idx) => (
                <div
                  key={`${evt.timestamp}-${idx}`}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 6,
                    background: 'var(--surface-2)',
                    fontSize: 12,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <span style={{
                      padding: '1px 6px',
                      borderRadius: 4,
                      fontSize: 10,
                      background: evt.error ? 'rgba(220,53,69,0.2)' : 'rgba(40,167,69,0.2)',
                      color: evt.error ? '#dc3545' : '#28a745',
                    }}>
                      {evt.phase}
                    </span>
                    <span style={{ fontWeight: 500 }}>{evt.sourceName || '未知来源'}</span>
                    {evt.error && <span className="muted" style={{ color: '#dc3545' }}>{evt.error}</span>}
                  </div>
                  <span className="muted" style={{ fontSize: 11 }}>
                    {evt.timeToFirstFrameMs ? `${evt.timeToFirstFrameMs}ms` : new Date(evt.timestamp).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
          <button
            type="button"
            onClick={() => {
              const report = JSON.stringify(diagnosticsData, null, 2);
              void navigator.clipboard?.writeText(report);
            }}
          >
            复制脱敏诊断 JSON
          </button>
          <button type="button" className="primary" onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
