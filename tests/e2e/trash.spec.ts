import { expect, test, type Page } from '@playwright/test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { hostState, launchApp, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

async function newGeneralChat(page: Page, text: string): Promise<void> {
  await page.locator('.new-session').click();
  const pop = page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' });
  await expect(pop.getByRole('radio', { name: 'Không chọn dự án (chat chung)' })).toBeChecked();
  await pop.getByRole('button', { name: 'Tạo' }).click();
  const box = page.getByRole('textbox', { name: 'Soạn tin nhắn' });
  await expect(box).toBeEnabled();
  await box.fill(text);
  await box.press('Enter');
  await expect(page.locator('.msg.user').filter({ hasText: text })).toBeVisible({ timeout: 30_000 });
}

/** Deletes the "Gần đây" row with `text` through its context menu and the confirmation. */
async function deleteFromSidebar(page: Page, text: string, userData: string): Promise<void> {
  const row = page.locator('aside.sidebar .recent-group .session-row').filter({ hasText: text });
  await expect(row).toHaveCount(1, { timeout: 30_000 });
  await row.click({ button: 'right' });
  await page.getByRole('menu', { name: 'Thao tác cuộc trò chuyện' }).getByRole('menuitem', { name: /Xoá session/ }).click();
  const confirm = page.getByRole('dialog', { name: 'Xoá session' });
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('Thùng rác của Muse Desktop');
  await expect(confirm).toContainText('tự xoá vĩnh viễn sau 7 ngày');
  await confirm.getByRole('button', { name: 'Chuyển vào Thùng rác' }).click();
  // A chat loaded on this host is released first by a host restart, so the list may blink meanwhile.
  const errToast = page.locator('.toast.error');
  await expect.poll(async () => entries(userData).length || ((await errToast.count()) ? await errToast.first().textContent() : 0), { timeout: 30_000 }).toBe(1);
  await expect(page.getByText(/Đã chuyển session vào Thùng rác/).last()).toBeVisible();
  await waitForHostReady(page);
  await expect(page.locator('aside.sidebar .recent-group')).toBeVisible();
  await expect(row).toHaveCount(0);
}

const entries = (userData: string) => {
  const root = join(userData, 'data', 'trash');
  return existsSync(root) ? readdirSync(root) : [];
};

test('STORE-01: a deleted chat goes to the app Trash, comes back with Khôi phục, and Xoá vĩnh viễn removes it from disk', async () => {
  test.setTimeout(180_000);
  run = await launchApp();
  const { page, userData, dataHome } = run;
  await waitForHostReady(page);
  const sidebar = page.locator('aside.sidebar');
  const trashNav = sidebar.getByRole('button', { name: /Thùng rác/ });
  await expect(trashNav).toBeVisible();

  const text = `chat để xoá ${Date.now()}`;
  await newGeneralChat(page, text);
  await deleteFromSidebar(page, text, userData);

  // On disk: one entry with a manifest; the session folder left the CLI's store.
  const [id] = entries(userData);
  expect(id).toMatch(/^[a-z0-9]{6,12}-[0-9a-f]{8}$/);
  const manifest = JSON.parse(readFileSync(join(userData, 'data', 'trash', id, 'manifest.json'), 'utf8'));
  expect(manifest).toMatchObject({ schema_version: 1, kind: 'session', state: 'trashed', scope: { kind: 'general' } });
  expect(Date.parse(manifest.expiresAt) - Date.parse(manifest.deletedAt)).toBe(7 * 24 * 60 * 60_000);
  expect(manifest.items[0].original.toLowerCase().startsWith(join(dataHome, 'muse', 'sessions').toLowerCase())).toBe(true);
  expect(existsSync(manifest.items[0].original)).toBe(false);
  expect(existsSync(join(userData, 'data', 'trash', id, 'session', 'session.jsonl'))).toBe(true);

  // The popup: count in the sidebar, title, "Chat chung", days left.
  await expect(trashNav.locator('.nav-count')).toHaveText('1');
  await trashNav.click();
  const popup = page.getByRole('dialog', { name: 'Thùng rác' });
  await expect(popup).toBeVisible();
  const row = popup.locator('.trash-row').filter({ hasText: text });
  await expect(row).toHaveCount(1);
  await expect(row.locator('.history-place')).toHaveText('Chat chung');
  await expect(row).toContainText('tự xoá sau 7 ngày');

  // Khôi phục: back in "Gần đây" (after an idle host restart if the CLI index needs it).
  const before = await hostState(page);
  await row.getByRole('button', { name: /^Khôi phục/ }).click();
  await expect(popup.getByText('Thùng rác trống')).toBeVisible();
  expect(entries(userData)).toEqual([]);
  expect(existsSync(manifest.items[0].original)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(popup).toBeHidden();
  const recentRow = sidebar.locator('.recent-group .session-row').filter({ hasText: text });
  await expect(recentRow).toHaveCount(1, { timeout: 60_000 });
  const after = await waitForHostReady(page);
  const restarted = before.status === 'ready' && after.startedAt !== before.startedAt;
  console.log(`[trash.spec] host restarted after restore: ${restarted}`);
  await expect(trashNav.locator('.nav-count')).toHaveCount(0);

  // Delete again, then Xoá vĩnh viễn: the confirmation says it cannot be undone.
  await deleteFromSidebar(page, text, userData);
  const [id2] = entries(userData);
  expect(id2).toBeTruthy();
  await trashNav.click();
  await expect(popup).toBeVisible();
  const row2 = popup.locator('.trash-row').filter({ hasText: text });
  await row2.getByRole('button', { name: /^Xoá vĩnh viễn/ }).click();
  const confirm = page.getByRole('dialog', { name: 'Xoá vĩnh viễn cuộc trò chuyện' });
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('không khôi phục');
  await expect(confirm.getByRole('button', { name: 'Huỷ' })).toBeFocused();
  await confirm.getByRole('button', { name: 'Xoá vĩnh viễn' }).click();
  await expect(row2).toHaveCount(0);
  await expect(popup.getByText('Thùng rác trống')).toBeVisible();
  expect(existsSync(join(userData, 'data', 'trash', id2))).toBe(false);
  expect(existsSync(manifest.items[0].original)).toBe(false);
});

test('STORE-01: restore after a host restart (CLI index rebuilt without the session) brings the chat back', async () => {
  test.setTimeout(180_000);
  run = await launchApp();
  const { page, userData } = run;
  await waitForHostReady(page);
  const sidebar = page.locator('aside.sidebar');
  const text = `chat khôi phục sau khởi động lại ${Date.now()}`;
  await newGeneralChat(page, text);
  await deleteFromSidebar(page, text, userData);

  // A new host starts while the session folder is in the Trash.
  await page.evaluate(() => (window as unknown as { muse: { host: { restart(): Promise<unknown> } } }).muse.host.restart());
  const before = await waitForHostReady(page);
  await expect(sidebar.locator('.recent-group')).toBeVisible();

  await sidebar.getByRole('button', { name: /Thùng rác/ }).click();
  const popup = page.getByRole('dialog', { name: 'Thùng rác' });
  await popup.locator('.trash-row').filter({ hasText: text }).getByRole('button', { name: /^Khôi phục/ }).click();
  await expect(popup.getByText('Thùng rác trống')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sidebar.locator('.recent-group .session-row').filter({ hasText: text })).toHaveCount(1, { timeout: 60_000 });
  const after = await waitForHostReady(page);
  console.log(`[trash.spec] host restarted after restore (index rebuilt while trashed): ${after.startedAt !== before.startedAt}`);
});
