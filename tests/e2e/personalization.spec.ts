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

test('MEM-01: Settings ▸ Cá nhân hoá persists across restarts and injects context on turn 1 only', async () => {
  test.setTimeout(120_000);
  run = await launchApp();
  let { page, userData } = run;
  await waitForHostReady(page);

  await page.locator('aside.sidebar').getByRole('button', { name: 'Cài đặt' }).click();
  let settings = page.getByRole('dialog', { name: 'Cài đặt' });
  await settings.getByRole('button', { name: /Cá nhân hoá/ }).click();
  await settings.getByRole('switch', { name: 'Bật hồ sơ cá nhân hoá' }).click();
  const area = settings.getByRole('textbox', { name: 'Hướng dẫn mặc định' });
  await area.fill('Luôn trả lời ngắn gọn bằng tiếng Việt.');
  await area.blur();
  await settings.getByRole('button', { name: 'Đóng' }).click();

  // Relaunch on the same userData -> verify profile persists
  await run.close({ keep: true });
  run = await launchApp({ reuse: userData });
  page = run.page;
  await waitForHostReady(page);

  await page.locator('aside.sidebar').getByRole('button', { name: 'Cài đặt' }).click();
  settings = page.getByRole('dialog', { name: 'Cài đặt' });
  await settings.getByRole('button', { name: /Cá nhân hoá/ }).click();
  await expect(settings.getByRole('switch', { name: 'Bật hồ sơ cá nhân hoá' })).toHaveAttribute('aria-checked', 'true');
  await expect(settings.getByRole('textbox', { name: 'Hướng dẫn mặc định' })).toHaveValue('Luôn trả lời ngắn gọn bằng tiếng Việt.');
  await settings.getByRole('button', { name: 'Đóng' }).click();

  // Open a new general chat -> composer shows context chip
  await page.locator('.new-session').click();
  await page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' }).getByRole('button', { name: 'Tạo' }).click();

  const ctxBtn = page.getByRole('button', { name: /Ngữ cảnh: Cá nhân hoá/ });
  await expect(ctxBtn).toBeVisible();
  await expect(ctxBtn).toHaveAttribute('aria-pressed', 'true');

  // Preview context
  await page.getByRole('button', { name: 'Xem', exact: true }).click();
  await expect(page.getByLabel('Xem trước ngữ cảnh')).toContainText('Luôn trả lời ngắn gọn bằng tiếng Việt.');

  // Turn 1: sends <muse-desktop-context> and renders collapsed <details>
  const box = page.getByRole('textbox', { name: 'Soạn tin nhắn' });
  await box.fill('Lượt đầu tiên');
  await box.press('Enter');
  await expect(page.locator('.msg.user').filter({ hasText: 'Lượt đầu tiên' })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.ctx-collapse')).toHaveCount(1);
  await expect(page.locator('.msg.agent')).toHaveCount(1, { timeout: 30_000 });

  // Context chip disappears on turn 2+
  await expect(ctxBtn).toHaveCount(0);

  // Turn 2: does NOT inject <muse-desktop-context>
  await box.fill('Lượt thứ hai');
  await box.press('Enter');
  await expect(page.locator('.msg.user').filter({ hasText: 'Lượt thứ hai' })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.ctx-collapse')).toHaveCount(1);

  // Verify via session/read that turn 1 had context and turn 2 did not
  const list = await mspRead<{ sessions: Array<{ sessionId: string }> }>(page, 'session/list', { limit: 10 });
  if (!list.ok) throw new Error(list.error.message);
  const sid = list.result.sessions[0].sessionId;
  const read = await mspRead(page, 'session/read', { sessionId: sid, excludeItems: false });
  if (!read.ok) throw new Error(read.error.message);
  const userMsgs = userMessages(read.result);
  expect(userMsgs.length).toBeGreaterThanOrEqual(2);
  expect(String(userMsgs[0].text ?? '')).toContain('<muse-desktop-context>');
  expect(String(userMsgs[0].text ?? '')).toContain('Luôn trả lời ngắn gọn bằng tiếng Việt.');
  expect(String(userMsgs[1].text ?? '')).not.toContain('<muse-desktop-context>');
});
