import { expect, test } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchApp, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

test('SecretStore UI: Settings ▸ Bí mật masks values, shows usage, tests and removes; Settings ▸ Kết nối renders', async () => {
  test.setTimeout(90_000);
  run = await launchApp();
  const { page, userData } = run;
  await waitForHostReady(page);

  await page.locator('aside.sidebar').getByRole('button', { name: 'Cài đặt' }).click();
  const settings = page.getByRole('dialog', { name: 'Cài đặt' });
  await settings.getByRole('button', { name: /Bí mật/ }).click();

  await settings.getByRole('textbox', { name: 'Tên secret' }).fill('github.clientId');
  await settings.getByLabel('Giá trị secret').fill('my-secret-client-id');
  await settings.getByRole('button', { name: 'Lưu secret' }).click();

  const card = settings.locator('[data-secret-name="github.clientId"]');
  await expect(card).toBeVisible();
  await expect(card).toContainText('••••••••');
  await expect(card).toContainText('GitHub');
  await expect(card).not.toContainText('my-secret-client-id');

  // secrets.json exists in isolated userData and does not store plaintext
  const secFile = join(userData, 'secrets.json');
  expect(existsSync(secFile)).toBe(true);
  expect(readFileSync(secFile, 'utf8')).not.toContain('my-secret-client-id');

  await card.getByRole('button', { name: 'Kiểm tra' }).click();
  await expect(page.locator('.toasts')).toContainText('Giải mã thành công');

  await card.getByRole('button', { name: 'Xoá' }).click();
  await page.getByRole('dialog', { name: 'Xoá secret' }).getByRole('button', { name: 'Xoá' }).click();
  await expect(card).toHaveCount(0);

  await settings.getByRole('button', { name: /Kết nối/ }).click();
  await expect(settings.getByTestId('connections-tab')).toContainText('GitHub');
  await expect(settings.getByTestId('connections-tab')).toContainText('Vercel');
  await expect(settings.getByTestId('connections-tab')).toContainText('Telegram');
});
