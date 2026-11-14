import type { ServerResponse } from 'node:http';
import type { Dispatcher } from 'undici';

export interface ImageProxyResponse {
  statusCode: number;
  headers: Record<string, unknown>;
  body: {
    arrayBuffer(): Promise<ArrayBuffer>;
    dump(): Promise<unknown>;
  };
}

export interface ImageProxyPorts {
  dispatchers(targetUrl: string, domesticPoster: boolean): Dispatcher[];
  request(
    targetUrl: string,
    options: {
      method: 'GET';
      headers: Record<string, string>;
      headersTimeout: number;
      bodyTimeout: number;
      signal: AbortSignal;
      dispatcher: Dispatcher;
    },
  ): Promise<ImageProxyResponse>;
}

interface CachedImage {
  body: Buffer;
  contentType: string;
  expiresAt: number;
}

const MAX_CACHE_ENTRIES = 200;
const CACHE_TTL_MS = 6 * 3600 * 1000; // 6 hours in-memory LRU
const MAX_REDIRECTS = 5;
const PROXY_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36 WinBox/1.29';

/** Owns external image fetching, anti-hotlink retries and response validation for `/img`. */
export class ImageProxyService {
  private readonly memoryCache = new Map<string, CachedImage>();

  constructor(private readonly ports: ImageProxyPorts) {}

  async handle(url: URL, response: ServerResponse): Promise<void> {
    const target = url.searchParams.get('u') || '';
    const referer = url.searchParams.get('ref') || '';
    if (!/^https?:\/\//i.test(target)) {
      response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('bad request');
      return;
    }

    const cached = this.memoryCache.get(target);
    if (cached && Date.now() < cached.expiresAt) {
      response.writeHead(200, {
        'Content-Type': cached.contentType,
        'Cache-Control': 'public, max-age=86400',
      });
      response.end(cached.body);
      return;
    }

    const referers: string[] = [];
    const addReferer = (value: string): void => { if (!referers.includes(value)) referers.push(value); };
    if (referer) addReferer(referer);
    const domesticPoster = /^https?:\/\/[^/]+\.doubanio\.com(?::\d+)?\//i.test(target);
    if (domesticPoster) addReferer('https://m.douban.com/');
    try { addReferer(new URL(target).origin + '/'); } catch { /* Invalid URLs are rejected above. */ }
    addReferer('');

    const clientAbort = new AbortController();
    response.once('close', () => { if (!response.writableEnded) clientAbort.abort(); });
    const signal = AbortSignal.any([clientAbort.signal, AbortSignal.timeout(30000)]);
    const dispatchers = this.ports.dispatchers(target, domesticPoster);
    let definitiveNotFound = false;

    for (const currentReferer of referers) {
      if (definitiveNotFound || signal.aborted || response.destroyed) break;
      for (const initialDispatcher of dispatchers) {
        if (signal.aborted || response.destroyed) break;
        let currentTarget = target;
        let currentDispatcher = initialDispatcher;
        let redirectCount = 0;

        while (redirectCount <= MAX_REDIRECTS) {
          if (signal.aborted || response.destroyed) break;
          try {
            const headers: Record<string, string> = { accept: 'image/*', 'User-Agent': PROXY_USER_AGENT };
            if (currentReferer) headers.Referer = currentReferer;
            const upstream = await this.ports.request(currentTarget, {
              method: 'GET',
              headers,
              headersTimeout: 12000,
              bodyTimeout: 20000,
              signal,
              dispatcher: currentDispatcher,
            });

            // Follow HTTP redirects (301, 302, 303, 307, 308)
            if ([301, 302, 303, 307, 308].includes(upstream.statusCode)) {
              await upstream.body.dump().catch(() => undefined);
              const location = String(upstream.headers.location || '').trim();
              if (location && redirectCount < MAX_REDIRECTS) {
                try {
                  const resolved = new URL(location, currentTarget).href;
                  if (/^https?:\/\//i.test(resolved) && resolved !== currentTarget) {
                    currentTarget = resolved;
                    const domestic = /^https?:\/\/[^/]+\.doubanio\.com(?::\d+)?\//i.test(currentTarget);
                    const newDispatchers = this.ports.dispatchers(currentTarget, domestic);
                    currentDispatcher = newDispatchers[0] || currentDispatcher;
                    redirectCount++;
                    continue;
                  }
                } catch {
                  break;
                }
              }
              break;
            }

            const contentType = String(upstream.headers['content-type'] || '');
            const okStatus = upstream.statusCode === 200 || upstream.statusCode === 206;
            if (okStatus) {
              const body = Buffer.from(await upstream.body.arrayBuffer());
              const detectedType = detectImageType(body, contentType, currentTarget);
              if (detectedType) {
                this.setCache(target, body, detectedType);
                if (currentTarget !== target) {
                  this.setCache(currentTarget, body, detectedType);
                }
                response.writeHead(200, {
                  'Content-Type': detectedType,
                  'Cache-Control': 'public, max-age=86400',
                });
                response.end(body);
                return;
              }
            }
            if (upstream.statusCode === 404 || upstream.statusCode === 410) {
              definitiveNotFound = true;
            }
            await upstream.body.dump().catch(() => undefined);
            break;
          } catch {
            // Try next channel or referer.
            break;
          }
        }
        if (definitiveNotFound) break;
      }
    }
    if (response.destroyed) return;
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end('not found');
  }

  private setCache(key: string, body: Buffer, contentType: string): void {
    if (this.memoryCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.memoryCache.keys().next().value;
      if (oldestKey) this.memoryCache.delete(oldestKey);
    }
    this.memoryCache.set(key, { body, contentType, expiresAt: Date.now() + CACHE_TTL_MS });
  }
}

function detectImageType(body: Buffer, headerType: string, _urlStr: string): string | null {
  if (/^(text\/|application\/json)/i.test(headerType)) return null;
  if (/^image\//i.test(headerType)) return headerType;
  // Inspect magic bytes for common image formats
  if (body.length >= 3 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff) return 'image/jpeg';
  if (body.length >= 8 && body[0] === 0x89 && body[1] === 0x50 && body[2] === 0x4e && body[3] === 0x47) return 'image/png';
  if (body.length >= 4 && body[0] === 0x47 && body[1] === 0x49 && body[2] === 0x46) return 'image/gif';
  if (body.length >= 12 && body.subarray(0, 4).toString() === 'RIFF' && body.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  if (body.length >= 8 && body.subarray(4, 8).toString() === 'ftyp') return 'image/avif';
  if (/octet-stream/i.test(headerType) && body.length > 0) return 'image/jpeg';
  return null;
}
