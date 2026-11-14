/**
 * Industry-standard media filename parser based on patterns from
 * parse-torrent-title (PTT), Anitomy, and Kodi/Jellyfin naming conventions.
 */

export interface ParsedMediaFilename {
  rawName: string;
  cleanTitle: string;
  year?: number;
  seasonNumber?: number;
  episodeNumber?: number;
  episodeEndNumber?: number;
  isSpecial: boolean;
  kind: 'movie' | 'episode' | 'special';
  resolution?: string;
  source?: string;
  videoCodec?: string;
  audioCodec?: string;
  hdr?: string;
  edition?: string;
  releaseGroup?: string;
  container?: string;
}

const EXTENSION_REGEX = /\.(mp4|mkv|avi|mov|wmv|flv|webm|m4v|ts|iso|rmvb)$/i;

const RESOLUTION_MAP: Array<[RegExp, string]> = [
  [/\b(4320p|8k)\b/i, '4320P'],
  [/\b(2160p|4k|uhd)\b/i, '2160P'],
  [/\b(1080p|fhd)\b/i, '1080P'],
  [/\b(1080i)\b/i, '1080I'],
  [/\b(720p|hd)\b/i, '720P'],
  [/\b(576p|576i)\b/i, '576P'],
  [/\b(480p|480i|sd)\b/i, '480P'],
];

const SOURCE_MAP: Array<[RegExp, string]> = [
  [/\b(uhd[-.\s]?bluray|remux)\b/i, 'Remux'],
  [/\b(bluray|bdrip|brrip)\b/i, 'BluRay'],
  [/\b(web[-.\s]?dl|webrip)\b/i, 'WEB-DL'],
  [/\b(hdtv|pdtv|dsr)\b/i, 'HDTV'],
  [/\b(dvdrip|dvd5|dvd9)\b/i, 'DVDRip'],
];

const HDR_MAP: Array<[RegExp, string]> = [
  [/\b(dolby[-.\s]?vision|dovi|dv)\b/i, 'Dolby Vision'],
  [/\b(hdr10\+|hdr10plus)\b/i, 'HDR10+'],
  [/\b(hdr10|hdr)\b/i, 'HDR'],
];

const AUDIO_CODEC_MAP: Array<[RegExp, string]> = [
  [/\b(atmos)\b/i, 'atmos'],
  [/\b(truehd)\b/i, 'truehd'],
  [/\b(dts[-.\s]?hd[-.\s]?ma)\b/i, 'dts-hd ma'],
  [/\b(dts[-.\s]?hd|dts[-.\s]?x)\b/i, 'dts-hd'],
  [/\b(dts)\b/i, 'dts'],
  [/\b(ddp5\.1|eac3|dd\+)\b/i, 'eac3'],
  [/\b(ac3|dd5\.1)\b/i, 'ac3'],
  [/\b(flac)\b/i, 'flac'],
  [/\b(aac)\b/i, 'aac'],
  [/\b(opus)\b/i, 'opus'],
  [/\b(mp3)\b/i, 'mp3'],
];

