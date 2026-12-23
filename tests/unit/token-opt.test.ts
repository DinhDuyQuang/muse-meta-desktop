import { describe, expect, it } from 'vitest';
import { buildCompactTagHint, SentAttachmentTracker } from '../../src/shared/token-opt';

describe('SentAttachmentTracker', () => {
  it('deduplicates unchanged analysis in the same session and re-sends on version or session change', () => {
    const t = new SentAttachmentTracker();
    expect(t.hasSent('s1', 'a1', 'hash1:1')).toBe(false);
    t.markSent('s1', 'a1', 'hash1:1');
    expect(t.hasSent('s1', 'a1', 'hash1:1')).toBe(true);
    // Version or hash changed -> must re-send
    expect(t.hasSent('s1', 'a1', 'hash1:2')).toBe(false);
    expect(t.hasSent('s1', 'a1', 'hash2:1')).toBe(false);
    // Different session -> must send
    expect(t.hasSent('s2', 'a1', 'hash1:1')).toBe(false);

    t.clearSession('s1');
    expect(t.hasSent('s1', 'a1', 'hash1:1')).toBe(false);
  });
});

describe('buildCompactTagHint', () => {
  it('returns a diff-first hint only when >= 3 mentions include a git-changed file', () => {
    const changed = new Set(['src/a.ts']);
    expect(buildCompactTagHint(['src/a.ts', 'src/b.ts'], changed)).toBe('');
    expect(buildCompactTagHint(['src/x.ts', 'src/y.ts', 'src/z.ts'], changed)).toBe('');
    expect(buildCompactTagHint(['src/a.ts', 'src/y.ts', 'src/z.ts'], changed)).toContain('git diff');
  });
});
