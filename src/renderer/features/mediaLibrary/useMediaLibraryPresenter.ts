import { useCallback, useEffect, useState } from 'react';
import {
  mediaLibraryAdapter,
  type MediaLibraryPort,
} from './adapters/mediaLibraryAdapter';
import type {
  MediaCatalogQuery,
  MediaLibraryCacheStats,
  MediaLibraryCompatibilityTarget,
  MediaLibraryConnectionCheck,
  MediaLibraryConnectionConfig,
  MediaLibraryDiagnosticsSummary,
  MediaLibraryProviderId,
  MediaSource,
  MediaWork,
  MediaWorkDetail,
} from '../../../shared/mediaLibrary';

export interface NewSourceFormState {
  providerId: MediaLibraryProviderId;
  name: string;
  endpoint: string;
  rootPath: string;
  username?: string;
  password?: string;
  token?: string;
}

function generateSourceId(): string {
  return `src-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function useMediaLibraryPresenter(port: MediaLibraryPort = mediaLibraryAdapter) {
  const [sources, setSources] = useState<readonly MediaSource[]>([]);
  const [works, setWorks] = useState<readonly MediaWork[]>([]);
  const [selectedWorkDetail, setSelectedWorkDetail] = useState<MediaWorkDetail | null>(null);
  const [activeTab, setActiveTab] = useState<'library' | 'explorer'>('library');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProviderFilter, setSelectedProviderFilter] = useState<string>('all');
  const [loading, setLoading] = useState(false);
  const [scanningSourceId, setScanningSourceId] = useState<string | null>(null);
  const [error, setError] = useState<string>('');
  const [message, setMessage] = useState<string>('');

  // 添加来源弹窗状态
  const [showAddModal, setShowAddModal] = useState(false);
  const [addForm, setAddForm] = useState<NewSourceFormState>({
    providerId: 'local-folder',
    name: '本地影视',
    endpoint: '',
    rootPath: '',
    username: '',
    password: '',
    token: '',
  });
  const [testingConnection, setTestingConnection] = useState(false);
  const [testResult, setTestResult] = useState<MediaLibraryConnectionCheck | null>(null);

  // 诊断模态框
  const [showDiagnosticsModal, setShowDiagnosticsModal] = useState(false);
  const [diagnosticsData, setDiagnosticsData] = useState<MediaLibraryDiagnosticsSummary | null>(null);

  // 离线缓存与多端同步模态框
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [cacheStats, setCacheStats] = useState<MediaLibraryCacheStats | null>(null);
  const [syncJsonText, setSyncJsonText] = useState('');

  // 兼容性矩阵模态框
  const [showCompatibilityModal, setShowCompatibilityModal] = useState(false);
  const [compatibilityTargets, setCompatibilityTargets] = useState<readonly MediaLibraryCompatibilityTarget[]>([]);

  const loadSources = useCallback(async () => {
    try {
      const list = await port.listSources();
      setSources(list);
      return list;
    } catch {
      return [];
    }
  }, [port]);

  const loadCatalog = useCallback(async (q?: string, _providerId?: string) => {
    setLoading(true);
    try {
      const params: MediaCatalogQuery = {};
      if (q && q.trim()) params.query = q.trim();
      const res = await port.queryCatalog(params);
      setWorks(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载影视库失败');
    } finally {
      setLoading(false);
    }
  }, [port]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const list = await port.listSources();
        if (!active) return;
        setSources(list);
        if (!list || list.length === 0) {
          setActiveTab('explorer');
        }
        const catalog = await port.queryCatalog({});
        if (!active) return;
        setWorks(catalog);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : '加载影视库失败');
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [port]);

  const handleSearch = useCallback((q: string) => {
    setSearchQuery(q);
    void loadCatalog(q, selectedProviderFilter);
  }, [loadCatalog, selectedProviderFilter]);

  const handlePickDirectory = useCallback(async () => {
    try {
      const res = await port.pickDirectory();
      if (!res.canceled && res.directoryPath) {
        setAddForm((prev) => ({
          ...prev,
          rootPath: res.directoryPath!,
          endpoint: res.directoryPath!,
        }));
      }
    } catch {
      // 容错
    }
  }, [port]);

  const handleTestConnection = useCallback(async () => {
    setTestingConnection(true);
    setTestResult(null);
    try {
      const config: MediaLibraryConnectionConfig = {
        id: generateSourceId(),
        providerId: addForm.providerId,
        kind: addForm.providerId === 'local-folder'
          ? 'local'
          : addForm.providerId === 'network-share'
            ? 'network-share'
            : addForm.providerId === 'webdav'
              ? 'webdav'
              : addForm.providerId === 'ali-drive'
                ? 'cloud-drive'
                : 'media-server',
        name: addForm.name,
        endpoint: addForm.endpoint,
        rootPath: addForm.rootPath,
        options: {
          username: addForm.username || '',
          password: addForm.password || '',
          token: addForm.token || '',
        },
      };

      const res = await port.testSource(config);
      setTestResult(res);
    } catch (err) {
      setTestResult({
        connected: false,
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTestingConnection(false);
    }
  }, [addForm, port]);

  const handleScanSource = useCallback(async (source: MediaSource) => {
    setScanningSourceId(source.id);
    setMessage(`正在扫描「${source.name}」...`);
    try {
      const config: MediaLibraryConnectionConfig = {
        id: source.id,
        providerId: source.providerId,
        kind: source.kind,
        name: source.name,
        endpoint: source.endpoint,
        rootPath: source.rootPath,
      };

      const res = await port.startScan(config);
      setMessage(`「${source.name}」扫描完成：新增 ${res.addedItems} 项，共计 ${res.totalItems} 项`);
      await loadSources();
      await loadCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : '扫描失败');
    } finally {
      setScanningSourceId(null);
    }
  }, [loadCatalog, loadSources, port]);

  const handleSaveSource = useCallback(async () => {
    try {
      const sourceId = generateSourceId();
      const source: MediaSource = {
        id: sourceId,
        providerId: addForm.providerId,
        kind: addForm.providerId === 'local-folder'
          ? 'local'
          : addForm.providerId === 'network-share'
            ? 'network-share'
            : addForm.providerId === 'webdav'
              ? 'webdav'
              : addForm.providerId === 'ali-drive'
                ? 'cloud-drive'
                : 'media-server',
        name: addForm.name || '未命名来源',
        endpoint: addForm.endpoint,
        rootPath: addForm.rootPath,
        state: testResult?.connected ? 'connected' : 'not-tested',
        capabilities: ['browse', 'stream'],
      };

      await port.saveSource(source);
      setShowAddModal(false);
      setMessage(`已添加媒体来源「${source.name}」`);
      const updated = await loadSources();

      // 保存后自动触发首次扫描
      void handleScanSource(source);
      if (updated.length > 0) {
        setActiveTab('library');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存媒体来源失败');
    }
  }, [addForm, handleScanSource, loadSources, port, testResult]);

  const handleRemoveSource = useCallback(async (sourceId: string) => {
    try {
      await port.removeSource(sourceId, true);
      setMessage('媒体来源及本地索引已移除');
      await loadSources();
      await loadCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : '移除失败');
    }
  }, [loadCatalog, loadSources, port]);

  const handleOpenWorkDetail = useCallback(async (workId: string) => {
    try {
      const detail = await port.getWorkDetail(workId);
      setSelectedWorkDetail(detail);
    } catch {
      // 容错
    }
  }, [port]);

  const handleCloseWorkDetail = useCallback(() => {
    setSelectedWorkDetail(null);
  }, []);

  const handleOpenDiagnostics = useCallback(async () => {
    try {
      const data = await port.getDiagnostics();
      setDiagnosticsData(data);
      setShowDiagnosticsModal(true);
    } catch {
      setError('获取播放诊断数据失败');
    }
  }, [port]);

  const handleOpenSync = useCallback(async () => {
    try {
      const stats = await port.getCacheStats();
      setCacheStats(stats);
      setShowSyncModal(true);
    } catch {
      setShowSyncModal(true);
    }
  }, [port]);

  const handleClearCache = useCallback(async () => {
    try {
      const res = await port.clearCache();
      setMessage(`离线缓存已清理，释放 ${(res.freedBytes / (1024 * 1024)).toFixed(1)} MB 空间`);
      const stats = await port.getCacheStats();
      setCacheStats(stats);
    } catch {
      setError('清理缓存失败');
    }
  }, [port]);

  const handleExportSync = useCallback(async () => {
    try {
      const exp = await port.exportSync();
      setSyncJsonText(exp.json);
      setMessage('已生成跨设备同步数据包');
    } catch {
      setError('导出同步数据包失败');
    }
  }, [port]);

  const handleImportSync = useCallback(async (json: string) => {
    try {
      const res = await port.importSync(json);
      if (res.ok) {
        setMessage(`同步包恢复成功，已合并 ${res.mergedProgressCount} 条进度记录`);
      } else {
        setError('同步包解析或合并失败');
      }
    } catch {
      setError('导入失败：数据格式不符合规范');
    }
  }, [port]);

  const handleOpenCompatibility = useCallback(async () => {
    try {
      const targets = await port.getCompatibilityMatrix();
      setCompatibilityTargets(targets);
      setShowCompatibilityModal(true);
    } catch {
      setShowCompatibilityModal(true);
    }
  }, [port]);

  return {
    sources,
    works,
    selectedWorkDetail,
    activeTab,
    searchQuery,
    selectedProviderFilter,
    loading,
    scanningSourceId,
    error,
    message,
    showAddModal,
    addForm,
    testingConnection,
    testResult,
    showDiagnosticsModal,
    diagnosticsData,
    showSyncModal,
    cacheStats,
    syncJsonText,
    showCompatibilityModal,
    compatibilityTargets,
    setActiveTab,
    setSelectedProviderFilter,
    setShowAddModal,
    setAddForm,
    setShowDiagnosticsModal,
    setShowSyncModal,
    setSyncJsonText,
    setShowCompatibilityModal,
    handleSearch,
    handlePickDirectory,
    handleTestConnection,
    handleSaveSource,
    handleScanSource,
    handleRemoveSource,
    handleOpenWorkDetail,
    handleCloseWorkDetail,
    handleOpenDiagnostics,
    handleOpenSync,
    handleClearCache,
    handleExportSync,
    handleImportSync,
    handleOpenCompatibility,
    clearError: () => setError(''),
    clearMessage: () => setMessage(''),
  };
}
