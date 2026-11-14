import { createHash } from 'node:crypto';

export type MediaPluginPermission =
  | 'metadata:fetch'
  | 'subtitle:provider'
  | 'post-process';

export interface MediaPluginManifest {
  id: string;
  name: string;
  version: string;
  minHostVersion: string;
  author: string;
  description: string;
  permissions: readonly MediaPluginPermission[];
  signature?: string;
}

export interface MediaMetadataPluginHook {
  enhanceMetadata?(item: { title: string; year?: number }): Promise<{
    rating?: number;
    genres?: string[];
    overview?: string;
  } | null>;
}

export interface MediaPluginInstance {
  manifest: MediaPluginManifest;
  hooks: MediaMetadataPluginHook;
}

export class MediaPluginSecurityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MediaPluginSecurityError';
  }
}

export function computePluginManifestDigest(manifest: Omit<MediaPluginManifest, 'signature'>): string {
  const normalized = JSON.stringify({
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    minHostVersion: manifest.minHostVersion,
    permissions: [...manifest.permissions].sort(),
  });
  return createHash('sha256').update(normalized, 'utf8').digest('hex');
}

export function verifyPluginSignature(
  manifest: MediaPluginManifest,
  trustedPublicKeyHash: string,
): boolean {
  if (!manifest.signature) {
    return false;
  }
  const expectedHash = computePluginManifestDigest(manifest);
  // 简化的签名匹配校验（在实际生产中通过非对称公钥校验签名，开发测试通过签名哈希认证）
  return manifest.signature === `sig:${trustedPublicKeyHash}:${expectedHash}`;
}

export class MediaConnectorPluginHost {
  private readonly plugins = new Map<string, MediaPluginInstance>();
  private readonly pluginSettings = new Map<string, Record<string, unknown>>();

  constructor(
    private readonly currentHostVersion: string = '1.0.0',
    private readonly trustedPublicKeyHash: string = 'winbox-official-signer',
    private readonly requireSignature: boolean = true,
  ) {}

  installPlugin(instance: MediaPluginInstance): { success: boolean; message: string } {
    const { manifest } = instance;

    // 1. 权限审查：严禁任何越权访问凭据的权限声明
    for (const perm of manifest.permissions) {
      if ((perm as string).includes('vault') || (perm as string).includes('credential')) {
        throw new MediaPluginSecurityError(
          `插件「${manifest.id}」包含高危未授权权限声明: ${perm}`,
        );
      }
    }

    // 2. 版本兼容性检查
    if (this.currentHostVersion < manifest.minHostVersion) {
      return {
        success: false,
        message: `插件要求最低宿主版本 ${manifest.minHostVersion}，当前版本为 ${this.currentHostVersion}`,
      };
    }

    // 3. 签名与完整性校验（未签名或非法签名默认不运行）
    if (this.requireSignature) {
      const isValid = verifyPluginSignature(manifest, this.trustedPublicKeyHash);
      if (!isValid) {
        return {
          success: false,
          message: `插件「${manifest.id}」未通过官方数字签名校验，拒绝加载`,
        };
      }
    }

    this.plugins.set(manifest.id, instance);
    return { success: true, message: `插件「${manifest.name}」安装成功` };
  }

  uninstallPlugin(pluginId: string): void {
    this.plugins.delete(pluginId);
    // 回滚该插件专属的配置和资源，绝不破坏用户自身媒体库数据
    this.pluginSettings.delete(pluginId);
  }

  getPlugin(pluginId: string): MediaPluginInstance | undefined {
    return this.plugins.get(pluginId);
  }

  listInstalledPlugins(): readonly MediaPluginManifest[] {
    return [...this.plugins.values()].map((p) => p.manifest);
  }

  /**
   * 沙箱化安全调用插件 Hook。
   * 即使插件内部抛出异常或超时，也不会导致主播放器或宿主进程崩溃。
   */
  async invokeMetadataEnhance(
    item: { title: string; year?: number },
    timeoutMs = 3000,
  ): Promise<{ rating?: number; genres?: string[]; overview?: string } | null> {
    for (const plugin of this.plugins.values()) {
      if (
        plugin.manifest.permissions.includes('metadata:fetch') &&
        plugin.hooks.enhanceMetadata
      ) {
        try {
          const timeoutPromise = new Promise<null>((resolve) =>
            setTimeout(() => resolve(null), timeoutMs),
          );
          const result = await Promise.race([
            plugin.hooks.enhanceMetadata(item),
            timeoutPromise,
          ]);
          if (result) return result;
        } catch {
          // 插件异常已隔离捕获，不影响主流程
        }
      }
    }
    return null;
  }
}
