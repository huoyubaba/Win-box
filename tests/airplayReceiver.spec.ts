import { describe, expect, it, vi } from 'vitest';
import {
  buildAirPlayPlaybackInfoXml,
  buildAirPlayServerInfoXml,
  buildDnsSdPacket,
  formatAirPlayScrubResponse,
  formatMacAddress,
  parseAirPlayPlayBody,
  MDNS_MULTICAST_ADDR,
  MDNS_PORT,
} from '../src/main/airplay/airplayProtocol';
import { AirPlayReceiverService } from '../src/main/airplay/AirPlayReceiverService';
import http from 'node:http';

describe('AirPlay 1 Video Streaming Protocol & Service', () => {
  it('parses text/parameters POST /play body correctly', () => {
    const raw = `Content-Location: http://192.168.1.100:8080/video.mp4\r\nStart-Position: 12.345\r\n`;
    const res = parseAirPlayPlayBody(raw);
    expect(res.location).toBe('http://192.168.1.100:8080/video.mp4');
    expect(res.startPosition).toBeCloseTo(12.345);
  });

  it('builds playback-info XML plist conforming to Apple AirPlay Spec', () => {
    const xml = buildAirPlayPlaybackInfoXml({
      duration: 7200.5,
      position: 350.2,
      rate: 1,
      readyToPlay: true,
    });
    expect(xml).toContain('<key>duration</key>');
    expect(xml).toContain('<real>7200.500000</real>');
    expect(xml).toContain('<key>position</key>');
    expect(xml).toContain('<real>350.200000</real>');
    expect(xml).toContain('<key>rate</key>');
    expect(xml).toContain('<real>1.000000</real>');
    expect(xml).toContain('<key>readyToPlay</key>');
    expect(xml).toContain('<true/>');
  });

  it('builds server-info XML plist with required features and deviceid', () => {
    const xml = buildAirPlayServerInfoXml({
      deviceId: '00:11:22:33:44:55',
      features: '0x5A7FFFF7,0x1E',
      model: 'AppleTV3,2',
      serverVersion: '220.68',
    });
    expect(xml).toContain('<key>deviceid</key>');
    expect(xml).toContain('<string>00:11:22:33:44:55</string>');
    expect(xml).toContain('<key>model</key>');
    expect(xml).toContain('<string>AppleTV3,2</string>');
  });

  it('formats scrub plain text response with 6-digit float precision', () => {
    const txt = formatAirPlayScrubResponse(45.123456, 120.0);
    expect(txt).toBe('duration: 120.000000\nposition: 45.123456\n');
  });

  it('generates consistent MAC address format from friendly name', () => {
    const mac = formatMacAddress('Win-Box Player');
    expect(mac).toMatch(/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/);
  });

  it('builds RFC 6762/6763 DNS-SD announcement packet as a pure function', () => {
    expect(MDNS_MULTICAST_ADDR).toBe('224.0.0.251');
    expect(MDNS_PORT).toBe(5353);

    const packet = buildDnsSdPacket('Win-Box Player', '192.168.1.50', 7000, '02:42:AC:11:00:02');
    expect(Buffer.isBuffer(packet)).toBe(true);
    expect(packet.length).toBeGreaterThan(50);

    // DNS Header checks: ID=0, Flags=0x8400 (Standard response, Authoritative), Questions=0, Answers=1
    expect(packet.readUInt16BE(0)).toBe(0);
    expect(packet.readUInt16BE(2)).toBe(0x8400);
    expect(packet.readUInt16BE(4)).toBe(0);
    expect(packet.readUInt16BE(6)).toBe(1);

    // Body should include deviceid and airplay service name
    const raw = packet.toString('utf-8');
    expect(raw).toContain('Win-Box Player');
    expect(raw).toContain('deviceid=02:42:AC:11:00:02');
    expect(raw).toContain('features=0x5A7FFFF7,0x1E');
    expect(raw).toContain('AppleTV3,2');
  });

  it('boots AirPlay HTTP server, handles /playback-info and callbacks, and cleans up', async () => {
    const onPlayMedia = vi.fn();
    const onSeek = vi.fn();
    const onPause = vi.fn();
    const onStop = vi.fn();

    const service = new AirPlayReceiverService({
      friendlyName: 'Test-WinBox-AirPlay',
      port: 17099, // use test port
      logger: { i: vi.fn(), w: vi.fn(), e: vi.fn(), d: vi.fn() } as any,
      callbacks: { onPlayMedia, onSeek, onPause, onStop },
    });

    const started = await service.start();
    expect(started).toBe(true);

    service.updatePlaybackProgress(100, 1000, false);

    // Test GET /playback-info
    const getRes = await new Promise<string>((resolve, reject) => {
      http.get('http://127.0.0.1:17099/playback-info', (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve(data));
        res.on('error', reject);
      });
    });
    expect(getRes).toContain('<key>position</key>');
    expect(getRes).toContain('<real>100.000000</real>');

    // Test POST /play
    await new Promise<void>((resolve, reject) => {
      const req = http.request(
        'http://127.0.0.1:17099/play',
        { method: 'POST', headers: { 'Content-Type': 'text/parameters' } },
        (res) => {
          res.on('data', () => {});
          res.on('end', () => resolve());
        },
      );
      req.on('error', reject);
      req.write('Content-Location: http://cdn.test/stream.m3u8\r\nStart-Position: 5.0\r\n');
      req.end();
    });
    expect(onPlayMedia).toHaveBeenCalledWith(
      'http://cdn.test/stream.m3u8',
      'AirPlay: Test-WinBox-AirPlay',
    );

    // Test POST /scrub?position=250
    await new Promise<void>((resolve, reject) => {
      const req = http.request(
        'http://127.0.0.1:17099/scrub?position=250.0',
        { method: 'POST' },
        (res) => {
          res.on('data', () => {});
          res.on('end', () => resolve());
        },
      );
      req.on('error', reject);
      req.end();
    });
    expect(onSeek).toHaveBeenCalledWith(250);

    // Clean up
    service.stop();
  });
});
