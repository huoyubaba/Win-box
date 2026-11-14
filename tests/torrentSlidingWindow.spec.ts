import { describe, expect, it } from 'vitest';
import { TorrentSlidingWindow } from '../src/engine/torrent/TorrentSlidingWindow';

describe('Torrent Sliding Window Piece Selection Strategy (WebTorrent Model)', () => {
  const MB = 1024 * 1024;
  const config = {
    fileOffset: 0,
    fileLength: 100 * MB, // 100 MB 视频文件
    pieceLength: 1 * MB,  // 1 MB per piece (总共 100 个 piece, 索引 0~99)
    totalPieces: 100,
    urgentWindowBytes: 3 * MB,   // 紧急窗口: 当前起 3 个 piece
    prefetchWindowBytes: 10 * MB, // 预取窗口: 接续 10 个 piece
    tailWindowBytes: 2 * MB,      // 尾部元数据: 最后 2 个 piece
  };

  it('assigns urgent, metadata, and prefetch priorities correctly at start of file', () => {
    const sw = new TorrentSlidingWindow(config);
    sw.updatePlayhead(0);

    // 播放头在 0:
    // piece 0, 1, 2 应为 urgent
    expect(sw.getPiecePriority(0)).toBe('urgent');
    expect(sw.getPiecePriority(1)).toBe('urgent');
    expect(sw.getPiecePriority(2)).toBe('urgent');

    // piece 3~12 应为 prefetch
    expect(sw.getPiecePriority(3)).toBe('prefetch');
    expect(sw.getPiecePriority(12)).toBe('prefetch');

    // 中间 piece 50 应为 normal
    expect(sw.getPiecePriority(50)).toBe('normal');

    // 尾部 piece 98, 99 应为 metadata
    expect(sw.getPiecePriority(98)).toBe('metadata');
    expect(sw.getPiecePriority(99)).toBe('metadata');
  });

  it('dynamically shifts urgent and prefetch windows on Seek', () => {
    const sw = new TorrentSlidingWindow(config);
    // 用户 Seek 到第 50 MB
    sw.updatePlayhead(50 * MB);

    // 此时 50, 51, 52 必须跃升为 urgent
    expect(sw.getPiecePriority(50)).toBe('urgent');
    expect(sw.getPiecePriority(51)).toBe('urgent');
    expect(sw.getPiecePriority(52)).toBe('urgent');

    // 53~62 为 prefetch
    expect(sw.getPiecePriority(53)).toBe('prefetch');

    // 此时已经不是播放头的 piece 2 回退为 normal (如果未下载)
    expect(sw.getPiecePriority(2)).toBe('normal');
  });

  it('marks downloaded pieces as ignore so they do not compete for bandwidth', () => {
    const sw = new TorrentSlidingWindow(config);
    sw.updatePlayhead(0);

    // 构造 bitfield：让 piece 0 和 piece 1 已下载完成
    // bit 0 = 128 (0x80), bit 1 = 64 (0x40) -> 0xC0 (前两位为 1)
    const bitfield = 'c000000000000000000000000000000000000000';
    sw.updateBitfield(bitfield);

    // piece 0 和 1 已下完 -> ignore
    expect(sw.getPiecePriority(0)).toBe('ignore');
    expect(sw.getPiecePriority(1)).toBe('ignore');
    // piece 2 未下完 -> urgent
    expect(sw.getPiecePriority(2)).toBe('urgent');
  });

  it('accurately identifies when urgent buffer is ready for smooth playback', () => {
    const sw = new TorrentSlidingWindow(config);
    sw.updatePlayhead(0);

    // 初始没有任何 piece -> false
    expect(sw.isUrgentBufferReady()).toBe(false);

    // 只有 piece 0, 1 -> 缺少 piece 2 -> false
    sw.updateBitfield('c000000000000000000000000000000000000000');
    expect(sw.isUrgentBufferReady()).toBe(false);

    // piece 0, 1, 2 全部就绪 (0xE0) -> true!
    sw.updateBitfield('e000000000000000000000000000000000000000');
    expect(sw.isUrgentBufferReady()).toBe(true);
    expect(sw.estimateTimeToPlay(1024 * 1024)).toBe(0);
  });

  it('sorts prioritized piece queue with urgent pieces first', () => {
    const sw = new TorrentSlidingWindow(config);
    sw.updatePlayhead(20 * MB); // 播放头在 20MB (piece 20)

    const list = sw.getPrioritizedPieces();
    expect(list.length).toBeGreaterThan(0);

    // 队列最前面的几个必须是 urgent 级别的 piece (20, 21, 22)
    const topPriorities = list.slice(0, 3).map((p) => p.priority);
    expect(topPriorities).toEqual(['urgent', 'urgent', 'urgent']);
    expect(list[0].pieceIndex).toBe(20);
  });
});
