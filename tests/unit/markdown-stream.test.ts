import { describe, expect, it } from 'vitest';
import { safeExternalUrl, stabilizeStreaming, tableCells } from '../../src/renderer/markdown-stream';

describe('stabilizeStreaming: code fences', () => {
  it('leaves finished Markdown untouched (same string)', () => {
    const done = '# Tiêu đề\n\n```ts\nconst a = 1;\n```\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n';
    expect(stabilizeStreaming(done)).toBe(done);
    expect(stabilizeStreaming('')).toBe('');
    expect(stabilizeStreaming('chỉ là chữ')).toBe('chỉ là chữ');
  });

  it('closes an open backtick fence with the same length', () => {
    expect(stabilizeStreaming('Ví dụ:\n```ts\nconst a = 1;')).toBe('Ví dụ:\n```ts\nconst a = 1;\n```');
    expect(stabilizeStreaming('````md\n```\nlồng nhau\n')).toBe('````md\n```\nlồng nhau\n````\n');
  });

  it('closes a tilde fence and keeps the opener indentation (fence in a list item)', () => {
    expect(stabilizeStreaming('~~~\nx')).toBe('~~~\nx\n~~~');
    expect(stabilizeStreaming('1. Chạy:\n   ```sh\n   npm test')).toBe('1. Chạy:\n   ```sh\n   npm test\n   ```');
  });

  it('closes a fence whose opener has just arrived', () => {
    expect(stabilizeStreaming('```python')).toBe('```python\n```');
    expect(stabilizeStreaming('```python\n')).toBe('```python\n```\n');
  });

  it('drops a half-typed closing marker instead of showing it as code', () => {
    expect(stabilizeStreaming('```js\nf();\n``')).toBe('```js\nf();\n```');
    expect(stabilizeStreaming('```js\nf();\n`')).toBe('```js\nf();\n```');
  });

  it('drops a half-typed opening marker outside a fence', () => {
    expect(stabilizeStreaming('Đoạn văn.\n\n``')).toBe('Đoạn văn.\n');
    expect(stabilizeStreaming('Đoạn văn.\n~')).toBe('Đoạn văn.');
  });

  it('does not treat a shorter or different marker as the close', () => {
    expect(stabilizeStreaming('````\n```\nvẫn trong code')).toBe('````\n```\nvẫn trong code\n````');
    expect(stabilizeStreaming('```\n~~~\nx')).toBe('```\n~~~\nx\n```');
  });

  it('ignores a backtick line whose info string has a backtick (inline code, not a fence)', () => {
    const s = '```a`b```\nchữ thường';
    expect(stabilizeStreaming(s)).toBe(s);
  });

  it('handles CRLF text', () => {
    expect(stabilizeStreaming('```ts\r\nconst a = 1;\r\n')).toBe('```ts\r\nconst a = 1;\r\n```\n');
  });
});

describe('stabilizeStreaming: tables', () => {
  it('adds a delimiter row under a header that has no delimiter yet', () => {
    expect(stabilizeStreaming('Bảng giá:\n\n| Tên | Giá |')).toBe('Bảng giá:\n\n| Tên | Giá |\n| --- | --- |');
    expect(stabilizeStreaming('| Tên | Giá |\n')).toBe('| Tên | Giá |\n| --- | --- |\n');
  });

  it('counts the cells of a header still being typed', () => {
    expect(stabilizeStreaming('| Tên | Gi')).toBe('| Tên | Gi\n| --- | --- |');
  });

  it('replaces a half-typed delimiter row', () => {
    expect(stabilizeStreaming('| a | b | c |\n|---|--')).toBe('| a | b | c |\n| --- | --- | --- |');
    expect(stabilizeStreaming('| a | b |\n|')).toBe('| a | b |\n| --- | --- |');
  });

  it('keeps a finished delimiter row with its alignment', () => {
    const s = '| a | b |\n|:--|--:|';
    expect(stabilizeStreaming(s)).toBe(s);
  });

  it('leaves tables with rows, prose with pipes, quoted tables and tables in code alone', () => {
    const rows = '| a | b |\n| --- | --- |\n| 1 |';
    expect(stabilizeStreaming(rows)).toBe(rows);
    expect(stabilizeStreaming('a | b')).toBe('a | b');
    expect(stabilizeStreaming('> | a | b |')).toBe('> | a | b |');
    expect(stabilizeStreaming('|')).toBe('|');
    expect(stabilizeStreaming('```\n| a | b |\n```')).toBe('```\n| a | b |\n```');
  });

  it('only looks at the last block', () => {
    expect(stabilizeStreaming('| x |\n\nĐoạn sau')).toBe('| x |\n\nĐoạn sau');
  });

  it('tableCells ignores escaped pipes and the outer pipes', () => {
    expect(tableCells('| a \\| b | c |')).toEqual(['a \\| b', 'c']);
    expect(tableCells('a | b')).toEqual(['a', 'b']);
  });
});

describe('stabilizeStreaming: every prefix of a long answer', () => {
  const answer = [
    '## Kết quả',
    '',
    'Danh sách:',
    '',
    '- một',
    '- hai',
    '',
    '| Tệp | Dòng |',
    '| :--- | ---: |',
    '| a.ts | 10 |',
    '',
    '```ts',
    'export const x = 1;',
    '```',
    '',
    '> Ghi chú cuối.',
    '',
  ].join('\n');

  it('never leaves a fence open and is the identity on the full answer', () => {
    for (let i = 1; i <= answer.length; i++) {
      const out = stabilizeStreaming(answer.slice(0, i));
      const fences = out.split('\n').filter((l) => /^\s*```/.test(l)).length;
      expect(fences % 2, `prefix ${i}`).toBe(0);
    }
    expect(stabilizeStreaming(answer)).toBe(answer);
  });
});

describe('safeExternalUrl', () => {
  it('accepts absolute https URLs', () => {
    expect(safeExternalUrl('https://example.com/a?b=1#c')).toBe('https://example.com/a?b=1#c');
    expect(safeExternalUrl('HTTPS://Example.com')).toBe('https://example.com/');
  });

  it('refuses every other scheme, relative paths and credentials', () => {
    for (const bad of [
      undefined,
      null,
      '',
      'http://example.com',
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      ' javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'file:///C:/Windows/System32/calc.exe',
      'mailto:a@b.c',
      'muse-media://library/x',
      '//evil.example/x',
      '/etc/passwd',
      'src/main/index.ts',
      '#user-content-fn-1',
      'https://good.example@evil.example/',
      'https://user:pass@example.com/',
    ]) {
      expect(safeExternalUrl(bad), String(bad)).toBeNull();
    }
  });
});
