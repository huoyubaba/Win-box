import type { MediaLibraryCompatibilityTarget } from '../../../../shared/mediaLibrary';

export interface MediaCompatibilityModalProps {
  isOpen: boolean;
  compatibilityTargets: readonly MediaLibraryCompatibilityTarget[];
  onClose(): void;
}

const DEFAULT_COMPATIBILITY_TARGETS: readonly MediaLibraryCompatibilityTarget[] = [
  { name: 'Local Folder (本地目录)', category: 'server', supportedVersion: '所有系统', isPassed: true, notes: 'Direct Play / 毫秒级分词索引' },
  { name: 'UNC / SMB Share', category: 'server', supportedVersion: 'SMBv2 / SMBv3', isPassed: true, notes: '局域网局域直连 / Windows 凭据' },
  { name: 'WebDAV NAS', category: 'server', supportedVersion: 'AList / Nextcloud / 坚果云', isPassed: true, notes: 'Range 分片直链 / Basic 鉴权' },
  { name: 'Emby Server', category: 'server', supportedVersion: '4.7.x - 4.8.x', isPassed: true, notes: '双向断点同步 / 直播与转码' },
  { name: 'Jellyfin Server', category: 'server', supportedVersion: '10.8.x - 10.9.x', isPassed: true, notes: '官方 SDK 协议 / 用户隔离' },
  { name: 'AliDrive (阿里云盘)', category: 'server', supportedVersion: 'Open API 标准', isPassed: true, notes: 'OAuth2 / 429 退避重试 / Range 串流' },
];

export function MediaCompatibilityModal({
  isOpen,
  compatibilityTargets,
  onClose,
}: MediaCompatibilityModalProps) {
  if (!isOpen) return null;

  const targets = compatibilityTargets && compatibilityTargets.length > 0
    ? compatibilityTargets
    : DEFAULT_COMPATIBILITY_TARGETS;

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
        aria-label="关闭兼容表背景"
        tabIndex={-1}
      />
      <div
        style={{
          position: 'relative',
          width: 'min(90vw, 680px)',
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
        aria-label="协议与连接器功能兼容表"
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 18 }}>📋</span>
            <h2 style={{ margin: 0, fontSize: 16 }}>来源协议与功能支持矩阵</h2>
          </div>
          <button type="button" className="linkbtn" onClick={onClose}>✕ 关闭</button>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left' }}>
                <th style={{ padding: '8px 10px' }}>提供方 / 协议</th>
                <th style={{ padding: '8px 10px' }}>类型</th>
                <th style={{ padding: '8px 10px' }}>支持版本</th>
                <th style={{ padding: '8px 10px' }}>核心能力</th>
                <th style={{ padding: '8px 10px' }}>状态</th>
              </tr>
            </thead>
            <tbody>
              {targets.map((item) => (
                <tr key={item.name} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: '8px 10px', fontWeight: 600 }}>{item.name}</td>
                  <td style={{ padding: '8px 10px' }}><span className="muted">{item.category}</span></td>
                  <td style={{ padding: '8px 10px' }}>{item.supportedVersion}</td>
                  <td style={{ padding: '8px 10px', fontSize: 11, color: 'var(--text-dim)' }}>{item.notes || '完整支持'}</td>
                  <td style={{ padding: '8px 10px' }}>
                    <span style={{ color: item.isPassed ? '#28a745' : '#ffc107', fontWeight: 600 }}>
                      {item.isPassed ? '✓ 验证通过' : '○ 试验阶段'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
          <button type="button" className="primary" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}
