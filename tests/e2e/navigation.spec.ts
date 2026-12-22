import { expect, test } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchApp, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

const SAVED_ID = '019b0000-0000-7000-8000-00000000abcd';

function savedTabs(userData: string): unknown {
  try {
    return JSON.parse(readFileSync(join(userData, 'state.json'), 'utf8')).openTabs;
  } catch {
    return undefined;
  }
}

test('NAV-01/02: Home on start (saved tabs ignored and kept), a new chat hides Home, closing the last tab shows it again', async () => {
  let saved: unknown;
  run = await launchApp({
    // Tabs saved by 0.5: the app must not restore them, and must not erase them either.
    setup: ({ userData, project }) => {
      const file = join(userData, 'desktop-prefs.json');
      const prefs = JSON.parse(readFileSync(file, 'utf8'));
      saved = [{ kind: 'session', sessionId: SAVED_ID, workspace: project }];
      writeFileSync(file, JSON.stringify({ ...prefs, openTabs: saved, activeTabIndex: 0 }));
    },
  });
  const { page, userData } = run;
  await waitForHostReady(page);

  const home = page.locator('.screen.home');
  const composer = page.getByRole('textbox', { name: 'Soạn tin nhắn' });
  const homeBtn = page.locator('.tabbar').getByRole('button', { name: 'Trang chủ' });
  await expect(home).toBeVisible();
  await expect(homeBtn).toHaveAttribute('aria-pressed', 'true');
  // No chat input on Home, no Dashboard tab, no restored tab.
  await expect(composer).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Dashboard' })).toHaveCount(0);
  await expect(page.getByRole('tab')).toHaveCount(0);
  await expect.poll(() => savedTabs(userData)).toEqual(saved);

  // A new chat hides Home.
  await home.getByRole('button', { name: 'Cuộc trò chuyện mới' }).click();
  await page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' }).getByRole('button', { name: 'Tạo' }).click();
  await expect(composer).toBeVisible();
  await expect(home).toHaveCount(0);
  await expect(page.getByRole('tab')).toHaveCount(1);
  await expect(page.getByRole('tab').first()).toHaveAttribute('aria-selected', 'true');

  // Trang chủ with a tab open: Home shows, the tab stays.
  await homeBtn.click();
  await expect(home).toBeVisible();
  await expect(composer).toHaveCount(0);
  await expect(page.getByRole('tab')).toHaveCount(1);
  await expect(page.getByRole('tab').first()).toHaveAttribute('aria-selected', 'false');

  // Back to the chat, then close its tab: the last tab closed shows Home.
  await page.getByRole('tab').first().click();
  await expect(composer).toBeVisible();
  await page.getByRole('tab').first().getByRole('button', { name: 'Đóng tab' }).click();
  await expect(home).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(0);
  await expect(homeBtn).toHaveAttribute('aria-pressed', 'true');

  // Opening and closing tabs never wrote the old keys.
  expect(savedTabs(userData)).toEqual(saved);
});

test('Workflows and Tác vụ nền open as popups on top of Home and close with Esc', async () => {
  run = await launchApp();
  const { page } = run;
  await waitForHostReady(page);
  const home = page.locator('.screen.home');
  await expect(home).toBeVisible();

  await page.locator('.nav-item', { hasText: 'Tác vụ nền' }).click();
  const tasks = page.getByRole('dialog', { name: 'Tác vụ nền' });
  await expect(tasks).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(tasks).toHaveCount(0);

  await home.getByRole('button', { name: /^Workflows/ }).click();
  const wf = page.getByRole('dialog', { name: 'Workflows' });
  await expect(wf).toBeVisible();
  await wf.getByRole('button', { name: 'Đóng' }).click();
  await expect(wf).toHaveCount(0);
  await expect(home).toBeVisible();
});
