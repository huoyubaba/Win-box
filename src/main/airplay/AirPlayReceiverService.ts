// src/main/airplay/AirPlayReceiverService.ts — AirPlay 原生投屏接收端服务
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import { createSocket, type Socket } from 'node:dgram';
import { networkInterfaces, hostname } from 'node:os';
import type { Logger } from '../../shared/types';
import type { DlnaDmrCallbacks } from '../dlna/dmr/DlnaDmrService';
import {
  AIRPLAY_DEFAULT_PORT,
  AIRPLAY_FEATURES,
  AIRPLAY_MODEL,
  AIRPLAY_SERVER_VERSION,
  MDNS_MULTICAST_ADDR,
  MDNS_PORT,
  buildAirPlayPlaybackInfoXml,
  buildAirPlayServerInfoXml,
  buildDnsSdPacket,
  formatAirPlayScrubResponse,
  formatMacAddress,
  parseAirPlayPlayBody,
} from './airplayProtocol';

export interface AirPlayReceiverOptions {
  friendlyName?: string;
  port?: number;
  logger: Logger;
  callbacks?: DlnaDmrCallbacks;
}

export class AirPlayReceiverService {
  readonly friendlyName: string;
  readonly port: number;
  readonly deviceId: string;
  private logger: Logger;
  private callbacks?: DlnaDmrCallbacks;

  private server: http.Server | null = null;
  private mdnsSocket: Socket | null = null;
  private announceTimer: NodeJS.Timeout | null = null;

  // 播放状态镜像（供 iOS 轮询与控制中心展示）
  private playbackDuration = 0;
  private playbackPosition = 0;
  private isPaused = true;
  private isLoaded = false;

  constructor(options: AirPlayReceiverOptions) {
    this.friendlyName = options.friendlyName || `${hostname()} (Win-Box AirPlay)`;
    this.port = options.port || AIRPLAY_DEFAULT_PORT;
    this.logger = options.logger;
    this.callbacks = options.callbacks;

    // 根据机器名或随机串生成固定的格式化 MAC 地址
    this.deviceId = formatMacAddress(this.friendlyName);
  }

  /** 更新播放器上报的当前进度与时长 */
  updatePlaybackProgress(positionSeconds: number, durationSeconds: number, paused: boolean): void {
    this.playbackPosition = Math.max(0, positionSeconds);
    this.playbackDuration = Math.max(0, durationSeconds);
    this.isPaused = paused;
    if (durationSeconds > 0) {
      this.isLoaded = true;
    }
  }

  /** 更新播放状态（供 IPC 回调） */
  updatePlaybackInfo(info: { position?: number; duration?: number; rate?: number }): void {
    if (typeof info.position === 'number') this.playbackPosition = Math.max(0, info.position);
    if (typeof info.duration === 'number') {
      this.playbackDuration = Math.max(0, info.duration);
      if (info.duration > 0) this.isLoaded = true;
    }
    if (typeof info.rate === 'number') {
      this.isPaused = info.rate === 0;
    }
  }

  /** 启动 AirPlay HTTP 服务与 mDNS 广播 */
  async start(): Promise<boolean> {
    return new Promise((resolve) => {
      this.server = http.createServer((req, res) => this.handleHttp(req, res));

      this.server.on('error', (err: NodeJS.ErrnoException) => {
        this.logger.w(`[AirPlay] HTTP 服务异常 (端口 ${this.port}): ${err.message}`);
        resolve(false);
      });

      this.server.listen(this.port, '0.0.0.0', () => {
        this.logger.i(`[AirPlay] 接收端服务已就绪：端口 ${this.port}，设备名「${this.friendlyName}」`);
        this.startMdnsAnnouncement();
        resolve(true);
      });
    });
  }

  /** 停止服务并释放资源 */
  stop(): void {
    if (this.announceTimer) {
      clearInterval(this.announceTimer);
      this.announceTimer = null;
    }
    if (this.mdnsSocket) {
      try {
        this.mdnsSocket.close();
      } catch {
        /* ignore */
      }
      this.mdnsSocket = null;
    }
    if (this.server) {
      try {
        this.server.close();
      } catch {
        /* ignore */
      }
      this.server = null;
    }
  }

