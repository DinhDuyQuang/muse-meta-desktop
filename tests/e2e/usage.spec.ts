import { expect, test } from '@playwright/test';
import { launchApp, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

test('usage ring next to the composer opens the popover; the Right Sidebar has no usage panel', async () => {
  const now = Date.now();
  // The last observation saved by a previous run; usage/refresh is refused so the real account
  // is never asked and the figures stay these (shown as "dữ liệu cũ" with the refresh error).
  const lastUsage = {
    observedAtMs: now - 60 * 60_000,
    tier: 'test-tier',
    window: { usedPercent: 42, resetsAtMs: now + 2 * 3_600_000, windowDurationMins: 300 },
    weekly: { usedPercent: 75, resetsAtMs: now + 3 * 86_400_000 },
  };
  run = await launchApp({ prefs: { lastUsage }, env: { MUSE_DESKTOP_TEST_DISABLE_METHODS: 'usage/refresh' } });
  const { page } = run;
  await waitForHostReady(page);

  // Dashboard and ring read the same selector: same numbers.
  await expect(page.getByRole('img', { name: 'Cửa sổ 5 giờ: đã dùng 42%' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Hạn mức tuần: đã dùng 75%' })).toBeVisible();

  await page.locator('.new-session').click();
  await page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' }).getByRole('button', { name: 'Tạo' }).click();
  const composer = page.getByRole('textbox', { name: 'Soạn tin nhắn' });
  await expect(composer).toBeVisible();

  // The ring shows the block closest to its limit (weekly 75 % → warning tone).
  const ring = page.locator('.composer-bar').getByRole('button', { name: /^Mức sử dụng:/ });
  await expect(ring).toHaveAttribute('aria-label', /Hạn mức tuần đã dùng 75%.*dữ liệu cũ/);
  await expect(ring).toHaveAttribute('data-tone', 'warning');
  await expect(ring).toHaveAttribute('aria-expanded', 'false');

  const pop = page.getByRole('dialog', { name: 'Mức sử dụng' });
  // Hover previews it, leaving closes it.
  await ring.hover();
  await expect(pop).toBeVisible();
  await page.mouse.move(5, 5);
  await expect(pop).toBeHidden();

  // Click pins it: 5 giờ + tuần, fetched-at, time zone, old-data label, the refresh error, Làm mới.
  await ring.click();
  await expect(pop).toBeVisible();
  await expect(ring).toHaveAttribute('aria-expanded', 'true');
  await expect(pop.locator('[data-block="window"]')).toContainText('Cửa sổ 5 giờ');
  await expect(pop.locator('[data-block="window"]')).toContainText('42%');
  await expect(pop.locator('[data-block="weekly"]')).toContainText('Hạn mức tuần');
  await expect(pop.locator('[data-block="weekly"]')).toContainText('75%');
  await expect(pop.getByRole('progressbar', { name: 'Hạn mức tuần' })).toHaveAttribute('aria-valuenow', '75');
  await expect(pop).toContainText('Lấy lúc');
  await expect(pop).toContainText('Dữ liệu cũ');
  await expect(pop).toContainText(/Giờ theo múi giờ .+ \(UTC[+-]\d\d:\d\d\)/);
  await expect(pop.getByRole('alert')).toContainText('MUSE_DESKTOP_TEST_DISABLE_METHODS');
  await expect(pop.getByRole('button', { name: 'Làm mới' })).toBeEnabled();

  // Esc closes it and gives focus back to the ring.
  await page.keyboard.press('Escape');
  await expect(pop).toBeHidden();
  await expect(ring).toBeFocused();

  // /usage opens the popover.
  await composer.fill('/usage');
  await composer.press('Enter');
  await expect(pop).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(pop).toBeHidden();

  // Right Sidebar: no usage button in the header, no allowance in the status panel.
  await expect(page.locator('.header').getByRole('button', { name: 'Mức sử dụng', exact: true })).toHaveCount(0);
  await page.locator('.header').getByRole('button', { name: 'Trạng thái' }).click();
  const side = page.locator('aside.sidepanel');
  await expect(side).toBeVisible();
  await expect(side.getByRole('heading', { name: 'Trạng thái' })).toBeVisible();
  await expect(side).not.toContainText('Hạn mức');
  await expect(page.locator('aside.sidepanel[aria-label="Mức sử dụng"]')).toHaveCount(0);
});
