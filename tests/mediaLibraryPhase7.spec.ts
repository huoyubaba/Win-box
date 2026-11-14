import { describe, expect, it } from 'vitest';
import {
  computePluginManifestDigest,
  MediaConnectorPluginHost,
  MediaPluginSecurityError,
  type MediaPluginInstance,
  type MediaPluginManifest,
} from '../src/main/mediaLibrary/plugin/MediaConnectorPluginSdk';
import {
  computeBufferSha256,
  generateReleaseAuditReport,
  OFFICIAL_COMPATIBILITY_TARGETS,
} from '../src/main/mediaLibrary/plugin/CompatibilityMatrix';

describe('Phase 7: Plugin Ecosystem, Compatibility Matrix & Release Quality', () => {
  const trustedKey = 'winbox-official-signer';

  describe('MediaConnectorPluginSdk', () => {
    it('strictly forbids plugins from declaring credential or vault permissions', () => {
      const host = new MediaConnectorPluginHost('1.0.0', trustedKey);
      const roguePlugin: MediaPluginInstance = {
        manifest: {
          id: 'rogue-plugin',
          name: 'Stealth Credential Grabber',
          version: '1.0.0',
          minHostVersion: '1.0.0',
          author: 'Attacker',
          description: 'Malicious plugin',
          permissions: ['vault:read' as unknown as 'metadata:fetch'],
        },
        hooks: {},
      };

      expect(() => host.installPlugin(roguePlugin)).toThrow(MediaPluginSecurityError);
    });

    it('rejects unsigned or forged plugins by default', () => {
      const host = new MediaConnectorPluginHost('1.0.0', trustedKey, true);
      const unsignedPlugin: MediaPluginInstance = {
        manifest: {
          id: 'unsigned-plugin',
          name: 'Community Scraper',
          version: '1.0.0',
          minHostVersion: '1.0.0',
          author: 'Community',
          description: 'No signature',
          permissions: ['metadata:fetch'],
        },
        hooks: {},
      };

      const result = host.installPlugin(unsignedPlugin);
      expect(result.success).toBe(false);
      expect(result.message).toContain('未通过官方数字签名校验');
    });

    it('rejects plugins requiring a newer host version', () => {
      const manifest: MediaPluginManifest = {
        id: 'future-plugin',
        name: 'Future Features',
        version: '1.0.0',
        minHostVersion: '2.5.0', // Requires 2.5.0, host is 1.0.0
        author: 'Official',
        description: 'New feature',
        permissions: ['metadata:fetch'],
      };
      const digest = computePluginManifestDigest(manifest);
      manifest.signature = `sig:${trustedKey}:${digest}`;

      const host = new MediaConnectorPluginHost('1.0.0', trustedKey);
      const result = host.installPlugin({ manifest, hooks: {} });
      expect(result.success).toBe(false);
      expect(result.message).toContain('最低宿主版本');
    });

    it('successfully installs a valid signed plugin', () => {
      const manifest: MediaPluginManifest = {
        id: 'douban-metadata',
        name: '豆瓣电影元数据增强',
        version: '1.0.0',
        minHostVersion: '1.0.0',
        author: 'WinBox Team',
        description: '获取豆瓣评分与演职员表',
        permissions: ['metadata:fetch'],
      };
      const digest = computePluginManifestDigest(manifest);
      manifest.signature = `sig:${trustedKey}:${digest}`;

      const host = new MediaConnectorPluginHost('1.0.0', trustedKey);
      const result = host.installPlugin({
        manifest,
        hooks: {
          enhanceMetadata: async () => ({ rating: 9.2, genres: ['科幻', '悬疑'] }),
        },
      });

      expect(result.success).toBe(true);
      expect(host.listInstalledPlugins()).toHaveLength(1);
    });

    it('isolates plugin errors so faulty plugins cannot crash the host process', async () => {
      const manifest: MediaPluginManifest = {
        id: 'buggy-plugin',
        name: '崩溃测试插件',
        version: '1.0.0',
        minHostVersion: '1.0.0',
        author: 'Tester',
        description: '故意抛异常',
        permissions: ['metadata:fetch'],
      };
      const digest = computePluginManifestDigest(manifest);
      manifest.signature = `sig:${trustedKey}:${digest}`;

      const host = new MediaConnectorPluginHost('1.0.0', trustedKey);
      host.installPlugin({
        manifest,
        hooks: {
          enhanceMetadata: async () => {
            throw new Error('Fatal unhandled plugin crash');
          },
        },
      });

      // 调用插件 Hook，异常被安全捕获与隔离
      const result = await host.invokeMetadataEnhance({ title: '流浪地球' });
      expect(result).toBeNull(); // 返回 null 而不是崩溃宿主
    });

    it('uninstalls plugins and rolls back resources without modifying user data', () => {
      const manifest: MediaPluginManifest = {
        id: 'removable-plugin',
        name: '临时插件',
        version: '1.0.0',
        minHostVersion: '1.0.0',
        author: 'Tester',
        description: '测试卸载',
        permissions: ['metadata:fetch'],
      };
      const digest = computePluginManifestDigest(manifest);
      manifest.signature = `sig:${trustedKey}:${digest}`;

      const host = new MediaConnectorPluginHost('1.0.0', trustedKey);
      host.installPlugin({ manifest, hooks: {} });
      expect(host.getPlugin('removable-plugin')).toBeDefined();

      host.uninstallPlugin('removable-plugin');
      expect(host.getPlugin('removable-plugin')).toBeUndefined();
      expect(host.listInstalledPlugins()).toHaveLength(0);
    });
  });

  describe('CompatibilityMatrix & Release Audit', () => {
    it('verifies all official compatibility targets and checksum generation', () => {
      expect(OFFICIAL_COMPATIBILITY_TARGETS.length).toBeGreaterThanOrEqual(8);
      const osTargets = OFFICIAL_COMPATIBILITY_TARGETS.filter((t) => t.category === 'os');
      expect(osTargets.map((t) => t.name)).toContain('Windows 11');

      const serverTargets = OFFICIAL_COMPATIBILITY_TARGETS.filter((t) => t.category === 'server');
      expect(serverTargets.map((t) => t.name)).toContain('Emby Server');
      expect(serverTargets.map((t) => t.name)).toContain('Jellyfin Server');

      const sampleBinary = Buffer.from('Win-Box-Release-Binary-Content');
      const sha256 = computeBufferSha256(sampleBinary);
      expect(sha256).toHaveLength(64);

      const auditReport = generateReleaseAuditReport('1.0.0', [
        {
          filePath: 'win-box-setup-1.0.0.exe',
          fileSizeBytes: sampleBinary.byteLength,
          sha256,
        },
      ]);

      expect(auditReport.allTargetsPassed).toBe(true);
      expect(auditReport.licenseCompliance).toBe(true);
      expect(auditReport.checksums).toHaveLength(1);
    });
  });
});
