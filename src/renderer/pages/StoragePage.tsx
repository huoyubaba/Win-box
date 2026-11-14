import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { storageBrowserAdapter } from '../features/storage/adapters/storageBrowserAdapter';
import { useStorageBrowserPresenter } from '../features/storage/useStorageBrowserPresenter';
import { useMediaLibraryPresenter } from '../features/mediaLibrary/useMediaLibraryPresenter';
import { StoragePageView } from './StoragePageView';
import { standalonePlayerHandoffAdapter } from '../features/playback/adapters/standalonePlayerHandoffAdapter';
import { mediaLibraryAdapter } from '../features/mediaLibrary/adapters/mediaLibraryAdapter';

export default function StoragePage() {
  const navigate = useNavigate();
  const davPresenter = useStorageBrowserPresenter(useMemo(() => storageBrowserAdapter, []));
  const mediaPresenter = useMediaLibraryPresenter();
  const [handoffMessage, setHandoffMessage] = useState('');

  const openInStandalonePlayer = async (url?: string, title?: string) => {
    const targetUrl = url || davPresenter.playUrl;
    const targetTitle = title || davPresenter.playName;
    if (!targetUrl) return;
    setHandoffMessage('正在打开独立播放器…');
    try {
      await standalonePlayerHandoffAdapter.open({
        url: targetUrl,
        title: targetTitle,
        playbackKind: 'storage',
        sourceName: davPresenter.currentServer?.name || '媒体库',
      });
      setHandoffMessage('已在独立播放器窗口打开');
    } catch (error) {
      setHandoffMessage(error instanceof Error ? `打开失败：${error.message}` : '打开独立播放器失败');
    }
  };

  const handlePlayWork = async (sourceId: string, itemId: string, title: string) => {
    try {
      const source = mediaPresenter.sources.find((s) => s.id === sourceId);
      if (!source) return;
      const res = await mediaLibraryAdapter.resolvePlayback(
        {
          id: source.id,
          providerId: source.providerId,
          kind: source.kind,
          name: source.name,
          endpoint: source.endpoint,
          rootPath: source.rootPath,
        },
        { sourceId, itemId },
      );
      if (res?.url) {
        await openInStandalonePlayer(res.url, title);
      }
    } catch {
      // 容错
    }
  };

  return (
    <StoragePageView
      activeTab={mediaPresenter.activeTab}
      onTabChange={mediaPresenter.setActiveTab}

      sources={mediaPresenter.sources}
      works={mediaPresenter.works}
      selectedWorkDetail={mediaPresenter.selectedWorkDetail}
      searchQuery={mediaPresenter.searchQuery}
      loading={mediaPresenter.loading}
      scanningSourceId={mediaPresenter.scanningSourceId}
      error={mediaPresenter.error || davPresenter.error}
      message={mediaPresenter.message || davPresenter.message}
      showAddModal={mediaPresenter.showAddModal}
      addForm={mediaPresenter.addForm}
      testingConnection={mediaPresenter.testingConnection}
      testResult={mediaPresenter.testResult}

      showDiagnosticsModal={mediaPresenter.showDiagnosticsModal}
      diagnosticsData={mediaPresenter.diagnosticsData}
      onOpenDiagnostics={() => { void mediaPresenter.handleOpenDiagnostics(); }}
      onCloseDiagnostics={() => mediaPresenter.setShowDiagnosticsModal(false)}

      showSyncModal={mediaPresenter.showSyncModal}
      cacheStats={mediaPresenter.cacheStats}
      syncJsonText={mediaPresenter.syncJsonText}
      onOpenSync={() => { void mediaPresenter.handleOpenSync(); }}
      onCloseSync={() => mediaPresenter.setShowSyncModal(false)}
      onClearCache={() => { void mediaPresenter.handleClearCache(); }}
      onExportSync={() => { void mediaPresenter.handleExportSync(); }}
      onImportSync={(json) => { void mediaPresenter.handleImportSync(json); }}
      onSyncJsonTextChange={mediaPresenter.setSyncJsonText}

      showCompatibilityModal={mediaPresenter.showCompatibilityModal}
      compatibilityTargets={mediaPresenter.compatibilityTargets}
      onOpenCompatibility={() => { void mediaPresenter.handleOpenCompatibility(); }}
      onCloseCompatibility={() => mediaPresenter.setShowCompatibilityModal(false)}

      onSearch={mediaPresenter.handleSearch}
      onOpenAddModal={() => mediaPresenter.setShowAddModal(true)}
      onCloseAddModal={() => mediaPresenter.setShowAddModal(false)}
      onFormChange={(patch) => mediaPresenter.setAddForm((prev) => ({ ...prev, ...patch }))}
      onPickDirectory={() => { void mediaPresenter.handlePickDirectory(); }}
      onTestConnection={() => { void mediaPresenter.handleTestConnection(); }}
      onSaveSource={() => { void mediaPresenter.handleSaveSource(); }}
      onScanSource={(source) => { void mediaPresenter.handleScanSource(source); }}
      onRemoveSource={(sourceId) => { void mediaPresenter.handleRemoveSource(sourceId); }}
      onOpenWorkDetail={(workId) => { void mediaPresenter.handleOpenWorkDetail(workId); }}
      onCloseWorkDetail={mediaPresenter.handleCloseWorkDetail}
      onPlayWork={(sourceId, itemId, title) => { void handlePlayWork(sourceId, itemId, title); }}

      servers={davPresenter.servers}
      serverId={davPresenter.serverId}
      currentServer={davPresenter.currentServer}
      path={davPresenter.path}
      entries={davPresenter.entries}
      busy={davPresenter.busy}
      playUrl={davPresenter.playUrl}
      playName={davPresenter.playName}
      handoffMessage={handoffMessage}
      breadcrumbs={davPresenter.breadcrumbs}
      onManage={() => navigate('/config?section=storage')}
      onSelectServer={davPresenter.selectServer}
      onRefresh={davPresenter.refresh}
      onBrowse={davPresenter.goToPath}
      onGoToParent={davPresenter.goToParent}
      onOpenEntry={(entry) => { void davPresenter.openEntry(entry); }}
      onOpenStandalonePlayer={() => { void openInStandalonePlayer(); }}
    />
  );
}
