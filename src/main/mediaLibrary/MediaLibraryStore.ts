import type { JsonStore } from '../store/JsonStore';
import type {
  MediaLibraryItem,
  MediaLibraryPage,
  MediaSource,
} from '../../shared/mediaLibrary';

const SOURCES_KEY = 'media-sources';
const ITEMS_PREFIX = 'media-items-';

export class MediaLibraryStore {
  constructor(private readonly store: JsonStore) {}

  getSources(): readonly MediaSource[] {
    const raw = this.store.getObject<MediaSource[] | null>(SOURCES_KEY, null);
    return Array.isArray(raw) ? raw : [];
  }

  getSource(id: string): MediaSource | null {
    return this.getSources().find((s) => s.id === id) ?? null;
  }

  saveSource(source: MediaSource): MediaSource {
    const sources = [...this.getSources()];
    const index = sources.findIndex((s) => s.id === source.id);
    if (index >= 0) {
      sources[index] = source;
    } else {
      sources.push(source);
    }
    this.store.setObjectStrict(SOURCES_KEY, sources);
    return source;
  }

  removeSource(id: string, options: { deleteIndex: boolean } = { deleteIndex: true }): void {
    const sources = this.getSources().filter((s) => s.id !== id);
    this.store.setObjectStrict(SOURCES_KEY, sources);
    if (options.deleteIndex) {
      this.store.delete(`${ITEMS_PREFIX}${id}`);
    }
  }

  markOffline(id: string, errorMessage?: string): void {
    const source = this.getSource(id);
    if (!source) return;
    this.saveSource({
      ...source,
      state: 'offline',
      errorMessage: errorMessage || '来源当前不可达（已离线）',
      lastCheckedAt: Date.now(),
    });
  }

  saveItems(sourceId: string, items: readonly MediaLibraryItem[]): void {
    const key = `${ITEMS_PREFIX}${sourceId}`;
    const existing = this.getItems(sourceId);
    const itemMap = new Map<string, MediaLibraryItem>();

    for (const item of existing) {
      itemMap.set(item.ref.itemId, item);
    }
    for (const item of items) {
      itemMap.set(item.ref.itemId, item);
    }

    const merged = Array.from(itemMap.values());
    this.store.setObjectStrict(key, merged);

    // Update item count on source
    const source = this.getSource(sourceId);
    if (source) {
      this.saveSource({
        ...source,
        itemCount: merged.length,
        lastScannedAt: Date.now(),
      });
    }
  }

  getItems(sourceId: string): readonly MediaLibraryItem[] {
    const key = `${ITEMS_PREFIX}${sourceId}`;
    const raw = this.store.getObject<MediaLibraryItem[] | null>(key, null);
    return Array.isArray(raw) ? raw : [];
  }

  listItems(
    sourceId: string,
    options: { libraryId?: string; cursor?: string; pageSize?: number } = {},
  ): MediaLibraryPage<MediaLibraryItem> {
    const all = this.getItems(sourceId);
    const filtered = options.libraryId
      ? all.filter((i) => i.libraryId === options.libraryId)
      : all;

    const pageSize = options.pageSize || 50;
    const startIndex = options.cursor ? parseInt(options.cursor, 10) || 0 : 0;
    const pageItems = filtered.slice(startIndex, startIndex + pageSize);
    const nextIndex = startIndex + pageSize;

    return {
      items: pageItems,
      nextCursor: nextIndex < filtered.length ? String(nextIndex) : undefined,
      complete: nextIndex >= filtered.length,
    };
  }
}
