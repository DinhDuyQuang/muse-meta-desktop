import { expect, test, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { launchApp, mspRead, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

const norm = (p: string) => p.replace(/^[\\/]{2}\?[\\/]/, '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

/** Opens the "Cuộc trò chuyện mới" popover from the sidebar, picks `project` (or none) and creates the draft. */
async function newChat(page: Page, project?: string): Promise<void> {
  await page.locator('.new-session').click();
  const pop = page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' });
  await expect(pop).toBeVisible();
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

/** workspaceRoot of the session whose first prompt is `text`, as the CLI recorded it. */
async function rootOf(page: Page, text: string): Promise<string | undefined> {
  let found: string | undefined;
  await expect
    .poll(
      async () => {
        const r = await mspRead<{ sessions: Array<{ sessionId: string; workspaceRoot?: string }> }>(page, 'session/list', { limit: 20 });
        if (!r.ok) return false;
        for (const s of r.result.sessions) {
          const read = await mspRead<{ session: { firstUserPrompt?: string; title?: string; workspaceRoot?: string } }>(page, 'session/read', { sessionId: s.sessionId, excludeItems: true });
          if (read.ok && (read.result.session.firstUserPrompt === text || read.result.session.title === text)) {
            found = s.workspaceRoot || read.result.session.workspaceRoot;
            return true;
          }
        }
        return false;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  return found;
}

test('NAV-03: a chat without a project runs in <data>/general and shows under "Gần đây" without a badge; a project chat stays in its project', async () => {
  test.setTimeout(120_000);
  run = await launchApp();
  const { page, userData, project } = run;
  await waitForHostReady(page);
  const sidebar = page.locator('aside.sidebar');
  const recent = sidebar.locator('.recent-group');
  const projectGroup = sidebar.locator('.ws-group');

  // No "Khác" group and no session-name search box any more.
  await expect(recent.getByText('Gần đây', { exact: true })).toBeVisible();
  await expect(sidebar.getByText('Khác', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: /Tìm session/ })).toHaveCount(0);
  await expect(recent.getByText('Không có cuộc trò chuyện nào')).toBeVisible();

  // The popover defaults to "no project"; Esc closes it and gives focus back.
  await page.locator('.new-session').click();
  const pop = page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' });
  await expect(pop.getByRole('radio', { name: 'Không chọn dự án (chat chung)' })).toBeChecked();
  await expect(pop.getByRole('radio', { name: basename(project) })).not.toBeChecked();
  await page.keyboard.press('Escape');
  await expect(pop).toHaveCount(0);
  await expect(page.locator('.new-session')).toBeFocused();

  // A general chat (one echo turn).
  const generalText = `chat chung từ kiểm thử ${Date.now()}`;
  await newChat(page);
  await send(page, generalText);
  const general = join(userData, 'data', 'general');
  expect(existsSync(general)).toBe(true);
  expect(norm((await rootOf(page, generalText)) || '')).toBe(norm(general));
  const generalRow = recent.locator('.session-row').filter({ hasText: generalText });
  await expect(generalRow).toHaveCount(1);
  await expect(generalRow.locator('.folder-badge')).toHaveCount(0);
  await expect(projectGroup.locator('.session-row').filter({ hasText: generalText })).toHaveCount(0);

  // A project chat (picked in the popover).
  const projectText = `chat dự án từ kiểm thử ${Date.now()}`;
  await newChat(page, basename(project));
  await send(page, projectText);
  expect(norm((await rootOf(page, projectText)) || '')).toBe(norm(project));
  await expect(projectGroup.locator('.session-row').filter({ hasText: projectText })).toHaveCount(1);
  await expect(recent.locator('.session-row').filter({ hasText: projectText })).toHaveCount(0);

  // Re-read from the CLI: still grouped the same way.
  await recent.getByRole('button', { name: 'Làm mới Gần đây' }).click();
  await expect(recent.locator('.session-row').filter({ hasText: generalText })).toHaveCount(1);
  await expect(recent.locator('.session-row').filter({ hasText: projectText })).toHaveCount(0);
  await expect(sidebar.getByText('Khác', { exact: true })).toHaveCount(0);
});
