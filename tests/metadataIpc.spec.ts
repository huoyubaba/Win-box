import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IpcMainInvokeEvent } from 'electron';
import type { Logger, PersonProfile, MediaCollection } from '../src/shared/types';
import { IPC } from '../src/shared/ipc-channels';

type Handler = (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown;
const handlers = vi.hoisted(() => new Map<string, Handler>());

vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) },
}));

import { registerMetadataIpc, type MetadataIpcPort } from '../src/main/ipc/metadataIpc';

const logger = { i: vi.fn(), w: vi.fn(), e: vi.fn(), d: vi.fn() } as unknown as Logger;
const ipcEvent = { sender: {} } as IpcMainInvokeEvent;
const invoke = async (channel: string, ...args: unknown[]) => handlers.get(channel)!(ipcEvent, ...args);

describe('metadataIpc', () => {
  beforeEach(() => {
    handlers.clear();
    vi.clearAllMocks();
  });

  it('delegates personDetail and collection to port with validation', async () => {
    const mockProfile: PersonProfile = {
      id: 12345,
      name: '张若昀',
      credits: [],
    };
    const mockCollection: MediaCollection = {
      id: 888,
      name: '庆余年系列',
      parts: [],
    };

    const port: MetadataIpcPort = {
      search: vi.fn(),
      extras: vi.fn(),
      personDetail: vi.fn().mockResolvedValue(mockProfile),
      collection: vi.fn().mockResolvedValue(mockCollection),
      discover: vi.fn(),
      boardPage: vi.fn(),
      movieHot: vi.fn(),
      discoverImages: vi.fn(),
      genres: vi.fn(),
      genrePage: vi.fn(),
      discoverQuery: vi.fn(),
      exploreVocabulary: vi.fn(),
      getSettings: vi.fn(),
      setSettings: vi.fn(),
      suggest: vi.fn(),
      images: vi.fn(),
    };

    registerMetadataIpc(port, logger);

    // Valid personDetail call
    const res1 = await invoke(IPC.META_PERSON_DETAIL, 12345, 'tmdb');
    expect(res1).toMatchObject({ ok: true, data: mockProfile });
    expect(port.personDetail).toHaveBeenCalledWith(12345, 'tmdb');

    // Valid collection call
    const res2 = await invoke(IPC.META_COLLECTION, 888);
    expect(res2).toMatchObject({ ok: true, data: mockCollection });
    expect(port.collection).toHaveBeenCalledWith(888);

    // Invalid personId call
    const res3 = await invoke(IPC.META_PERSON_DETAIL, null);
    expect(res3).toMatchObject({ ok: false, error: { message: '影人参数无效' } });
  });
});
