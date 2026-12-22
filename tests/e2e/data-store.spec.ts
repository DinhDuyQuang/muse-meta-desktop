import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchApp, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

async function openDiagnostics(page: Page): Promise<void> {
  await page.locator('.profile-card [aria-label="Cài đặt"]').click();
  await page.locator('.settings-nav').getByRole('button', { name: 'Chẩn đoán' }).click();
}

test('Diagnostics shows the app database under <userData>/data/db, healthy', async () => {
  run = await launchApp();
  const { page, userData } = run;
  await waitForHostReady(page);
  await openDiagnostics(page);
  const group = page.getByTestId('app-data');
  await expect(group).toBeVisible();
  await expect(group.getByTestId('db-path')).toHaveText(join(userData, 'data', 'db', 'app.db'));
  await expect(group.getByTestId('db-state')).toHaveText('ok');
  await expect(group).toContainText(join(userData, 'data'));
  // "Sao lưu ngay" writes one backup next to the database.
  await group.getByRole('button', { name: 'Sao lưu ngay' }).click();
  await expect.poll(() => readdirSync(join(userData, 'data', 'db', 'backups')).filter((n) => /^app-.*-v\d+\.db$/.test(n)).length).toBe(1);
});

test('a garbage app.db shows the recovery screen; "Tạo cơ sở dữ liệu mới" brings the app back', async () => {
  run = await launchApp({
    setup: ({ userData }) => {
      const dir = join(userData, 'data', 'db');
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'app.db'), 'not a database '.repeat(400));
    },
  });
  const { page, userData } = run;
  const screen = page.locator('.db-error');
  await expect(screen).toBeVisible({ timeout: 30_000 });
  await expect(screen.getByRole('heading', { name: 'Không mở được dữ liệu của Muse Desktop' })).toBeVisible();
  await expect(screen.getByRole('alert')).toContainText('cơ sở dữ liệu');
  await expect(screen.getByRole('button', { name: 'Khôi phục từ backup' })).toBeDisabled();
  await expect(page.locator('.tabbar')).toHaveCount(0);

  await screen.getByRole('button', { name: 'Tạo cơ sở dữ liệu mới' }).click();
  const dialog = page.locator('.confirm-modal');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Tạo cơ sở dữ liệu mới' }).click();

  await expect(screen).toHaveCount(0);
  await waitForHostReady(page);
  await expect(page.locator('.tabbar')).toBeVisible();
  const files = readdirSync(join(userData, 'data', 'db'));
  expect(files).toContain('app.db');
  expect(files.some((n) => /^app\.db\.broken-/.test(n))).toBe(true);
});
