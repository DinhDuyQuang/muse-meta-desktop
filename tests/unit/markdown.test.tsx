// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';

const shell = vi.hoisted(() => ({ copy: vi.fn(async () => undefined), openExternal: vi.fn(async () => undefined) }));
vi.mock('../../src/renderer/api', () => ({ muse: { shell } }));

import { Markdown } from '../../src/renderer/components/Markdown';

beforeEach(() => {
  shell.copy.mockClear();
  shell.openExternal.mockClear();
});
afterEach(cleanup);

describe('Markdown: GFM blocks', () => {
  it('renders headings, lists, task lists, tables, blockquotes, inline code and rules', () => {
    const { container } = render(
      <Markdown
        text={[
          '# Một',
          '## Hai',
          '### Ba',
          '',
          'Đoạn có `mã` và **đậm**.',
          '',
          '- a',
          '  1. b',
          '- [x] xong',
          '',
          '> trích dẫn',
          '',
          '---',
          '',
          '| Tệp | Dòng |',
          '| :--- | ---: |',
          '| a.ts | 10 |',
        ].join('\n')}
      />,
    );
    expect(container.querySelector('h1')?.textContent).toBe('Một');
    expect(container.querySelector('h2')?.textContent).toBe('Hai');
    expect(container.querySelector('h3')?.textContent).toBe('Ba');
    expect(container.querySelector('p > code')?.textContent).toBe('mã');
    expect(container.querySelector('ul ol li')?.textContent).toBe('b');
    expect(container.querySelector('.task-list-item input[type="checkbox"]')).not.toBeNull();
    expect(container.querySelector('blockquote')?.textContent?.trim()).toBe('trích dẫn');
    expect(container.querySelector('hr')).not.toBeNull();
    const table = container.querySelector('.md-table > table');
    expect(table).not.toBeNull();
    expect([...table!.querySelectorAll('th')].map((th) => th.textContent)).toEqual(['Tệp', 'Dòng']);
    expect((table!.querySelector('td:last-child') as HTMLElement).style.textAlign).toBe('right');
  });
});

describe('Markdown: code blocks', () => {
  const code = 'const a = "x";\n\tif (a) {\n  return `${a}  `;   \n}\n\n// hết';

  it('highlights a known language and copies the exact source text', () => {
    const { container, getByRole } = render(<Markdown text={'```ts\n' + code + '\n```'} />);
    const block = container.querySelector('.codeblock')!;
    expect(block.querySelector('.codeblock-lang')?.textContent).toBe('ts');
    expect(block.querySelector('pre code.hljs')).not.toBeNull();
    expect(block.querySelectorAll('pre code span[class^="hljs-"]').length).toBeGreaterThan(0);
    expect(block.querySelector('pre code')?.textContent).toBe(code + '\n');
    fireEvent.click(getByRole('button', { name: 'Sao chép mã' }));
    expect(shell.copy).toHaveBeenCalledWith(code);
    expect(getByRole('button', { name: 'Đã sao chép mã' })).toBeTruthy();
  });

  it('highlights PowerShell and keeps unknown languages and plain fences as text', () => {
    const { container } = render(<Markdown text={'```powershell\nGet-ChildItem -Recurse\n```\n\n```khonglangnao\nx = 1\n```\n\n```\nplain\n```'} />);
    const blocks = [...container.querySelectorAll('.codeblock')];
    expect(blocks).toHaveLength(3);
    expect(blocks[0].querySelectorAll('span[class^="hljs-"]').length).toBeGreaterThan(0);
    expect(blocks[1].querySelector('.codeblock-lang')?.textContent).toBe('khonglangnao');
    expect(blocks[1].querySelector('pre code')?.textContent).toBe('x = 1\n');
    expect(blocks[2].querySelector('.codeblock-lang')?.textContent).toBe('text');
    fireEvent.click(blocks[2].querySelector('button')!);
    expect(shell.copy).toHaveBeenCalledWith('plain');
  });
});

