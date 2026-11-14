// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { StoragePageView, type StoragePageViewProps } from '../src/renderer/pages/StoragePageView';
import type { MediaSource, MediaWork } from '../src/shared/mediaLibrary';

afterEach(() => {
  cleanup();
});

function mockProps(overrides: Partial<StoragePageViewProps> = {}): StoragePageViewProps {
  return {
    activeTab: 'library',
    onTabChange: vi.fn(),
    error: '',
    message: '',
    sources: [],
    works: [],
    selectedWorkDetail: null,
    searchQuery: '',
    loading: false,
    scanningSourceId: null,
    showAddModal: false,
    addForm: {
      providerId: 'local-folder',
      name: '',
      endpoint: '',
      rootPath: '',
      username: '',
      password: '',
      token: '',
    },
    testingConnection: false,
    testResult: null,
    showDiagnosticsModal: false,
    diagnosticsData: null,
    onOpenDiagnostics: vi.fn(),
    onCloseDiagnostics: vi.fn(),
    showSyncModal: false,
    cacheStats: null,
    syncJsonText: '',
    onOpenSync: vi.fn(),
    onCloseSync: vi.fn(),
    onClearCache: vi.fn(),
    onExportSync: vi.fn(),
    onImportSync: vi.fn(),
    onSyncJsonTextChange: vi.fn(),
    showCompatibilityModal: false,
    compatibilityTargets: [],
    onOpenCompatibility: vi.fn(),
    onCloseCompatibility: vi.fn(),
    onSearch: vi.fn(),
    onOpenAddModal: vi.fn(),
    onCloseAddModal: vi.fn(),
    onFormChange: vi.fn(),
    onPickDirectory: vi.fn(),
    onTestConnection: vi.fn(),
    onSaveSource: vi.fn(),
    onScanSource: vi.fn(),
    onRemoveSource: vi.fn(),
    onOpenWorkDetail: vi.fn(),
    onCloseWorkDetail: vi.fn(),
    onPlayWork: vi.fn(),
    servers: [],
    serverId: '',
    path: '/',
    entries: [],
    busy: false,
    playUrl: '',
    playName: '',
    handoffMessage: '',
    breadcrumbs: [],
    onManage: vi.fn(),
    onSelectServer: vi.fn(),
    onRefresh: vi.fn(),
    onBrowse: vi.fn(),
    onGoToParent: vi.fn(),
    onOpenEntry: vi.fn(),
    onOpenStandalonePlayer: vi.fn(),
    ...overrides,
  };
}

describe('StoragePageView Component Architecture', () => {
  it('renders tab switcher and switches tabs when clicked', () => {
    const props = mockProps();
    render(<StoragePageView {...props} />);

    expect(screen.getByText(/统一媒体库与存储/)).toBeDefined();
    const explorerTab = screen.getByText('文件目录浏览');
    fireEvent.click(explorerTab);

    expect(props.onTabChange).toHaveBeenCalledWith('explorer');
  });

  it('renders MediaLibraryPageView when activeTab is library', () => {
    const works: MediaWork[] = [
      {
        id: 'work-1',
        title: '星际穿越',
        kind: 'movie',
        year: 2014,
        genres: ['科幻', '冒险'],
        rating: 9.3,
      },
    ];
    const sources: MediaSource[] = [
      {
        id: 'src-1',
        providerId: 'local-folder',
        kind: 'local',
        name: '本地电影库',
        endpoint: '',
        rootPath: '/media/movies',
        state: 'connected',
        capabilities: ['browse', 'stream'],
        itemCount: 42,
        lastScannedAt: Date.now(),
      },
    ];
    const props = mockProps({ activeTab: 'library', works, sources });
    render(<StoragePageView {...props} />);

    expect(screen.getByText('星际穿越')).toBeDefined();
    expect(screen.getByText('本地电影库')).toBeDefined();
    expect(screen.getByText('★ 9.3')).toBeDefined();

    const searchInput = screen.getByPlaceholderText(/搜索库中影片/);
    fireEvent.change(searchInput, { target: { value: '星际' } });
    expect(props.onSearch).toHaveBeenCalledWith('星际');
  });

  it('renders WebDavExplorerPageView when activeTab is explorer', () => {
    const servers = [{ id: 'srv-1', name: '家庭 NAS', url: 'http://192.168.1.100:5005', username: 'admin', password: '' }];
    const entries = [
      { name: 'Movies', path: '/Movies', url: 'http://192.168.1.100:5005/Movies', isDir: true, size: 0, mtime: '2026-01-01T00:00:00Z' },
      { name: 'test.mp4', path: '/test.mp4', url: 'http://192.168.1.100:5005/test.mp4', isDir: false, size: 1048576, mtime: '2026-01-01T00:00:00Z' },
    ];
    const props = mockProps({
      activeTab: 'explorer',
      servers,
      serverId: 'srv-1',
      currentServer: servers[0],
      entries,
    });
    render(<StoragePageView {...props} />);

    expect(screen.getByText('Movies')).toBeDefined();
    expect(screen.getByText('test.mp4')).toBeDefined();
    expect(screen.getByText('1.0 MB')).toBeDefined();

    const movieFolder = screen.getByRole('button', { name: /打开文件夹 Movies/ });
    fireEvent.click(movieFolder);
    expect(props.onOpenEntry).toHaveBeenCalledWith(entries[0]);
  });
});
