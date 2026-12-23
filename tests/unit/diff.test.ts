import { describe, expect, it } from 'vitest';
import { buildSideBySide, langForPath, parseUnifiedDiff } from '../../src/shared/diff';

describe('parseUnifiedDiff', () => {
  it('returns empty for blank input', () => {
    const res = parseUnifiedDiff('');
    expect(res.empty).toBe(true);
    expect(res.binary).toBe(false);
    expect(res.hunks).toHaveLength(0);
  });

  it('detects binary diff markers', () => {
    const res = parseUnifiedDiff('diff --git a/img.png b/img.png\nBinary files a/img.png and b/img.png differ\n');
    expect(res.binary).toBe(true);
    expect(res.empty).toBe(false);
  });

  it('parses hunks, line numbers, no-newline marker, and +/- counts', () => {
    const raw = [
      'diff --git a/src/a.ts b/src/a.ts',
      'index 1111111..2222222 100644',
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -1,4 +1,5 @@',
      ' const a = 1;',
      '-const b = 2;',
      '+const b = 20;',
      '+const c = 30;',
      ' export { a };',
      '\\ No newline at end of file',
    ].join('\n');

    const res = parseUnifiedDiff(raw);
    expect(res.binary).toBe(false);
    expect(res.empty).toBe(false);
    expect(res.additions).toBe(2);
    expect(res.deletions).toBe(1);
    expect(res.oldPath).toBe('a/src/a.ts');
    expect(res.newPath).toBe('b/src/a.ts');
    expect(res.hunks).toHaveLength(1);

    const lines = res.hunks[0].lines;
    expect(lines[0]).toEqual({ kind: 'context', text: 'const a = 1;', oldLine: 1, newLine: 1 });
    expect(lines[1]).toEqual({ kind: 'del', text: 'const b = 2;', oldLine: 2, newLine: null });
    expect(lines[2]).toEqual({ kind: 'add', text: 'const b = 20;', oldLine: null, newLine: 2 });
    expect(lines[3]).toEqual({ kind: 'add', text: 'const c = 30;', oldLine: null, newLine: 3 });
    expect(lines[4]).toEqual({ kind: 'context', text: 'export { a };', oldLine: 3, newLine: 4 });
    expect(lines[5]).toEqual({ kind: 'meta', text: '\\ No newline at end of file', oldLine: null, newLine: null });
  });
});

describe('buildSideBySide', () => {
  it('pairs contiguous deletions and additions and pads unequal blocks', () => {
    const parsed = parseUnifiedDiff([
      '@@ -1,3 +1,4 @@',
      ' line1',
      '-old2',
      '+new2a',
      '+new2b',
      ' line3',
    ].join('\n'));
    const side = buildSideBySide(parsed.hunks);
    expect(side).toHaveLength(1);
    expect(side[0].rows).toHaveLength(4);
    expect(side[0].rows[0].left?.text).toBe('line1');
    expect(side[0].rows[0].right?.text).toBe('line1');
    expect(side[0].rows[1].left?.text).toBe('old2');
    expect(side[0].rows[1].right?.text).toBe('new2a');
    expect(side[0].rows[2].left).toBeNull();
    expect(side[0].rows[2].right?.text).toBe('new2b');
    expect(side[0].rows[3].left?.text).toBe('line3');
  });
});

describe('langForPath', () => {
  it('maps common source extensions and Dockerfile', () => {
    expect(langForPath('src/app.tsx')).toBe('typescript');
    expect(langForPath('scripts/run.ps1')).toBe('powershell');
    expect(langForPath('docker/Dockerfile')).toBe('dockerfile');
    expect(langForPath('unknown.xyz')).toBeNull();
  });
});
