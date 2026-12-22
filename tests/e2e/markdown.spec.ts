import { expect, test } from '@playwright/test';
import { launchApp, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

const CODE = 'export function tong(a: number, b: number) {\n  return a + b; // cộng\n}';
// The echo provider answers "echo: <prompt>", so the first line is a plain paragraph.
const PROMPT = [
  'Kết quả:',
  '',
  '## Báo cáo kiểm thử',
  '',
  '| Tệp | Dòng |',
  '| :--- | ---: |',
  '| a.ts | 10 |',
  '',
  '> Ghi chú quan trọng',
  '',
  '```ts',
  CODE,
  '```',
  '',
  'Xem [tài liệu](https://example.com/tai-lieu), [http](http://example.com) và [js](javascript:alert(1)).',
  '',
  '<script>window.__pwned = 1</script><img src=x onerror="window.__pwned = 2">',
].join('\n');

test('CHAT-02: chat Markdown renders tables, quotes and highlighted code, copies code exactly, opens only https links, runs no HTML', async () => {
  run = await launchApp();
  const { app, page } = run;
  await waitForHostReady(page);
  // Keep the real clipboard and browser out of it: record what main would copy/open.
  await app.evaluate(({ clipboard, shell }) => {
    const g = globalThis as unknown as { __copied: string[]; __opened: string[] };
    g.__copied = [];
    g.__opened = [];
    clipboard.writeText = (async (t: string) => void g.__copied.push(t)) as unknown as typeof clipboard.writeText;
    shell.openExternal = (async (u: string) => void g.__opened.push(u)) as typeof shell.openExternal;
  });

  await page.locator('.new-session').click();
  await page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' }).getByRole('button', { name: 'Tạo' }).click();
  const box = page.getByRole('textbox', { name: 'Soạn tin nhắn' });
  await expect(box).toBeEnabled();
  await box.fill(PROMPT);
  await box.press('Enter');

  // The echo answer carries the prompt: the agent message is rendered Markdown.
  const answer = page.locator('.msg.agent').filter({ has: page.locator('table') }).last();
  await expect(answer).toBeVisible({ timeout: 30_000 });
  await expect(answer.locator('h2')).toHaveText('Báo cáo kiểm thử');
  await expect(answer.locator('.md-table th')).toHaveText(['Tệp', 'Dòng']);
  await expect(answer.locator('.md-table td').last()).toHaveCSS('text-align', 'right');
  await expect(answer.locator('blockquote')).toContainText('Ghi chú quan trọng');
  const block = answer.locator('.codeblock');
  await expect(block.locator('.codeblock-lang')).toHaveText('ts');
  expect(await block.locator('pre code span[class^="hljs-"]').count()).toBeGreaterThan(0);
  // Highlight colours come from the theme: a keyword is not drawn in the plain text colour.
  const colours = await block.evaluate((el) => {
    const kw = el.querySelector('.hljs-keyword');
    return { kw: kw ? getComputedStyle(kw).color : '', text: getComputedStyle(el.querySelector('pre')!).color };
  });
  expect(colours.kw).not.toBe('');
  expect(colours.kw).not.toBe(colours.text);

  await block.getByRole('button', { name: 'Sao chép mã' }).click();
  await expect(block.getByRole('button', { name: 'Đã sao chép mã' })).toBeVisible();
  await expect.poll(() => app.evaluate(() => (globalThis as unknown as { __copied: string[] }).__copied)).toEqual([CODE]);

  // Links: https opens through the shell; http and javascript: are plain text.
  await answer.getByRole('link', { name: 'tài liệu' }).click();
  await expect.poll(() => app.evaluate(() => (globalThis as unknown as { __opened: string[] }).__opened)).toEqual(['https://example.com/tai-lieu']);
  await expect(answer.getByRole('link')).toHaveCount(1);
  for (const name of ['http', 'js']) {
    const off = answer.locator('.md-link-off', { hasText: name });
    await expect(off).toHaveCount(1);
    await off.click();
  }
  expect(await app.evaluate(() => (globalThis as unknown as { __opened: string[] }).__opened)).toEqual(['https://example.com/tai-lieu']);

  // Raw HTML is text; nothing ran and the window did not navigate.
  await expect(answer).toContainText('<script>');
  expect(await answer.locator('script, img').count()).toBe(0);
  expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
  expect(page.url()).not.toContain('example.com');
  // Wide tables scroll inside their frame instead of widening the chat.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
