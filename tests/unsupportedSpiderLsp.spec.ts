import { describe, expect, it } from 'vitest';
import { UnsupportedSpider } from '../src/engine/spider/UnsupportedSpider';
import { Spider, type SpiderInit } from '../src/engine/spider/Spider';
import { SourceProblemError } from '../src/engine/spider/errors';

function createSpider(initOverrides: Partial<SpiderInit> = {}): Spider {
  const init: SpiderInit = {
    key: 'test-key',
    api: 'test-api',
    ext: 'test-ext',
    jar: 'test-jar',
    host: {} as any,
    ...initOverrides,
  };
  return new UnsupportedSpider(init, 'UNSUPPORTED_PY', 'Python runtime is missing');
}

describe('UnsupportedSpider Liskov Substitution Principle (LSP)', () => {
  it('polymorphically behaves as a Spider and reports support status accurately', () => {
    const spider: Spider = createSpider();

    expect(spider).toBeInstanceOf(Spider);
    expect(spider.isSupported()).toBe(false);

    const status = spider.getSupportStatus();
    expect(status.supported).toBe(false);
    expect(status.reason).toBe('UNSUPPORTED_PY');
    expect(status.message).toContain('Python');
  });

  it('safely exposes safeExecute without throwing uncaught exceptions', () => {
    const unsupported = createSpider() as UnsupportedSpider;
    const result = unsupported.safeExecute('homeContent');

    expect(result.ok).toBe(false);
    expect(result.error).toBeInstanceOf(SourceProblemError);
    expect(result.error.code).toBe('PY_UNSUPPORTED');
  });

  it('preserves SourceProblemError on execution for domain error propagation', () => {
    const spider: Spider = createSpider();
    expect(() => spider.homeContent(true)).toThrow(SourceProblemError);
  });
});
