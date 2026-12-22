import { describe, expect, it } from 'vitest';
import { classify, pick, type AutoInput } from '../../src/renderer/auto-model';
import { defaultAutoModel, sanitizeAutoModel } from '../../src/shared/auto-model';

type Catalog = Parameters<typeof pick>[2];

describe('classify', () => {
  const base: AutoInput = { text: '', images: 0, videos: 0, mentions: 0, fromVoice: false };
  const c = (o: Partial<AutoInput>) => classify({ ...base, ...o });

  it.each([
    ['short question -> text', { text: 'Xin chào, hôm nay thế nào?' }, 'text'],
    ['"xin lỗi" is not code', { text: 'Xin lỗi, cảm ơn bạn' }, 'text'],
    ['Vietnamese bug fix -> code', { text: 'Sửa lỗi build giúp tôi' }, 'code'],
    ['coding keyword -> code', { text: 'refactor the parser' }, 'code'],
    ['file name -> code', { text: 'xem file store.ts' }, 'code'],
    ['code fence -> code', { text: '```js\nx()\n```' }, 'code'],
    ['stack trace -> code', { text: 'TypeError: x is undefined' }, 'code'],
    ['long request -> code', { text: 'a'.repeat(401) }, 'code'],
    ['file mentions -> code', { text: 'tóm tắt', mentions: 1 }, 'code'],
    ['image attached -> image', { text: 'đây là gì?', images: 1 }, 'image'],
    ['video wins over image', { text: 'mô tả', images: 1, videos: 1 }, 'video'],
    ['voice wins over code words', { text: 'sửa lỗi', fromVoice: true }, 'voice'],
  ] as [string, Partial<AutoInput>, string][])('%s', (_label, input, want) => {
    expect(c(input)).toBe(want);
  });
});

describe('pick', () => {
  const rules = defaultAutoModel().rules;
  const catalog = {
    models: [
      { modelId: 'muse-wonder-1.0', variants: ['low', 'medium', 'high'] },
      { modelId: 'muse-spark-1.3', variants: { unknown: true } },
    ],
  } as unknown as Catalog;
  const fb = { model: 'muse-spark-1.3', effort: 'medium' };

  it('code -> wonder/high', () => {
    const p = pick('code', rules, catalog, fb);
    expect([p.modelId, p.effort, p.fallback]).toEqual(['muse-wonder-1.0', 'high', false]);
  });

  it('text -> spark/medium (non-array variants tolerated)', () => {
    const p = pick('text', rules, catalog, fb);
    expect([p.modelId, p.effort]).toEqual(['muse-spark-1.3', 'medium']);
  });

  it('missing model falls back to the Desktop default', () => {
    const p = pick('image', { ...rules, image: { model: 'gone-model', effort: 'high' } }, catalog, fb);
    expect([p.modelId, p.effort, p.fallback]).toEqual(['muse-spark-1.3', 'medium', true]);
  });

  it('no usable model keeps the session model', () => {
    const p = pick('image', { ...rules, image: { model: 'gone-model', effort: 'high' } }, { models: [{ modelId: 'echo' }] } as unknown as Catalog, fb);
    expect(p.modelId).toBeNull();
    expect(p.fallback).toBe(true);
  });

  it('clamps an effort outside the model variants', () => {
    expect(pick('code', { ...rules, code: { model: 'muse-wonder-1.0', effort: 'ultra' } }, catalog, fb).effort).toBe('medium');
  });

  it('uses the rule as is when there is no catalog yet', () => {
    expect(pick('video', rules, null, fb).modelId).toBe('muse-wonder-1.0');
  });
});

describe('sanitizeAutoModel', () => {
  it('drops unknown kinds and fills invalid effort and missing kinds from defaults', () => {
    const s = sanitizeAutoModel({ enabled: true, rules: { code: { model: 'x-1', effort: 'bogus' }, junk: { model: 'y', effort: 'low' } } });
    expect(s.enabled).toBe(true);
    expect(s.rules.code).toMatchObject({ model: 'x-1', effort: 'high' });
    expect('junk' in s.rules).toBe(false);
    expect(s.rules.voice.model).toBe('muse-spark-1.3');
  });

  it('returns defaults for a non-object', () => {
    expect(sanitizeAutoModel('nope').enabled).toBe(false);
    expect(Object.keys(sanitizeAutoModel(null).rules)).toHaveLength(5);
  });
});
