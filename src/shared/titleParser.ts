/**
 * 影视标题智能清洗与 Release 信息解析器 (MoviePilot / PTN 算法精髓借鉴)
 * 纯函数实现，零第三方依赖，严格遵守 shared 层边界规范。
 */

export interface ParsedTitleInfo {
  /** 清洗后的纯净片名 (去除分辨率、压制组、第几季、第几集、画质标签等) */
  cleanTitle: string;
  /** 次要标题 / 英文原名 (若存在) */
  originalTitle?: string;
  /** 上映年份 (4位数字) */
  year?: number;
  /** 季数 (S01, S02, 第一季, 第二季 -> 1, 2) */
  season?: number;
  /** 集数 (EP01, 第12集 -> 12) */
  episode?: number;
  /** 集数范围 (如第01-30集全 -> [1, 30]) */
  episodeRange?: [number, number];
  /** 分辨率标签 (4K, 2160p, 1080p, 720p) */
  resolution?: string;
  /** 视频编码 (H265, HEVC, H264, x264, AV1 等) */
  codec?: string;
  /** 来源介质 (WEB-DL, BluRay, HDTV, TC, CAM 等) */
  source?: string;
  /** 音频格式 / 音轨 (AAC, AC3, Atmos, DTS, 国语, 粤语 等) */
  audio?: string[];
  /** 其它特色修饰标签 (HDR, 杜比视界, 60fps, 未删减 等) */
  tags: string[];
  /** 供全源聚合搜索使用的最简检索关键词 */
  searchKeyword: string;
}

const CHINESE_NUMBERS: Record<string, number> = {
  一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10,
  十一: 11, 十二: 12, 十三: 13, 十四: 14, 十五: 15, 十六: 16, 十七: 17, 十八: 18, 十九: 19, 二十: 20,
};

/**
 * 智能解析标题字符串
 */
