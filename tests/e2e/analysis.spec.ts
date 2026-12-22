import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AnalysisHistory, LibrarySnapshot, MuseApi } from '../../src/shared/ipc';
import { launchApp, mspRead, PIXEL_PNG, stubOpenDialog, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

const museCall = <T>(page: Page, fn: string, ...args: unknown[]) =>
  page.evaluate(
    ([f, a]) => {
      const [ns, name] = (f as string).split('.');
      const api = (window as unknown as { muse: MuseApi }).muse as unknown as Record<string, Record<string, (...x: unknown[]) => unknown>>;
      return api[ns][name](...(a as unknown[]));
    },
    [fn, args] as const,
  ) as Promise<T>;

type Node = Record<string, unknown>;
/** Every `userMessage` item anywhere in a session/read result. */
function userMessages(v: unknown, out: Node[] = []): Node[] {
  if (Array.isArray(v)) for (const x of v) userMessages(x, out);
  else if (v && typeof v === 'object') {
    const o = v as Node;
    if (o.kind === 'userMessage') out.push(o);
    for (const x of Object.values(o)) userMessages(x, out);
  }
  return out;
}

/** The analysis request starts with this; a sidebar or Lịch sử row showing it would be a leaked hidden session. */
const PROMPT_START = 'Phân tích file đính kèm';

test('LIB-03: analysis of a Library image is confirmed with the model badge, versioned, hidden from the sidebar and Lịch sử, opt-in in the composer, stale after Thay file…', async () => {
  test.setTimeout(240_000);
  let png = '';
  let png2 = '';
  run = await launchApp({
    setup: ({ userData }) => {
      const dir = join(userData, 'fixtures');
      mkdirSync(dir);
      png = join(dir, 'anh-mau.png');
      png2 = join(dir, 'anh-moi.png');
      writeFileSync(png, PIXEL_PNG);
      // Different bytes, still a PNG the decoder reads (trailing data after IEND).
      writeFileSync(png2, Buffer.concat([PIXEL_PNG, Buffer.from('noi-dung-moi')]));
    },
  });
  const { app, page, userData } = run;
  await waitForHostReady(page);
  const analysisDir = join(userData, 'data', 'analysis');

  // Into the Library.
  await page.locator('aside.sidebar').getByRole('button', { name: 'Thư viện', exact: true }).click();
  const lib = page.getByRole('dialog', { name: 'Thư viện' });
  await stubOpenDialog(app, [png]);
  await lib.getByRole('button', { name: 'Thêm file…' }).click();
  await expect(lib.locator('.lib-card')).toHaveCount(1);
  const item = (await museCall<LibrarySnapshot>(page, 'library.list', {})).items[0];
  const preview = lib.getByRole('complementary', { name: /Xem trước: anh-mau\.png/ });
  const panel = preview.locator('.lib-analysis');
  await expect(panel).toContainText('Chưa có bản phân tích nào');

  // Phân tích → the confirmation carries the model badge; Huỷ starts nothing.
  await panel.getByRole('button', { name: 'Phân tích', exact: true }).click();
  let confirm = page.getByRole('dialog', { name: 'Phân tích file' });
  await expect(confirm).toBeVisible();
  await expect(confirm.locator('.risk-badge.risk-model')).toContainText('Dùng model');
  await expect(confirm).toContainText('anh-mau.png');
  await confirm.getByRole('button', { name: 'Huỷ' }).click();
  await expect(confirm).toBeHidden();
  expect((await museCall<AnalysisHistory>(page, 'analysis.history', item.id)).versions).toEqual([]);

  await panel.getByRole('button', { name: 'Phân tích', exact: true }).click();
  confirm = page.getByRole('dialog', { name: 'Phân tích file' });
  await confirm.getByRole('button', { name: 'Phân tích', exact: true }).click();
  await expect.poll(async () => (await museCall<AnalysisHistory>(page, 'analysis.history', item.id)).current?.version ?? 0, { timeout: 60_000 }).toBe(1);
  let h = await museCall<AnalysisHistory>(page, 'analysis.history', item.id);
  expect(h.versions).toHaveLength(1);
  expect(h.current).toMatchObject({ version: 1, status: 'done', stale: false, sha256: item.sha256, source: 'user' });
  expect(h.current!.content!.length).toBeGreaterThan(0);
  expect(h.current!.sessionId).toMatch(/^[0-9a-f-]{36}$/);
  expect(h.current!.turnId).toBeTruthy();
  await expect(panel.locator('.lib-analysis-head')).toContainText('Phiên bản 1');
  await expect(panel.locator('.lib-analysis-body').first()).not.toBeEmpty();

  // Phân tích lại → version 2; the history lists both.
  await panel.getByRole('button', { name: 'Phân tích lại' }).click();
  confirm = page.getByRole('dialog', { name: 'Phân tích lại file' });
  await expect(confirm.locator('.risk-badge.risk-model')).toBeVisible();
  await confirm.getByRole('button', { name: 'Phân tích lại' }).click();
  await expect.poll(async () => (await museCall<AnalysisHistory>(page, 'analysis.history', item.id)).current?.version ?? 0, { timeout: 60_000 }).toBe(2);
  h = await museCall<AnalysisHistory>(page, 'analysis.history', item.id);
  expect(h.versions.map((v) => [v.version, v.status])).toEqual([
    [2, 'done'],
    [1, 'done'],
  ]);
  expect(h.versions[0].sessionId).not.toBe(h.versions[1].sessionId);
  await panel.locator('summary', { hasText: 'Lịch sử phân tích (2)' }).click();
  const versions = panel.getByRole('list', { name: 'Các phiên bản phân tích' }).locator('li');
  await expect(versions).toHaveCount(2);
  await expect(versions.nth(0)).toContainText('Phiên bản 2');
  await expect(versions.nth(0)).toContainText('Hiện hành');
  await expect(versions.nth(1)).toContainText('Phiên bản 1');
  await page.keyboard.press('Escape');
  await expect(lib).toBeHidden();

  // The analysis sessions exist in <data>/analysis but never show in the sidebar or Lịch sử.
  const listed = await mspRead<{ sessions: Array<{ sessionId: string }> }>(page, 'session/list', { limit: 50, workspaceRoot: analysisDir });
  expect(listed.ok && listed.result.sessions.map((s) => s.sessionId)).toEqual(expect.arrayContaining([h.versions[0].sessionId, h.versions[1].sessionId]));
  await page.getByRole('button', { name: 'Làm mới Gần đây' }).click();
  await expect(page.locator('section.recent-group')).toContainText('Không có cuộc trò chuyện nào');
  await expect(page.locator('aside.sidebar .session-row', { hasText: PROMPT_START })).toHaveCount(0);
  await page.locator('aside.sidebar').getByRole('button', { name: 'Lịch sử', exact: true }).click();
  const history = page.getByRole('dialog', { name: 'Lịch sử' });
  await expect(history).toContainText('Không có cuộc trò chuyện nào');
  await expect(history.locator('.history-row')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(history).toBeHidden();

  // Composer: "Kèm phân tích" is off by default; turned on, the current analysis goes into the turn text.
  await page.locator('.new-session').click();
  await page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' }).getByRole('button', { name: 'Tạo' }).click();
  const box = page.getByRole('textbox', { name: 'Soạn tin nhắn' });
  await expect(box).toBeEnabled();
  await page.getByRole('button', { name: 'Đính kèm', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Từ Thư viện…' }).click();
  const picker = page.getByRole('dialog', { name: 'Chọn file từ Thư viện' });
  await picker.locator('.lib-card').filter({ hasText: 'anh-mau.png' }).click();
  await picker.getByRole('button', { name: 'Đính kèm (1)' }).click();
  const toggle = page.getByRole('button', { name: 'Kèm phân tích: anh-mau.png' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const text = `dùng phân tích ${Date.now()}`;
  await box.fill(text);
  await box.press('Enter');
  await expect(page.locator('.msg.user').filter({ hasText: text })).toBeVisible({ timeout: 30_000 });
  const generalDir = join(userData, 'data', 'general');
  let sid = '';
  await expect
    .poll(async () => {
      const r = await mspRead<{ sessions: Array<{ sessionId: string; firstUserPrompt?: string }> }>(page, 'session/list', { limit: 50, workspaceRoot: generalDir });
      sid = (r.ok && r.result.sessions.find((s) => (s.firstUserPrompt || '').includes(text))?.sessionId) || '';
      return sid;
    }, { timeout: 30_000 })
    .not.toBe('');
  const read = await mspRead(page, 'session/read', { sessionId: sid, excludeItems: false });
  const sent = userMessages(read.ok ? read.result : null).map((m) => String(m.text ?? ''));
  expect(sent.some((t) => t.includes(text) && t.includes('<muse-desktop-analysis name="anh-mau.png">') && t.includes(h.current!.content!.trim().slice(0, 40)))).toBe(true);

  // Thay file… → new content: the analyses stay but are marked stale.
  await page.locator('aside.sidebar').getByRole('button', { name: 'Thư viện', exact: true }).click();
  await lib.locator('.lib-card').filter({ hasText: 'anh-mau.png' }).click();
  await stubOpenDialog(app, [png2]);
  await preview.getByRole('button', { name: 'Thay file…' }).click();
  confirm = page.getByRole('dialog', { name: 'Thay nội dung file' });
  await expect(confirm).toContainText('đánh dấu "cũ"');
  await confirm.getByRole('button', { name: 'Chọn file mới…' }).click();
  await expect.poll(async () => (await museCall<AnalysisHistory>(page, 'analysis.history', item.id)).current?.stale).toBe(true);
  await expect(panel.locator('.lib-analysis-head')).toContainText('Cũ: file đã đổi');
  h = await museCall<AnalysisHistory>(page, 'analysis.history', item.id);
  expect(h.versions.map((v) => [v.version, v.stale])).toEqual([
    [2, true],
    [1, true],
  ]);
});
