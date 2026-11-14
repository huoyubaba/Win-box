// src/engine/torrent/TorrentSlidingWindow.ts — 工业级流式 BT 播放头滑动窗口调度算法
// 借鉴 WebTorrent / Popcorn Time 的 Piece Selection Strategy
// 本模块为纯函数/领域逻辑层，脱离外部具体下载器，专注最优流式分片优先级计算。

import { isPieceSet, piecesForByteRange } from './magnet';

export type PiecePriority = 'urgent' | 'prefetch' | 'metadata' | 'normal' | 'ignore';

export interface SlidingWindowConfig {
  /** 当前选中的视频文件在种子数据流内的起始偏移 */
  fileOffset: number;
  /** 视频文件总长度（字节） */
  fileLength: number;
  /** 种子 piece 大小（字节） */
  pieceLength: number;
  /** 种子总 piece 数量 */
  totalPieces: number;
  /** 紧急播放头缓冲大小（默认 3MB，起播或 Seek 时最高优先级抢占） */
  urgentWindowBytes?: number;
  /** 前瞻预取窗口大小（默认 15MB，跟在紧急窗口之后连续拉取） */
  prefetchWindowBytes?: number;
  /** 文件尾部元数据探测大小（默认 2MB，用于读取 MKV / MP4 尾部索引） */
  tailWindowBytes?: number;
}

export interface PiecePriorityItem {
  pieceIndex: number;
  priority: PiecePriority;
  weight: number; // 3 = urgent, 2 = prefetch/metadata, 1 = normal, 0 = ignore
}

export class TorrentSlidingWindow {
  private readonly fileOffset: number;
  private readonly fileLength: number;
  private readonly pieceLength: number;
  private readonly totalPieces: number;
  private readonly urgentWindowBytes: number;
  private readonly prefetchWindowBytes: number;
  private readonly tailWindowBytes: number;

  private currentPlayhead = 0; // 当前播放头（文件内字节偏移）
  private downloadedBitfield = '';

  constructor(config: SlidingWindowConfig) {
    this.fileOffset = config.fileOffset;
    this.fileLength = config.fileLength;
    this.pieceLength = Math.max(16 * 1024, config.pieceLength);
    this.totalPieces = config.totalPieces;
    this.urgentWindowBytes = config.urgentWindowBytes ?? 3 * 1024 * 1024;
    this.prefetchWindowBytes = config.prefetchWindowBytes ?? 15 * 1024 * 1024;
    this.tailWindowBytes = config.tailWindowBytes ?? 2 * 1024 * 1024;
  }

  /** 更新播放头位置（例如播放器前进或发生 Seek） */
  updatePlayhead(byteOffset: number): void {
    this.currentPlayhead = Math.max(0, Math.min(this.fileLength - 1, byteOffset));
  }

  /** 更新底层已下载完成校验的位图 hex 串 */
  updateBitfield(bitfieldHex: string): void {
    this.downloadedBitfield = bitfieldHex || '';
  }

