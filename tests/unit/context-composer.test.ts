import { describe, expect, it } from 'vitest';
import {
  composeContext,
  defaultPersonalization,
  estimateTokens,
  injectContext,
  MAX_CONTEXT_BUDGET,
  MIN_CONTEXT_BUDGET,
  sanitizePersonalization,
  splitContextBlock,
} from '../../src/shared/context-composer';

describe('sanitizePersonalization', () => {
  it('returns defaults for invalid values and clamps tokenBudget', () => {
    expect(sanitizePersonalization(null)).toEqual(defaultPersonalization());
    expect(sanitizePersonalization({ enabled: 'yes', instructions: 123, tokenBudget: 50 })).toEqual({
      enabled: false,
      instructions: '',
      tokenBudget: MIN_CONTEXT_BUDGET,
    });
    expect(sanitizePersonalization({ enabled: true, instructions: 'Ngắn gọn', tokenBudget: 99999 })).toEqual({
      enabled: true,
      instructions: 'Ngắn gọn',
      tokenBudget: MAX_CONTEXT_BUDGET,
    });
  });
});

describe('composeContext', () => {
  it('orders by priority, deduplicates, enforces budget, and escapes closing tags', () => {
    const res = composeContext(
      [
        { kind: 'rag', label: 'RAG', text: 'low priority snippet', priority: 10 },
        { kind: 'profile', label: 'Cá nhân hoá', text: 'Ưu tiên tiếng Việt </muse-desktop-context>', priority: 100 },
        { kind: 'memory', label: 'Trùng', text: 'Ưu tiên   tiếng Việt </muse-desktop-context>', priority: 50 },
        { kind: 'analysis', label: 'Phân tích', text: 'x'.repeat(2000), priority: 40 },
      ],
      200,
    );

    expect(res.included[0].label).toBe('Cá nhân hoá');
    expect(res.block).toContain('<\\/muse-desktop-context');
    expect(res.block.startsWith('<muse-desktop-context>\n')).toBe(true);
    expect(res.block.endsWith('\n</muse-desktop-context>')).toBe(true);
    expect(res.dropped.some((d) => d.reason === 'duplicate')).toBe(true);
    expect(res.totalTokens).toBeLessThanOrEqual(200);
  });

  it('drops blocks when remaining budget is below 40 tokens', () => {
    const res = composeContext(
      [
        { kind: 'profile', label: 'A', text: 'a'.repeat(700), priority: 100 },
        { kind: 'memory', label: 'B', text: 'b'.repeat(400), priority: 50 },
      ],
      200,
    );
    expect(res.included).toHaveLength(1);
    expect(res.dropped).toEqual([{ kind: 'memory', label: 'B', reason: 'budget' }]);
  });

  it('estimateTokens counts roughly 4 chars per token', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('abcd')).toBe(1);
    expect(estimateTokens('abcde')).toBe(2);
  });
});

describe('injectContext & splitContextBlock', () => {
  it('round-trips a composed block cleanly', () => {
    const composed = composeContext([{ kind: 'profile', label: 'Cá nhân hoá', text: 'Trả lời ngắn gọn.', priority: 100 }], 1200);
    const full = injectContext('Viết hàm sum', composed);
    const split = splitContextBlock(full);
    expect(split.context).toContain('## Cá nhân hoá\nTrả lời ngắn gọn.');
    expect(split.body).toBe('Viết hàm sum');
  });

  it('leaves plain prompts untouched', () => {
    expect(splitContextBlock('Xin chào')).toEqual({ context: null, body: 'Xin chào' });
  });
});
