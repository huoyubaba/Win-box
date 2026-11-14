import { describe, it, expect } from 'vitest';
import { parseMediaTitle } from '../src/shared/titleParser';

describe('titleParser', () => {
  it('parses typical PT release title with resolution, codec, audio and season', () => {
    const raw = '庆余年.第二季.Joy.of.Life.S02.2024.2160p.WEB-DL.H265.AAC-HDS';
    const parsed = parseMediaTitle(raw);
    expect(parsed.cleanTitle).toBe('庆余年');
    expect(parsed.originalTitle).toBe('Joy of Life');
    expect(parsed.year).toBe(2024);
    expect(parsed.season).toBe(2);
    expect(parsed.resolution).toBe('4K');
    expect(parsed.codec).toBe('H265');
    expect(parsed.source).toBe('WEBDL');
    expect(parsed.searchKeyword).toBe('庆余年');
  });

  it('parses Chinese episode range and tags in square brackets', () => {
    const raw = '繁花 [第01-30集全] [4K 60fps HDR 国粤双语中字] [2023] [腾讯热播]';
    const parsed = parseMediaTitle(raw);
    expect(parsed.cleanTitle).toBe('繁花');
    expect(parsed.episodeRange).toEqual([1, 30]);
    expect(parsed.year).toBe(2023);
    expect(parsed.resolution).toBe('4K');
    expect(parsed.tags).toContain('60fps');
    expect(parsed.tags).toContain('HDR');
    expect(parsed.searchKeyword).toBe('繁花');
  });

  it('parses Western movie with edition and audio channels', () => {
    const raw = '沙丘2 Dune.Part.Two.2024.1080p.BluRay.x264.DTS-HD.MA.5.1';
    const parsed = parseMediaTitle(raw);
    expect(parsed.cleanTitle).toBe('沙丘2');
    expect(parsed.originalTitle).toBe('Dune Part Two');
    expect(parsed.year).toBe(2024);
    expect(parsed.resolution).toBe('1080p');
    expect(parsed.codec).toBe('X264');
    expect(parsed.source).toBe('BLURAY');
    expect(parsed.searchKeyword).toBe('沙丘2');
  });

  it('parses single episode number for ongoing anime / drama', () => {
    const raw = '凡人修仙传 第199集 1080P 超清版';
    const parsed = parseMediaTitle(raw);
    expect(parsed.cleanTitle).toBe('凡人修仙传');
    expect(parsed.episode).toBe(199);
    expect(parsed.resolution).toBe('1080p');
    expect(parsed.searchKeyword).toBe('凡人修仙传');
  });

  it('handles empty or clean inputs gracefully', () => {
    expect(parseMediaTitle('')).toEqual({ cleanTitle: '', tags: [], searchKeyword: '' });
    const simple = parseMediaTitle('流浪地球');
    expect(simple.cleanTitle).toBe('流浪地球');
    expect(simple.searchKeyword).toBe('流浪地球');
  });
});