describe('Markdown: untrusted content', () => {
  it('never creates script, iframe, img, style or event-handler elements from raw HTML', () => {
    const evil = [
      '<script>window.__pwned = 1</script>',
      '<img src=x onerror="window.__pwned = 2">',
      '<iframe src="https://evil.example"></iframe>',
      '<a href="javascript:alert(1)" onclick="alert(1)">bấm</a>',
      '<style>body{display:none}</style>',
      '<div onmouseover="alert(1)">di chuột</div>',
      '![ảnh](https://evil.example/track.png)',
      '<svg onload="alert(1)"></svg>',
    ].join('\n\n');
    const { container } = render(<Markdown text={evil} />);
    for (const sel of ['script', 'iframe', 'img', 'style', 'svg', 'div[onmouseover]', '[onerror]', '[onclick]', '[onload]', 'a']) {
      expect(container.querySelector(`.md ${sel}`), sel).toBeNull();
    }
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
    // Raw HTML is shown as text, the Markdown image as a placeholder.
    expect(container.textContent).toContain('<script>');
    expect(container.textContent).toContain('[ảnh: ảnh]');
  });

  it('opens only https links, through the shell bridge', () => {
    const { container, getByText } = render(
      <Markdown
        text={[
          '[an toàn](https://example.com/a)',
          '[http](http://example.com)',
          '[js](javascript:alert(1))',
          '[data](data:text/html;base64,PHNjcmlwdD4=)',
          '[file](file:///C:/x.exe)',
          '[tệp](src/main/index.ts)',
          '[lừa](https://good.example@evil.example/)',
          'https://auto.example/x',
        ].join(' ')}
      />,
    );
    const anchors = [...container.querySelectorAll('a')];
    expect(anchors.map((a) => a.getAttribute('href'))).toEqual(['https://example.com/a', 'https://auto.example/x']);
    const click = fireEvent.click(getByText('an toàn'));
    expect(click).toBe(false); // default navigation prevented
    expect(shell.openExternal).toHaveBeenCalledWith('https://example.com/a');
    for (const text of ['http', 'js', 'data', 'file', 'tệp', 'lừa']) {
      const el = getByText(text);
      expect(el.tagName).toBe('SPAN');
      expect(el.className).toBe('md-link-off');
      fireEvent.click(el);
    }
    expect(shell.openExternal).toHaveBeenCalledTimes(1);
  });
});

describe('Markdown: streaming', () => {
  const answer = [
    '## Kế hoạch',
    '',
    'Các bước:',
    '',
    '1. Đọc mã',
    '2. Sửa lỗi',
    '',
    '| Tệp | Thay đổi |',
    '| --- | --- |',
    '| a.ts | +3 |',
    '| b.ts | −1 |',
    '',
    '```ts',
    'export function f(x: number) {',
    '  return x * 2;',
    '}',
    '```',
    '',
    '> Xong.',
  ].join('\n');

  it('keeps block structure monotonic over every prefix (no table/code flash or jump)', () => {
    const { container, rerender } = render(<Markdown text="" streaming />);
    let tables = 0;
    let blocks = 0;
    let codeText = '';
    for (let i = 1; i <= answer.length; i++) {
      rerender(<Markdown text={answer.slice(0, i)} streaming />);
      const t = container.querySelectorAll('table').length;
      const b = container.querySelectorAll('.codeblock').length;
      expect(t, `tables at ${i}`).toBeGreaterThanOrEqual(tables);
      expect(b, `code blocks at ${i}`).toBeGreaterThanOrEqual(blocks);
      // Fence markers never leak into the paragraph text or the code.
      for (const p of container.querySelectorAll('p')) expect(p.textContent, `paragraph at ${i}`).not.toMatch(/`/);
      const code = container.querySelector('.codeblock pre code')?.textContent ?? '';
      expect(code, `code at ${i}`).not.toMatch(/`/);
      if (b) {
        expect(code.startsWith(codeText.replace(/\n$/, '')), `code grows at ${i}`).toBe(true);
        codeText = code;
      }
      tables = t;
      blocks = b;
    }
    expect(tables).toBe(1);
    expect(blocks).toBe(1);
    const streamed = container.innerHTML;
    rerender(<Markdown text={answer} />);
    expect(container.innerHTML).toBe(streamed);
  });

  it('shows a table as soon as its header row arrives', () => {
    const { container } = render(<Markdown text={'Bảng:\n\n| Tên | Giá |'} streaming />);
    expect([...container.querySelectorAll('th')].map((th) => th.textContent)).toEqual(['Tên', 'Giá']);
    const done = render(<Markdown text={'Bảng:\n\n| Tên | Giá |'} />);
    expect(done.container.querySelector('table')).toBeNull();
  });
});
