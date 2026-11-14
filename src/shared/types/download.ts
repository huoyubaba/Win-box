// src/shared/types/download.ts
// 离线下载任务与进度事件类型定义

export type DownloadTaskStatus = 'pending' | 'downloading' | 'paused' | 'completed' | 'failed' | 'cancelled';

export interface DownloadTask {
  id: string;
  title: string;
  url: string;
  headers?: Record<string, string>;
  savePath: string;
  status: DownloadTaskStatus;
  progress: number;
  speedBytesPerSec: number;
  totalBytes?: number;
  downloadedBytes: number;
  error?: string;
  createdAt: number;
  completedAt?: number;
}

export interface DownloadProgressEvent {
  id: string;
  status: DownloadTaskStatus;
  progress: number;
  speedBytesPerSec: number;
  downloadedBytes: number;
  totalBytes?: number;
  error?: string;
}