  /** 处理来自 iOS/Mac 投屏客户端的 HTTP 请求 */
  private async handleHttp(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const method = req.method || 'GET';
    const parsedUrl = new URL(req.url || '/', `http://127.0.0.1:${this.port}`);
    const pathname = parsedUrl.pathname;

    // 通用 AirPlay 响应头
    res.setHeader('Server', 'AirTunes/220.68');
    res.setHeader('CSeq', req.headers['cseq'] || '0');

    // 1. /server-info
    if (pathname === '/server-info') {
      const xml = buildAirPlayServerInfoXml({
        deviceId: this.deviceId,
        features: AIRPLAY_FEATURES,
        model: AIRPLAY_MODEL,
        serverVersion: AIRPLAY_SERVER_VERSION,
      });
      res.writeHead(200, { 'Content-Type': 'text/x-apple-plist+xml; charset=utf-8' });
      res.end(xml);
      return;
    }

    // 2. /play (投送媒体流)
    if (method === 'POST' && pathname === '/play') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', async () => {
        const { location, startPosition } = parseAirPlayPlayBody(body);
        this.logger.i(`[AirPlay] 收到播放请求: url=${location.slice(0, 80)}, start=${startPosition}`);
        if (location) {
          this.isLoaded = true;
          this.isPaused = false;
          this.playbackPosition = startPosition;
          if (this.callbacks?.onPlayMedia) {
            try {
              await this.callbacks.onPlayMedia(location, `AirPlay: ${this.friendlyName}`);
            } catch (err) {
              this.logger.w(`[AirPlay] 触发播放回调失败: ${err}`);
            }
          }
        }
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end();
      });
      return;
    }

    // 3. /playback-info (查询播放器状态)
    if (pathname === '/playback-info') {
      const xml = buildAirPlayPlaybackInfoXml({
        duration: this.playbackDuration,
        position: this.playbackPosition,
        rate: this.isPaused ? 0 : 1,
        readyToPlay: this.isLoaded,
      });
      res.writeHead(200, { 'Content-Type': 'text/x-apple-plist+xml; charset=utf-8' });
      res.end(xml);
      return;
    }

    // 4. /scrub (进度查询与调整)
    if (pathname === '/scrub') {
      if (method === 'POST') {
        const posParam = parsedUrl.searchParams.get('position');
        const pos = posParam ? parseFloat(posParam) : NaN;
        if (!Number.isNaN(pos)) {
          this.playbackPosition = pos;
          this.callbacks?.onSeek?.(pos);
        }
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end();
        return;
      }
      // GET
      const resp = formatAirPlayScrubResponse(this.playbackPosition, this.playbackDuration);
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end(resp);
      return;
    }

    // 5. /rate (播放/暂停切换)
    if (method === 'POST' && pathname === '/rate') {
      const valParam = parsedUrl.searchParams.get('value');
      const val = valParam ? parseFloat(valParam) : 0;
      if (val === 0) {
        this.isPaused = true;
        this.callbacks?.onPause?.();
      } else {
        this.isPaused = false;
        this.callbacks?.onPlay?.();
      }
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end();
      return;
    }

    // 6. /volume (音量控制)
    if (method === 'POST' && pathname === '/volume') {
      const volParam = parsedUrl.searchParams.get('volume');
      const vol = volParam ? parseFloat(volParam) : NaN;
      if (!Number.isNaN(vol) && this.callbacks?.onSetVolume) {
        // AirPlay volume: 通常为 0.0 到 1.0 (或 -30dB~0dB)
        const normalized = Math.max(0, Math.min(100, Math.round(vol * 100)));
        this.callbacks.onSetVolume(normalized);
      }
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end();
      return;
    }

    // 7. /stop (停止投屏)
    if (method === 'POST' && pathname === '/stop') {
      this.isLoaded = false;
      this.isPaused = true;
      this.callbacks?.onStop?.();
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end();
      return;
    }

    // 其余非核心端点
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end();
  }

  /** 局域网 mDNS 组播宣告 */
  private startMdnsAnnouncement(): void {
    try {
      this.mdnsSocket = createSocket({ type: 'udp4', reuseAddr: true });
      this.mdnsSocket.bind(MDNS_PORT, () => {
        try {
          this.mdnsSocket?.addMembership(MDNS_MULTICAST_ADDR);
          this.mdnsSocket?.setMulticastTTL(255);
        } catch {
          /* 部分系统网络不支持组播加入则忽略 */
        }
        this.sendMdnsAnnouncement();
        this.announceTimer = setInterval(() => this.sendMdnsAnnouncement(), 30_000);
      });
      this.mdnsSocket.on('error', (err) => {
        this.logger.w(`[AirPlay] mDNS 广播套接字错误: ${err.message}`);
      });
    } catch (e) {
      this.logger.w(`[AirPlay] 初始化 mDNS 广播失败: ${e}`);
    }
  }

  /** 发送 DNS-SD / mDNS 服务广播包 */
  private sendMdnsAnnouncement(): void {
    if (!this.mdnsSocket) return;
    const localIp = this.getPriorityLocalIp();
    if (!localIp) return;

    // 编码精简的 DNS-SD PTR/TXT 响应帧
    const packet = buildDnsSdPacket(this.friendlyName, localIp, this.port, this.deviceId);
    try {
      this.mdnsSocket.send(packet, MDNS_PORT, MDNS_MULTICAST_ADDR);
    } catch {
      /* ignore */
    }
  }

  /** 获取本机首选局域网 IPv4 地址 */
  private getPriorityLocalIp(): string {
    const nets = networkInterfaces();
    for (const name of Object.keys(nets)) {
      const netList = nets[name];
      if (!netList) continue;
      for (const net of netList) {
        if (net.family === 'IPv4' && !net.internal && net.address) {
          if (
            net.address.startsWith('192.168.') ||
            net.address.startsWith('10.') ||
            /^172\.(1[6-9]|2\d|3[0-1])\./.test(net.address)
          ) {
            return net.address;
          }
        }
      }
    }
    return '127.0.0.1';
  }
}
