// src/main/airplay/airplayProtocol.ts — AirPlay 1 视频投屏协议纯函数层
// 遵循 Apple AirPlay Specification (Video Streaming & Remote Control)
// 本文件为纯函数层，不依赖 Node.js 具体网络 Socket，全部逻辑可离线单测。

export const AIRPLAY_DEFAULT_PORT = 7000;
export const AIRPLAY_MODEL = 'AppleTV3,2';
export const AIRPLAY_SERVER_VERSION = '220.68';
/** 特征位掩码：支持视频、播放控制、元数据信息展示 (0x5A7FFFF7, 0x1E) */
export const AIRPLAY_FEATURES = '0x5A7FFFF7,0x1E';

export interface AirPlayPlayRequest {
  location: string;
  startPosition: number;
}

export interface AirPlayPlaybackInfo {
  duration: number;
  position: number;
  rate: number; // 0 = paused, 1 = playing
  readyToPlay: boolean;
}

export interface AirPlayServerInfo {
  deviceId: string;
  features: string;
  model: string;
  serverVersion: string;
}

/**
 * 解析 AirPlay POST /play 的 body (text/parameters 格式)
 * 格式为行分隔的 Key: Value
 */
export function parseAirPlayPlayBody(bodyText: string): AirPlayPlayRequest {
  const lines = bodyText.split(/\r?\n/);
  let location = '';
  let startPosition = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx === -1) continue;

    const key = trimmed.slice(0, colonIdx).trim().toLowerCase();
    const value = trimmed.slice(colonIdx + 1).trim();

    if (key === 'content-location') {
      location = value;
    } else if (key === 'start-position') {
      const parsed = parseFloat(value);
      if (!Number.isNaN(parsed) && parsed >= 0) {
        startPosition = parsed;
      }
    }
  }

  return { location, startPosition };
}

/**
 * 构建 /playback-info 的 XML Plist 响应
 */
export function buildAirPlayPlaybackInfoXml(info: AirPlayPlaybackInfo): string {
  const dur = Number.isFinite(info.duration) && info.duration >= 0 ? info.duration.toFixed(6) : '0.000000';
  const pos = Number.isFinite(info.position) && info.position >= 0 ? info.position.toFixed(6) : '0.000000';
  const rate = info.rate > 0 ? '1.000000' : '0.000000';
  const ready = info.readyToPlay ? '<true/>' : '<false/>';

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>duration</key>
\t<real>${dur}</real>
\t<key>position</key>
\t<real>${pos}</real>
\t<key>rate</key>
\t<real>${rate}</real>
\t<key>playbackBufferEmpty</key>
\t<false/>
\t<key>playbackBufferFull</key>
\t<true/>
\t<key>playbackLikelyToKeepUp</key>
\t<true/>
\t<key>readyToPlay</key>
\t${ready}
\t<key>loadedTimeRanges</key>
\t<array>
\t\t<dict>
\t\t\t<key>duration</key>
\t\t\t<real>${dur}</real>
\t\t\t<key>start</key>
\t\t\t<real>0.000000</real>
\t\t</dict>
\t</array>
\t<key>seekableTimeRanges</key>
\t<array>
\t\t<dict>
\t\t\t<key>duration</key>
\t\t\t<real>${dur}</real>
\t\t\t<key>start</key>
\t\t\t<real>0.000000</real>
\t\t</dict>
\t</array>
</dict>
</plist>`;
}

/**
 * 构建 /server-info 的 XML Plist 响应
 */
export function buildAirPlayServerInfoXml(info: AirPlayServerInfo): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>deviceid</key>
\t<string>${info.deviceId}</string>
\t<key>features</key>
\t<string>${info.features}</string>
\t<key>model</key>
\t<string>${info.model}</string>
\t<key>protovers</key>
\t<string>1.0</string>
\t<key>srcvers</key>
\t<string>${info.serverVersion}</string>
</dict>
</plist>`;
}

/**
 * 格式化 /scrub 响应正文:
 * duration: 120.000000
 * position: 45.000000
 */
export function formatAirPlayScrubResponse(position: number, duration: number): string {
  const pos = Number.isFinite(position) && position >= 0 ? position.toFixed(6) : '0.000000';
  const dur = Number.isFinite(duration) && duration >= 0 ? duration.toFixed(6) : '0.000000';
  return `duration: ${dur}\nposition: ${pos}\n`;
}

/**
 * 生成设备 MAC 地址伪装 ID (用于 mDNS TXT 与 deviceid，格式如 02:42:AC:11:00:02)
 */
export function formatMacAddress(rawStr: string): string {
  let hex = rawStr.replace(/[^0-9a-fA-F]/g, '').toLowerCase();
  while (hex.length < 12) hex += '0';
  hex = hex.slice(0, 12);
  const parts = [];
  for (let i = 0; i < 12; i += 2) {
    parts.push(hex.slice(i, i + 2));
  }
  return parts.join(':').toUpperCase();
}

/**
 * 构建 mDNS TXT 记录内容（键值对）
 */
export function buildAirPlayMdnsTxtRecords(options: {
  deviceId: string;
  model?: string;
  features?: string;
  serverVersion?: string;
}): Record<string, string> {
  return {
    deviceid: options.deviceId,
    features: options.features || AIRPLAY_FEATURES,
    model: options.model || AIRPLAY_MODEL,
    srcvers: options.serverVersion || AIRPLAY_SERVER_VERSION,
    flags: '0x4',
    vv: '2',
  };
}

export const MDNS_MULTICAST_ADDR = '224.0.0.251';
export const MDNS_PORT = 5353;

/**
 * 构造基础 mDNS 响应报文 (RFC 6762 / 6763 DNS-SD)
 * 纯函数：将服务信息序列化为 DNS-SD 响应二进制 Buffer
 */
export function buildDnsSdPacket(serviceName: string, _ip: string, _port: number, deviceId: string): Buffer {
  const txtData = `deviceid=${deviceId}\x0amodel=${AIRPLAY_MODEL}\x0afeatures=${AIRPLAY_FEATURES}\x0asrcvers=${AIRPLAY_SERVER_VERSION}\x0aflags=0x4\x0avv=2`;
  const nameBuf = Buffer.from(serviceName, 'utf-8');
  const txtBuf = Buffer.from(txtData, 'utf-8');

  // 组装 DNS 应答头 (ID=0, Flags=0x8400 Response + Authoritative, Answers=1)
  const header = Buffer.alloc(12);
  header.writeUInt16BE(0, 0); // ID
  header.writeUInt16BE(0x8400, 2); // Flags: standard response
  header.writeUInt16BE(0, 4); // Questions
  header.writeUInt16BE(1, 6); // Answers
  header.writeUInt16BE(0, 8); // Authority RRs
  header.writeUInt16BE(0, 10); // Additional RRs

  // PTR 记录: _airplay._tcp.local -> <serviceName>._airplay._tcp.local
  const qname = Buffer.from('\x08_airplay\x04_tcp\x05local\x00', 'binary');
  const recordHeader = Buffer.alloc(10);
  recordHeader.writeUInt16BE(12, 0); // Type: PTR (12)
  recordHeader.writeUInt16BE(0x8001, 2); // Class: IN, Flush cache
  recordHeader.writeUInt32BE(120, 4); // TTL: 120s
  recordHeader.writeUInt16BE(nameBuf.length + 2 + qname.length, 8); // Data length

  const rdata = Buffer.concat([
    Buffer.from([nameBuf.length]),
    nameBuf,
    qname,
  ]);

  return Buffer.concat([header, qname, recordHeader, rdata, txtBuf]);
}