export function parseMediaTitle(rawTitle: string): ParsedTitleInfo {
  if (!rawTitle || typeof rawTitle !== 'string') {
    return { cleanTitle: '', tags: [], searchKeyword: '' };
  }

  const trimmed = rawTitle.trim();
  let working = trimmed;
  const tags: string[] = [];
  const audioList: string[] = [];

  // 去除尾部发布组标签 (如 -HDS, -FLX, @OurBits)
  working = working.replace(/[-@][A-Za-z0-9_]+$/i, ' ');

  // 1. 提取集数范围 (e.g. 第01-30集)
  let episodeRange: [number, number] | undefined;
  const rangeMatch = working.match(/第?(\d{1,4})\s*[-~至到]\s*(\d{1,4})[集话期全]*/);
  if (rangeMatch) {
    const start = Number(rangeMatch[1]);
    const end = Number(rangeMatch[2]);
    if (Number.isFinite(start) && Number.isFinite(end) && start <= end) {
      episodeRange = [start, end];
    }
    working = working.replace(rangeMatch[0], ' ');
  }

  // 2. 提取年份 (4 位连续数字，在 1920 ~ 2099 范围内；优先于 [EP] 识别以防 [2023] 被当作集数)
  let year: number | undefined;
  const yearMatches = working.match(/\b(19\d\d|20\d\d)\b/g) || working.match(/(19\d\d|20\d\d)/g);
  if (yearMatches) {
    for (const ym of yearMatches) {
      const y = Number(ym);
      if (y >= 1920 && y <= 2099) {
        year = y;
        working = working.replace(ym, ' ');
        break;
      }
    }
  }

  // 3. 提取单集数
  let episode: number | undefined;
  const epPatterns = [
    /[Ee][Pp]?(\d{1,4})/i,
    /第(\d{1,4})[集话期]/,
    /\[(\d{1,4})\]/,
  ];
  for (const pat of epPatterns) {
    const m = working.match(pat);
    if (m) {
      const epNum = Number(m[1]);
      if (Number.isFinite(epNum) && epNum > 0 && epNum < 3000 && !(epNum >= 1920 && epNum <= 2099)) {
        episode = epNum;
        working = working.replace(m[0], ' ');
        break;
      }
    }
  }

  // 4. 提取季数并清除所有季标志
  let season: number | undefined;
  const seasonMatch = working.match(/[Ss](\d{1,2})/i) || working.match(/第([一二三四五六七八九十\d]+)季/) || working.match(/season\s*(\d{1,2})/i);
  if (seasonMatch) {
    const rawS = seasonMatch[1];
    if (/^\d+$/.test(rawS)) {
      season = Number(rawS);
    } else if (CHINESE_NUMBERS[rawS]) {
      season = CHINESE_NUMBERS[rawS];
    }
  }
  // 清洗所有季标识
  working = working
    .replace(/[Ss]\d{1,2}/gi, ' ')
    .replace(/第[一二三四五六七八九十\d]+季/g, ' ')
    .replace(/season\s*\d{1,2}/gi, ' ');

  // 5. 提取分辨率
  let resolution: string | undefined;
  const resRegex = /\b(4k|2160p|1080p|1080i|720p|576p|480p)\b|4k|超清(?:版)?|高清(?:版)?|蓝光(?:版)?|原盘|1080p|720p|2160p/gi;
  const resMatches = working.match(resRegex);
  if (resMatches && resMatches.length > 0) {
    const rawRes = resMatches[0].toUpperCase();
    if (rawRes.includes('2160') || rawRes.includes('4K')) resolution = '4K';
    else if (rawRes.includes('1080') || rawRes.includes('蓝光') || rawRes.includes('超清')) resolution = '1080p';
    else if (rawRes.includes('720') || rawRes.includes('高清')) resolution = '720p';
    else resolution = rawRes.toLowerCase();
    tags.push(resolution);
    working = working.replace(resRegex, ' ');
  }

  // 6. 提取编码
  let codec: string | undefined;
  const codecRegex = /\b(x264|x265|h\.?264|h\.?265|hevc|avc|av1|vc-?1|mpeg-?[24])\b/gi;
  const codecMatches = working.match(codecRegex);
  if (codecMatches && codecMatches.length > 0) {
    codec = codecMatches[0].toUpperCase().replace('.', '');
    tags.push(codec);
    working = working.replace(codecRegex, ' ');
  }

  // 7. 提取来源介质
  let source: string | undefined;
  const srcRegex = /\b(web-?dl|web-?rip|bluray|blu-ray|bdrip|remux|hdtv|hdrip|dvdrip|tc|camrip|ts)\b|抢先版|枪版/gi;
  const srcMatches = working.match(srcRegex);
  if (srcMatches && srcMatches.length > 0) {
    source = srcMatches[0].toUpperCase().replace('-', '');
    tags.push(source);
    working = working.replace(srcRegex, ' ');
  }

  // 8. 提取音轨 / 声道 / 语言
  const audioRegex = /\b(flac|aac|ac3|dts(?:-hd)?(?:(?:\s|\.)*ma)?|truehd|atmos|eac3|ddp(?:5\.1)?|mp3)\b|\b\d\.\d\b|国粤双语|国语|粤语|中英双字|双字|原声/gi;
  const audioMatches = working.match(audioRegex);
  if (audioMatches) {
    for (const am of audioMatches) {
      const aud = am.trim();
      if (aud && !audioList.includes(aud)) {
        audioList.push(aud);
        tags.push(aud);
      }
    }
    working = working.replace(audioRegex, ' ');
  }

  // 9. 过滤各类修饰词与噪音
  const noiseRegexes = [
    /60fps/gi,
    /120fps/gi,
    /hdr10\+?/gi,
    /hdr/gi,
    /dolby\s*vision/gi,
    /dovi/gi,
    /未删减(?:版)?/gi,
    /完整版/gi,
    /加长版/gi,
    /重制版/gi,
    /导演剪辑版/gi,
    /首播/gi,
    /热播/gi,
    /精校版/gi,
    /纯净版/gi,
    /连载中/gi,
    /完结/gi,
    /全\d+集/gi,
    /更新至\d+集/gi,
    /官方双语/gi,
    /双语字幕/gi,
    /中文字幕/gi,
    /简繁中字/gi,
    /简日双字/gi,
    /无字/gi,
    /腾讯热播/gi,
    /超清版/gi,
    /高清版/gi,
    /抢先版/gi,
    /\bma\b/gi,
  ];

  for (const nw of noiseRegexes) {
    const matches = working.match(nw);
    if (matches) {
      for (const m of matches) {
        const matchText = m.trim();
        if (matchText && !tags.includes(matchText)) {
          tags.push(matchText);
        }
      }
      working = working.replace(nw, ' ');
    }
  }

  // 10. 处理括号内的附加信息
  working = working
    .replace(/\[.*?\]/g, ' ')
    .replace(/\(.*?\)/g, ' ')
    .replace(/【.*?】/g, ' ')
    .replace(/（.*?）/g, ' ');

  // 11. 清理特殊分隔符与多余空白
  let cleanTitle = working
    .replace(/[._+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // 若中英文混排，分离主副标题 (如 "庆余年 Joy of Life" 或 "沙丘2 Dune Part Two")
  let originalTitle: string | undefined;
  const cjkAndEnMatch = cleanTitle.match(/^([\u4e00-\u9fa5\w\s：:·-]+?)\s+([A-Za-z0-9\s:.'-]+)$/);
  if (cjkAndEnMatch && /[\u4e00-\u9fa5]/.test(cjkAndEnMatch[1])) {
    cleanTitle = cjkAndEnMatch[1].trim();
    originalTitle = cjkAndEnMatch[2].trim();
  }

  // 如果清洗后为空，退回原始标题
  if (!cleanTitle) {
    cleanTitle = trimmed;
  }

  // 12. 提取搜索关键词 (去掉季号、部等修饰)
  let searchKeyword = cleanTitle
    .replace(/[第（(][一二三四五六七八九十\d]+[季部篇)）]/g, '')
    .replace(/season\s*\d+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!searchKeyword) {
    searchKeyword = cleanTitle;
  }

  return {
    cleanTitle,
    ...(originalTitle ? { originalTitle } : {}),
    ...(year ? { year } : {}),
    ...(season !== undefined ? { season } : {}),
    ...(episode !== undefined ? { episode } : {}),
    ...(episodeRange ? { episodeRange } : {}),
    ...(resolution ? { resolution } : {}),
    ...(codec ? { codec } : {}),
    ...(source ? { source } : {}),
    ...(audioList.length > 0 ? { audio: audioList } : {}),
    tags,
    searchKeyword,
  };
}
