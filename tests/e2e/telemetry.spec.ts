import { expect, test } from '@playwright/test';
import { launchApp, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

test('TOK-01: local per-turn telemetry records an echo turn and shows in Settings ▸ Chẩn đoán', async () => {
  test.setTimeout(90_000);
  run = await launchApp();
  const { page } = run;
  await waitForHostReady(page);

  await page.locator('.new-session').click();
  const pop = page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' });
  await pop.getByRole('button', { name: 'Tạo' }).click();

  const box = page.getByRole('textbox', { name: 'Soạn tin nhắn' });
  await expect(box).toBeEnabled();
  await box.fill('Kiểm tra đo lường token');
  await box.press('Enter');
  await expect(page.locator('.msg.agent')).toHaveCount(1, { timeout: 30_000 });

  await page.getByRole('button', { name: 'Cài đặt' }).click();
  const settings = page.getByRole('dialog', { name: 'Cài đặt' });
  await expect(settings).toBeVisible();
  await settings.getByRole('button', { name: /Chẩn đoán/ }).click();

  const section = settings.getByTestId('telemetry-diagnostics');
  await expect(section).toBeVisible();
  await expect(section).toContainText(/1 lượt/);

  const table = settings.getByRole('table', { name: 'Lịch sử đo lường token' });
  await expect(table).toContainText('completed');
});
