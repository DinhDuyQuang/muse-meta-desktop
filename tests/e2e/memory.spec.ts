import { expect, test } from '@playwright/test';
import { launchApp, mspRead, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

function userMessages(v: unknown, out: Array<{ kind?: unknown; text?: unknown }> = []): Array<{ kind?: unknown; text?: unknown }> {
  if (Array.isArray(v)) for (const x of v) userMessages(x, out);
  else if (v && typeof v === 'object') {
    const o = v as { kind?: unknown; text?: unknown };
    if (o.kind === 'userMessage') out.push(o);
    for (const k of Object.values(v)) userMessages(k, out);
  }
  return out;
}

test('MEM-02: Memory popup creates project-scoped memory, injects into project chat only, never leaks to general chat', async () => {
  test.setTimeout(120_000);
  run = await launchApp();
  const { page } = run;
  await waitForHostReady(page);

  await page.locator('aside.sidebar').getByRole('button', { name: 'Memory' }).click();
  const dlg = page.getByRole('dialog', { name: 'Memory' });
  await expect(dlg).toBeVisible();

  await dlg.getByRole('combobox', { name: 'Phạm vi Memory' }).selectOption('project');
  await dlg.getByRole('textbox', { name: 'Tiêu đề Memory' }).fill('Quy ước dự án');
  await dlg.getByRole('textbox', { name: 'Nội dung Memory' }).fill('Dự án này dùng SQLite FTS5.');
  await dlg.getByRole('button', { name: 'Thêm Memory' }).click();
  await expect(dlg).toContainText('Quy ước dự án');
  await dlg.getByRole('button', { name: 'Đóng' }).click();

  // General chat must NOT receive project-scoped memory
  await page.locator('.new-session').click();
  await page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' }).getByRole('button', { name: 'Tạo' }).click();
  await expect(page.getByRole('button', { name: /Ngữ cảnh:/ })).toHaveCount(0);

  // Project chat MUST receive project-scoped memory
  await page.locator('.new-session').click();
  const pop = page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' });
  await pop.getByRole('radio', { name: 'project' }).check();
  await pop.getByRole('button', { name: 'Tạo' }).click();

  const ctxBtn = page.getByRole('button', { name: /Ngữ cảnh: Memory/ });
  await expect(ctxBtn).toBeVisible();

  const box = page.getByRole('textbox', { name: 'Soạn tin nhắn' });
  await box.fill('Kiểm tra memory dự án');
  await box.press('Enter');
  await expect(page.locator('.msg.agent')).toHaveCount(1, { timeout: 30_000 });

  const list = await mspRead<{ sessions: Array<{ sessionId: string }> }>(page, 'session/list', { limit: 10 });
  if (!list.ok) throw new Error(list.error.message);
  const read = await mspRead(page, 'session/read', { sessionId: list.result.sessions[0].sessionId, excludeItems: false });
  if (!read.ok) throw new Error(read.error.message);
  const msgs = userMessages(read.result);
  expect(String(msgs[0]?.text ?? '')).toContain('Dự án này dùng SQLite FTS5.');
});
