import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { MuseApi } from '../../src/shared/ipc';
import { uuidv7 } from '../../src/shared/uuid';
import { launchApp, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

/** Opens the "Cuộc trò chuyện mới" popover from the sidebar, picks `project` (or none) and creates the draft. */
async function newChat(page: Page, project?: string): Promise<void> {
  await page.locator('.new-session').click();
  const pop = page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' });
  if (project) await pop.getByRole('radio', { name: project }).check();
  await pop.getByRole('button', { name: 'Tạo' }).click();
  await expect(pop).toHaveCount(0);
}

async function send(page: Page, text: string): Promise<void> {
  const box = page.getByRole('textbox', { name: 'Soạn tin nhắn' });
  await expect(box).toBeEnabled();
  await box.fill(text);
  await box.press('Enter');
  await expect(page.locator('.msg.user').filter({ hasText: text })).toBeVisible({ timeout: 30_000 });
}

/** aria-labelledby of the dialog holding the focus (null when focus is outside every dialog). */
const focusedDialog = (page: Page) => page.evaluate(() => document.activeElement?.closest('[role="dialog"]')?.getAttribute('aria-labelledby') ?? null);

test('NAV-04: Workflows opens as a dialog (focus trap, Esc, focus back, state kept); no File Explorer item, Ctrl+Shift+E still works', async () => {
  run = await launchApp();
  const { page } = run;
  await waitForHostReady(page);
  const sidebar = page.locator('aside.sidebar');

  // Left menu: popups, no File Explorer / Dashboard / "Khác".
  for (const name of ['Workflows', 'Tác vụ nền', 'Lịch sử']) await expect(sidebar.locator('.nav-item', { hasText: name })).toBeVisible();
  await expect(sidebar.getByText('File Explorer')).toHaveCount(0);
  await expect(sidebar.getByText('Dashboard')).toHaveCount(0);
  await expect(sidebar.getByText('Khác', { exact: true })).toHaveCount(0);

  const nav = sidebar.locator('.nav-item', { hasText: 'Workflows' });
  await nav.click();
  const wf = page.getByRole('dialog', { name: 'Workflows' });
  await expect(wf).toBeVisible();
  await expect(wf.getByRole('button', { name: 'Đóng' })).toBeVisible();
  const id = await wf.getAttribute('aria-labelledby');
  expect(id).toBeTruthy();
  await expect.poll(() => focusedDialog(page)).toBe(id);

  // Tab and Shift+Tab never leave the dialog.
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('Tab');
    expect(await focusedDialog(page)).toBe(id);
  }
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Shift+Tab');
    expect(await focusedDialog(page)).toBe(id);
  }

  // A filter chosen before closing is still chosen after reopening.
  const running = wf.getByRole('radio', { name: /^Đang chạy/ });
  await running.click();
  await expect(running).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await expect(wf).toHaveCount(0);
  await expect(nav).toBeFocused();
  await nav.click();
  await expect(wf).toBeVisible();
  await expect(wf.getByRole('radio', { name: /^Đang chạy/ })).toHaveAttribute('aria-checked', 'true');

  // A click outside the dialog closes it (the popup policy).
  await page.mouse.click(4, 4);
  await expect(wf).toHaveCount(0);

  // The explorer stays on the right of the chat.
  await page.keyboard.press('Control+Shift+E');
  await expect(page.getByRole('complementary', { name: 'File Explorer' })).toBeVisible();
});