  /** 获取某个具体 piece 的当前调度优先级 */
  getPiecePriority(pieceIndex: number): PiecePriority {
    if (pieceIndex < 0 || pieceIndex >= this.totalPieces) return 'ignore';

    // 如果该 piece 已经被完整下载，则无需重复调度
    if (this.downloadedBitfield && isPieceSet(this.downloadedBitfield, pieceIndex)) {
      return 'ignore';
    }

    const { first: fileFirst, last: fileLast } = piecesForByteRange(
      this.fileOffset,
      this.pieceLength,
      0,
      this.fileLength - 1,
    );
    if (pieceIndex < fileFirst || pieceIndex > fileLast) {
      return 'ignore'; // 不属于当前播放文件
    }

    // 1. 紧急窗口 (Urgent): 播放头当前位置往后 urgentWindowBytes
    const urgentEnd = Math.min(this.fileLength - 1, this.currentPlayhead + this.urgentWindowBytes - 1);
    const { first: urgentFirst, last: urgentLast } = piecesForByteRange(
      this.fileOffset,
      this.pieceLength,
      this.currentPlayhead,
      urgentEnd,
    );
    if (pieceIndex >= urgentFirst && pieceIndex <= urgentLast) {
      return 'urgent';
    }

    // 2. 文件头部与尾部元数据窗口 (Metadata: 关键索引头与尾部 moov/index)
    const headEnd = Math.min(this.fileLength - 1, 1024 * 1024);
    const { first: headFirst, last: headLast } = piecesForByteRange(
      this.fileOffset,
      this.pieceLength,
      0,
      headEnd,
    );
    if (pieceIndex >= headFirst && pieceIndex <= headLast) {
      return 'metadata';
    }

    const tailStart = Math.max(0, this.fileLength - this.tailWindowBytes);
    const { first: tailFirst, last: tailLast } = piecesForByteRange(
      this.fileOffset,
      this.pieceLength,
      tailStart,
      this.fileLength - 1,
    );
    if (pieceIndex >= tailFirst && pieceIndex <= tailLast) {
      return 'metadata';
    }

    // 3. 前瞻预取窗口 (Prefetch)
    const prefetchEnd = Math.min(
      this.fileLength - 1,
      this.currentPlayhead + this.urgentWindowBytes + this.prefetchWindowBytes - 1,
    );
    const { first: prefetchFirst, last: prefetchLast } = piecesForByteRange(
      this.fileOffset,
      this.pieceLength,
      this.currentPlayhead + this.urgentWindowBytes,
      prefetchEnd,
    );
    if (pieceIndex >= prefetchFirst && pieceIndex <= prefetchLast) {
      return 'prefetch';
    }

    return 'normal';
  }

  /**
   * 计算当前所有待下载分片的优先级队列（按权重降序排列，供调度引擎抢占执行）
   */
  getPrioritizedPieces(): PiecePriorityItem[] {
    const { first: fileFirst, last: fileLast } = piecesForByteRange(
      this.fileOffset,
      this.pieceLength,
      0,
      this.fileLength - 1,
    );

    const result: PiecePriorityItem[] = [];

    for (let i = fileFirst; i <= fileLast; i++) {
      const priority = this.getPiecePriority(i);
      if (priority === 'ignore') continue;

      let weight = 1;
      if (priority === 'urgent') weight = 4;
      else if (priority === 'metadata') weight = 3;
      else if (priority === 'prefetch') weight = 2;

      result.push({ pieceIndex: i, priority, weight });
    }

    // 按权重降序，同权重按距播放头距离升序
    const playheadPiece = Math.floor((this.fileOffset + this.currentPlayhead) / this.pieceLength);
    result.sort((a, b) => {
      if (b.weight !== a.weight) return b.weight - a.weight;
      return Math.abs(a.pieceIndex - playheadPiece) - Math.abs(b.pieceIndex - playheadPiece);
    });

    return result;
  }

  /**
   * 检查紧急起播/Seek 缓冲是否已全部就绪
   */
  isUrgentBufferReady(): boolean {
    if (!this.downloadedBitfield) return false;
    const urgentEnd = Math.min(this.fileLength - 1, this.currentPlayhead + this.urgentWindowBytes - 1);
    const { first, last } = piecesForByteRange(
      this.fileOffset,
      this.pieceLength,
      this.currentPlayhead,
      urgentEnd,
    );
    for (let i = first; i <= last; i++) {
      if (!isPieceSet(this.downloadedBitfield, i)) {
        return false;
      }
    }
    return true;
  }

  /**
   * 估算紧急窗口完全下载就绪所需耗时（毫秒）
   */
  estimateTimeToPlay(speedBytesPerSec: number): number {
    if (this.isUrgentBufferReady()) return 0;
    if (speedBytesPerSec <= 0) return Infinity;

    const urgentEnd = Math.min(this.fileLength - 1, this.currentPlayhead + this.urgentWindowBytes - 1);
    const { first, last } = piecesForByteRange(
      this.fileOffset,
      this.pieceLength,
      this.currentPlayhead,
      urgentEnd,
    );

    let missingPieces = 0;
    for (let i = first; i <= last; i++) {
      if (!this.downloadedBitfield || !isPieceSet(this.downloadedBitfield, i)) {
        missingPieces++;
      }
    }

    const missingBytes = missingPieces * this.pieceLength;
    return Math.round((missingBytes / speedBytesPerSec) * 1000);
  }
}