const EDITION_MAP: Array<[RegExp, string]> = [
  [/\b(director'?s[-.\s]?cut)\b/i, "Director's Cut"],
  [/\b(extended[-.\s]?(?:cut|edition)?)\b/i, 'Extended'],
  [/\b(remastered|remaster)\b/i, 'Remastered'],
  [/\b(theatrical[-.\s]?(?:cut)?)\b/i, 'Theatrical'],
  [/\b(uncut|unrated)\b/i, 'Uncut'],
  [/\b(criterion[-.\s]?(?:edition)?)\b/i, 'Criterion'],
  [/\b(imax[-.\s]?(?:edition)?)\b/i, 'IMAX'],
];

const SPECIAL_REGEX = /(?:^|[\s._\-[\](])(?:sp\s*0?(\d{1,3})|ova\s*0?(\d{1,3})?|oad\s*0?(\d{1,3})?|special\s*0?(\d{1,3})?|ncop\s*0?(\d{1,3})?|nced\s*0?(\d{1,3})?)(?:[\s._\-[\])]|$)/i;

const CHINESE_DIGITS: Record<string, number> = {
  一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10,
};

function parseChineseNumber(val: string): number | undefined {
  const trimmed = val.trim();
  if (/^\d+$/.test(trimmed)) return parseInt(trimmed, 10);
  if (CHINESE_DIGITS[trimmed] !== undefined) return CHINESE_DIGITS[trimmed];
  const teens = /^十([一二三四五六七八九])$/.exec(trimmed);
  if (teens) return 10 + CHINESE_DIGITS[teens[1]];
  const tens = /^([一二三四五六七八九])十([一二三四五六七八九])?$/.exec(trimmed);
  if (tens) return CHINESE_DIGITS[tens[1]] * 10 + (tens[2] ? CHINESE_DIGITS[tens[2]] : 0);
  return undefined;
}

export function parseMediaFilename(filename: string): ParsedMediaFilename {
  const rawName = filename.trim();

  // 1. 扩展名
  const extMatch = EXTENSION_REGEX.exec(rawName);
  const container = extMatch ? extMatch[1].toLowerCase() : undefined;
  let working = rawName.replace(EXTENSION_REGEX, '');

  // 2. 提取发布组 (形如 -Group 或开头的 [Group])
  let releaseGroup: string | undefined;
  const trailingGroup = /-(?:([A-Za-z0-9]+))$/.exec(working);
  if (trailingGroup && !/^(10bit|8bit|mkv|mp4|aac|dts)$/i.test(trailingGroup[1])) {
    releaseGroup = trailingGroup[1];
    working = working.slice(0, trailingGroup.index);
  }
  const leadingGroup = /^\[([^\]]+)\]/.exec(working);
  if (leadingGroup && !releaseGroup) {
    releaseGroup = leadingGroup[1].trim();
  }

  // 3. 提取技术参数 (分辨率、视频来源、编码、HDR、音频、版本)
  let resolution: string | undefined;
  for (const [re, val] of RESOLUTION_MAP) {
    if (re.test(working)) {
      resolution = val;
      break;
    }
  }

  let source: string | undefined;
  for (const [re, val] of SOURCE_MAP) {
    if (re.test(working)) {
      source = val;
      break;
    }
  }

  let videoCodec: string | undefined;
  const vidMatch = /\b(x265|h265|h\.265|hevc|x264|h264|h\.264|avc|av1|vc-1|mpeg-4)\b/i.exec(working);
  if (vidMatch) {
    videoCodec = vidMatch[1].toLowerCase().replace(/\./g, '');
  }

  let hdr: string | undefined;
  for (const [re, val] of HDR_MAP) {
    if (re.test(working)) {
      hdr = val;
      break;
    }
  }

  let audioCodec: string | undefined;
  for (const [re, val] of AUDIO_CODEC_MAP) {
    if (re.test(working)) {
      audioCodec = val;
      break;
    }
  }

  let edition: string | undefined;
  for (const [re, val] of EDITION_MAP) {
    if (re.test(working)) {
      edition = val;
      break;
    }
  }

  // 4. 年份提取
  let year: number | undefined;
  const yearMatch = /(?:^|[\s._\-[\](])((?:19|20)\d{2})(?:[\s._\-[\])]|$)/.exec(working);
  if (yearMatch) {
    const parsedYear = parseInt(yearMatch[1], 10);
    if (parsedYear >= 1900 && parsedYear <= 2099) {
      year = parsedYear;
    }
  }

  // 5. 特别篇
  let isSpecial = false;
  let episodeNumber: number | undefined;
  let episodeEndNumber: number | undefined;
  let seasonNumber: number | undefined;

  const spMatch = SPECIAL_REGEX.exec(working);
  if (spMatch) {
    isSpecial = true;
    const ep = spMatch[1] || spMatch[2] || spMatch[3] || spMatch[4] || spMatch[5] || spMatch[6];
    episodeNumber = ep ? parseInt(ep, 10) : 1;
    seasonNumber = 0;
  }

  // 6. 季集提取
  if (!isSpecial) {
    // S01E01-E02 或 S01E01
    const multiEpMatch = /(?:^|[\s._\-[\](])s(\d{1,2})[\s._-]*e(?:p)?(\d{1,4})(?:-(?:e|ep)?(\d{1,4}))?(?:[\s._\-[\])]|$)/i.exec(working);
    if (multiEpMatch) {
      seasonNumber = parseInt(multiEpMatch[1], 10);
      episodeNumber = parseInt(multiEpMatch[2], 10);
      if (multiEpMatch[3]) {
        episodeEndNumber = parseInt(multiEpMatch[3], 10);
      }
    }

    // 1x02
    if (seasonNumber === undefined) {
      const xMatch = /(?:^|[\s._\-[\](])(\d{1,2})x(\d{1,4})(?:[\s._\-[\])]|$)/i.exec(working);
      if (xMatch) {
        seasonNumber = parseInt(xMatch[1], 10);
        episodeNumber = parseInt(xMatch[2], 10);
      }
    }

    // 中文：第X季 第Y集
    if (seasonNumber === undefined) {
      const cnSeason = /第\s*(\d{1,2}|[一二三四五六七八九十]{1,3})\s*季/.exec(working);
      if (cnSeason) {
        seasonNumber = parseChineseNumber(cnSeason[1]);
      }
    }

    if (episodeNumber === undefined) {
      const cnEp = /第\s*(\d{1,4}|[一二三四五六七八九十]{1,3})\s*[集话期]/.exec(working);
      if (cnEp) {
        episodeNumber = parseChineseNumber(cnEp[1]);
      }
    }

    // 独立 EP02 / E02
    if (episodeNumber === undefined) {
      const epOnly = /(?:^|[\s._\-[\](])(?:ep?|e)\s*0?(\d{1,4})(?:[\s._\-[\])]|$)/i.exec(working);
      if (epOnly) {
        episodeNumber = parseInt(epOnly[1], 10);
        if (seasonNumber === undefined) seasonNumber = 1;
      }
    }

    // 动漫中括号集数 [01]
    if (episodeNumber === undefined) {
      const bracketEp = /\[(\d{1,4})(?:\(\d+\))?\]/.exec(working);
      if (bracketEp) {
        episodeNumber = parseInt(bracketEp[1], 10);
        if (seasonNumber === undefined) seasonNumber = 1;
      }
    }
  }

  // 7. 清洗标题
  let cleanTitle = working.replace(/^\[[^\]]+\]\s*/, '');
  cleanTitle = cleanTitle.replace(/\[(?:1080p|720p|2160p|4k|bdrip|web-dl|hevc|x264|x265|aac|dts|flac|mkv|mp4)[^\]]*\]/gi, '');
  cleanTitle = cleanTitle.replace(/\((?:1080p|720p|2160p|4k|bdrip|web-dl|hevc|x264|x265|aac|dts|flac)[^)]*\)/gi, '');

  if (year) {
    const idx = cleanTitle.indexOf(String(year));
    if (idx > 0) {
      cleanTitle = cleanTitle.substring(0, idx);
    }
  }

  const sePos = cleanTitle.search(/[sS]\d{1,2}[eE]\d{1,4}|\b\d{1,2}x\d{1,4}\b|第\s*\d+\s*[季集]/);
  if (sePos > 0) {
    cleanTitle = cleanTitle.substring(0, sePos);
  }

  cleanTitle = cleanTitle
    .replace(/[._]/g, ' ')
    .replace(/[()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleanTitle) {
    cleanTitle = working;
  }

  let kind: 'movie' | 'episode' | 'special';
  if (isSpecial) {
    kind = 'special';
  } else if (episodeNumber !== undefined) {
    kind = 'episode';
  } else {
    kind = 'movie';
  }

  return {
    rawName,
    cleanTitle,
    year,
    seasonNumber,
    episodeNumber,
    episodeEndNumber,
    isSpecial,
    kind,
    resolution,
    source,
    videoCodec,
    audioCodec,
    hdr,
    edition,
    releaseGroup,
    container,
  };
}