test('NAV-04: Lịch sử lists a created chat, filters by scope (no name search) and opens it', async () => {
  test.setTimeout(120_000);
  run = await launchApp();
  const { page, project } = run;
  await waitForHostReady(page);

  const text = `lịch sử từ kiểm thử ${Date.now()}`;
  await newChat(page);
  await send(page, text);
  await page.getByRole('button', { name: 'Trang chủ', exact: true }).click();

  await page.locator('.nav-item', { hasText: 'Lịch sử' }).click();
  const dlg = page.getByRole('dialog', { name: 'Lịch sử' });
  await expect(dlg).toBeVisible();
  await expect(dlg.getByRole('textbox')).toHaveCount(0);
  const chips = dlg.getByRole('group', { name: 'Lọc theo phạm vi' });
  await expect(chips.getByRole('button', { name: 'Tất cả' })).toHaveAttribute('aria-pressed', 'true');
  const row = dlg.locator('.history-row').filter({ hasText: text });
  await expect(async () => {
    await dlg.getByRole('button', { name: 'Làm mới Lịch sử' }).click();
    await expect(row).toHaveCount(1, { timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(row.locator('.history-place')).toHaveText('Chat chung');

  await chips.getByRole('button', { name: 'Chat chung' }).click();
  await expect(row).toHaveCount(1);
  await chips.getByRole('button', { name: basename(project) }).click();
  await expect(dlg.getByText('Không có cuộc trò chuyện nào')).toBeVisible();
  await expect(row).toHaveCount(0);
  await chips.getByRole('button', { name: 'Tất cả' }).click();

  // Opening a row shows that chat and closes the popup.
  await row.click();
  await expect(dlg).toHaveCount(0);
  await expect(page.locator('.msg.user').filter({ hasText: text })).toBeVisible();
});

test('NAV-05: project icon detected from package.json, "Đổi biểu tượng" survives a relaunch; sort/hide menu and collapse', async () => {
  run = await launchApp({ setup: ({ project }) => writeFileSync(join(project, 'package.json'), '{"name":"demo"}') });
  const { page, userData } = run;
  await waitForHostReady(page);
  const sidebar = page.locator('aside.sidebar');
  const group = sidebar.locator('.ws-group').first();
  const icon = group.locator('.ws-head .project-icon');
  await expect(icon).toHaveAttribute('data-icon', 'node');

  // Right-click on the project row → "Đổi biểu tượng…" → Python.
  await group.locator('.ws-head').click({ button: 'right' });
  const menu = page.getByRole('menu', { name: /^Thao tác dự án/ });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: /^Bỏ ghim \(không xoá gì\)/ })).toBeVisible();
  await menu.getByRole('menuitem', { name: 'Đổi biểu tượng…' }).click();
  const picker = page.getByRole('dialog', { name: /^Đổi biểu tượng/ });
  await expect(picker.getByRole('button', { name: 'Node.js', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(picker.getByRole('button', { name: 'Tự nhận diện (Node.js)' })).toBeDisabled();
  await picker.getByRole('button', { name: 'Python', exact: true }).click();
  await expect(picker).toHaveCount(0);
  await expect(icon).toHaveAttribute('data-icon', 'python');
  await expect.poll(() => JSON.parse(readFileSync(join(userData, 'userSettings.json'), 'utf8')).projectIcons).toEqual({ [run.project]: 'python' });

  // "Ẩn dự án chưa có chat" hides the empty project; "Hiện tất cả" brings it back.
  await sidebar.getByRole('button', { name: 'Lọc và sắp xếp dự án' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Ẩn dự án chưa có chat' }).click();
  await expect(sidebar.locator('.ws-group')).toHaveCount(0);
  await expect(sidebar.getByText('Đang ẩn 1 dự án chưa có chat.')).toBeVisible();
  await sidebar.getByRole('button', { name: 'Hiện tất cả' }).click();
  await expect(sidebar.locator('.ws-group')).toHaveCount(1);

  // The section collapses; the choice lives in state.json.
  const toggle = sidebar.getByRole('button', { name: 'Dự án', exact: true });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(sidebar.locator('.ws-group')).toHaveCount(0);
  await expect.poll(() => JSON.parse(readFileSync(join(userData, 'state.json'), 'utf8')).projectsCollapsed).toBe(true);
  await toggle.click();
  await expect(sidebar.locator('.ws-group')).toHaveCount(1);

  // Same folders, new process: the chosen icon is still there.
  await run.close({ keep: true });
  run = await launchApp({ reuse: userData });
  await waitForHostReady(run.page);
  await expect(run.page.locator('aside.sidebar .ws-group').first().locator('.ws-head .project-icon')).toHaveAttribute('data-icon', 'python');
});

test('NAV-05: a chat in an unpinned folder shows under Gần đây with its badge; right-click "Ghim thành dự án" moves it into Dự án', async () => {
  test.setTimeout(120_000);
  run = await launchApp({ setup: ({ userData }) => mkdirSync(join(userData, 'loose-folder')) });
  const { page, userData } = run;
  await waitForHostReady(page);
  const loose = join(userData, 'loose-folder');
  const text = `thư mục chưa ghim ${Date.now()}`;

  // A session started outside the UI (as another client would), with one echo turn.
  const started = await page.evaluate(
    async ([dir, prompt, ids]) => {
      const m = (window as unknown as { muse: MuseApi }).muse;
      const s = await m.msp.call('session/start', { commandId: ids[0], workspaceRoot: dir }, { userGesture: true });
      if (!s.ok) return s;
      const sessionId = (s.result as { session: { sessionId: string } }).session.sessionId;
      return m.msp.call('turn/start', { commandId: ids[1], sessionId, input: [{ type: 'text', text: prompt }] }, { userGesture: true });
    },
    [loose, text, [uuidv7(), uuidv7()]] as const,
  );
  expect(started.ok).toBe(true);

  const sidebar = page.locator('aside.sidebar');
  const recent = sidebar.locator('.recent-group');
  const row = recent.locator('.session-row').filter({ hasText: text });
  await expect(async () => {
    await recent.getByRole('button', { name: 'Làm mới Gần đây' }).click();
    await expect(row).toHaveCount(1, { timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(row.locator('.folder-badge')).toHaveText('loose-folder');

  // Keyboard: Shift+F10 opens the same menu, Esc closes it and gives focus back.
  await row.focus();
  await page.keyboard.press('Shift+F10');
  const menu = page.getByRole('menu', { name: 'Thao tác cuộc trò chuyện' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(row).toBeFocused();

  await row.click({ button: 'right' });
  await menu.getByRole('menuitem', { name: /^Ghim thành dự án/ }).click();
  const pinned = sidebar.locator('.ws-group').filter({ has: page.locator('.ws-name', { hasText: 'loose-folder' }) });
  await expect(pinned).toHaveCount(1);
  await expect(pinned.locator('.session-row').filter({ hasText: text })).toHaveCount(1, { timeout: 30_000 });
  await expect(row).toHaveCount(0, { timeout: 30_000 });
  await expect(sidebar.locator('.ws-group')).toHaveCount(2);
});
