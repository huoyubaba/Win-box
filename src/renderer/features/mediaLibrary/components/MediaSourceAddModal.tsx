import type { MediaLibraryConnectionCheck } from '../../../../shared/mediaLibrary';
import type { NewSourceFormState } from '../useMediaLibraryPresenter';

export interface MediaSourceAddModalProps {
  isOpen: boolean;
  addForm: NewSourceFormState;
  testingConnection: boolean;
  testResult: MediaLibraryConnectionCheck | null;
  onClose(): void;
  onOpenCompatibility(): void;
  onFormChange(patch: Partial<NewSourceFormState>): void;
  onPickDirectory(): void;
  onTestConnection(): void;
  onSave(): void;
}

export function MediaSourceAddModal({
  isOpen,
  addForm,
  testingConnection,
  testResult,
  onClose,
  onOpenCompatibility,
  onFormChange,
  onPickDirectory,
  onTestConnection,
  onSave,
}: MediaSourceAddModalProps) {
  if (!isOpen) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.6)',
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
        aria-label="关闭添加媒体源弹窗背景"
        tabIndex={-1}
      />
      <div
        style={{
          position: 'relative',
          width: 'min(90vw, 480px)',
          background: 'var(--surface-1)',
          borderRadius: 10,
          boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
          padding: 24,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          zIndex: 1,
        }}
        aria-label="添加媒体来源"
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>添加媒体来源</h2>
          <button
            type="button"
            className="linkbtn"
            onClick={onOpenCompatibility}
            style={{ fontSize: 12 }}
          >
            协议支持矩阵 ↗
          </button>
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5 }}>
          来源类型
          <select
            className="ui-input"
            value={addForm.providerId}
            onChange={(e) => {
              const p = e.target.value as any;
              onFormChange({
                providerId: p,
                name: p === 'local-folder' ? '本地影视' : p === 'emby' ? 'Emby Server' : p === 'jellyfin' ? 'Jellyfin Server' : p === 'ali-drive' ? '阿里云盘' : '网络存储',
              });
            }}
          >
            <option value="local-folder">本地文件夹 (Local Folder)</option>
            <option value="network-share">局域网共享 (UNC / SMB Share)</option>
            <option value="webdav">WebDAV 存储 (WebDAV NAS)</option>
            <option value="emby">Emby 媒体服务器</option>
            <option value="jellyfin">Jellyfin 媒体服务器</option>
            <option value="ali-drive">阿里云盘 (AliDrive Open API)</option>
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5 }}>
          来源名称
          <input
            type="text"
            className="ui-input"
            value={addForm.name}
            onChange={(e) => onFormChange({ name: e.target.value })}
          />
        </label>

        {/* 本地/UNC 路径 */}
        {(addForm.providerId === 'local-folder' || addForm.providerId === 'network-share') && (
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5 }}>
            文件夹路径
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="text"
                className="ui-input"
                placeholder="例如 D:\Movies 或 \\server\share"
                value={addForm.rootPath}
                onChange={(e) => onFormChange({ rootPath: e.target.value, endpoint: e.target.value })}
                style={{ flex: 1 }}
              />
              <button type="button" onClick={onPickDirectory}>
                浏览...
              </button>
            </div>
          </label>
        )}

        {/* 媒体服务器或 WebDAV 地址 */}
        {(addForm.providerId === 'webdav' || addForm.providerId === 'emby' || addForm.providerId === 'jellyfin') && (
          <>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5 }}>
              服务器地址
              <input
                type="url"
                className="ui-input"
                placeholder="http://192.168.1.100:8096"
                value={addForm.endpoint}
                onChange={(e) => onFormChange({ endpoint: e.target.value })}
              />
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5 }}>
                用户名
                <input
                  type="text"
                  className="ui-input"
                  value={addForm.username || ''}
                  onChange={(e) => onFormChange({ username: e.target.value })}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5 }}>
                密码
                <input
                  type="password"
                  className="ui-input"
                  value={addForm.password || ''}
                  onChange={(e) => onFormChange({ password: e.target.value })}
                />
              </label>
            </div>
          </>
        )}

        {/* 阿里云盘凭据 */}
        {addForm.providerId === 'ali-drive' && (
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5 }}>
            Access Token / Refresh Token
            <textarea
              className="ui-input"
              placeholder="粘贴阿里云盘开放平台 Refresh Token"
              value={addForm.token || ''}
              onChange={(e) => onFormChange({ token: e.target.value })}
              rows={3}
            />
          </label>
        )}

        {/* 测试连接反馈 */}
        {testResult && (
          <div
            style={{
              padding: '8px 12px',
              borderRadius: 6,
              fontSize: 12,
              background: testResult.connected ? 'rgba(40,167,69,0.15)' : 'rgba(220,53,69,0.15)',
              color: testResult.connected ? '#28a745' : '#dc3545',
            }}
          >
            {testResult.connected
              ? `✓ 连接成功：${testResult.serverName || '服务正常'} (${testResult.serverVersion || 'v1.0'})`
              : `✕ 连接失败：${testResult.message}`}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 10 }}>
          <button type="button" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            disabled={testingConnection}
            onClick={onTestConnection}
          >
            {testingConnection ? '正在测试...' : '测试连接'}
          </button>
          <button
            type="button"
            className="primary"
            onClick={onSave}
          >
            保存并扫描
          </button>
        </div>
      </div>
    </div>
  );
}
