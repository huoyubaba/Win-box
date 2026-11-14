// src/shared/types/http.ts
// 宿主底层 HTTP 网络客户端契约类型定义

export interface HttpRequest {
  url: string;
  method?: 'get' | 'post' | 'head' | 'propfind';
  headers?: Record<string, string>;
  body?: string;
  data?: unknown;
  postType?: 'json' | 'form' | 'form-data';
  timeoutMs?: number;
  totalTimeoutMs?: number;
  maxResponseBytes?: number;
  onProgress?: (loadedBytes: number, totalBytes?: number) => void;
  signal?: AbortSignal;
  redirect?: 0 | 1;
  charset?: string;
  buffer?: 0 | 1 | 2;
  doh?: 0 | 1;
}

export interface HttpResponse {
  status: number;
  headers: Record<string, string | string[]>;
  content: string | number[];
  finalUrl: string;
}

export interface HttpClient {
  request(req: HttpRequest): Promise<HttpResponse>;
}
