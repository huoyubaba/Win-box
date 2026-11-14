export interface UserProfile {
  id: string;
  name: string;
  avatar?: string;
  isKidsMode: boolean;
  createdAt: number;
}

export interface UserProfileStorePort {
  loadProfiles(): Promise<UserProfile[]>;
  saveProfiles(profiles: UserProfile[]): Promise<void>;
  getActiveProfileId(): Promise<string>;
  setActiveProfileId(id: string): Promise<void>;
}

export class UserProfileRepository {
  private profiles = new Map<string, UserProfile>();
  private activeProfileId = 'default';

  constructor(private readonly store?: UserProfileStorePort) {
    // 默认内置主档案
    const defaultProfile: UserProfile = {
      id: 'default',
      name: '默认用户',
      isKidsMode: false,
      createdAt: Date.now(),
    };
    this.profiles.set(defaultProfile.id, defaultProfile);
  }

  async initialize(): Promise<void> {
    if (this.store) {
      const list = await this.store.loadProfiles();
      if (list && list.length > 0) {
        this.profiles.clear();
        for (const p of list) this.profiles.set(p.id, p);
      }
      const active = await this.store.getActiveProfileId();
      if (active && this.profiles.has(active)) {
        this.activeProfileId = active;
      }
    }
  }

  listProfiles(): readonly UserProfile[] {
    return [...this.profiles.values()];
  }

  getActiveProfile(): UserProfile {
    return this.profiles.get(this.activeProfileId) || {
      id: 'default',
      name: '默认用户',
      isKidsMode: false,
      createdAt: Date.now(),
    };
  }

  async setActiveProfile(id: string): Promise<UserProfile> {
    const profile = this.profiles.get(id);
    if (!profile) {
      throw new Error(`用户档案不存在: ${id}`);
    }
    this.activeProfileId = id;
    if (this.store) {
      await this.store.setActiveProfileId(id);
    }
    return profile;
  }

  async createProfile(name: string, isKidsMode = false): Promise<UserProfile> {
    const id = `profile-${Date.now()}`;
    const profile: UserProfile = {
      id,
      name,
      isKidsMode,
      createdAt: Date.now(),
    };
    this.profiles.set(id, profile);
    if (this.store) {
      await this.store.saveProfiles([...this.profiles.values()]);
    }
    return profile;
  }

  async deleteProfile(id: string): Promise<void> {
    if (id === 'default') {
      throw new Error('默认用户档案不可删除');
    }
    this.profiles.delete(id);
    if (this.activeProfileId === id) {
      this.activeProfileId = 'default';
      if (this.store) {
        await this.store.setActiveProfileId('default');
      }
    }
    if (this.store) {
      await this.store.saveProfiles([...this.profiles.values()]);
    }
  }

  /**
   * 生成该档案隔离的存储键前缀
   */
  getStorageNamespace(dataType: 'history' | 'favorites' | 'prefs' | 'vault'): string {
    return `user:${this.activeProfileId}:${dataType}`;
  }
}
