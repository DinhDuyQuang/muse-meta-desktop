import { expect, test, type Page } from '@playwright/test';
import { launchApp, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

async function newGeneralChat(page: Page): Promise<void> {
  await page.locator('.new-session').click();
  const pop = page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' });
  await expect(pop).toBeVisible();
  await pop.getByRole('button', { name: 'Tạo' }).click();
  await expect(pop).toHaveCount(0);
}

test('CHAT-04: animated SVG mascot in empty new chat, stops on Reduce Motion, app logo unchanged', async () => {
  test.setTimeout(90_000);
  run = await launchApp();
  const { page } = run;
  await waitForHostReady(page);

  // App logo in Sidebar stays intact.
  await expect(page.locator('aside.sidebar svg.logo')).toBeVisible();

  await newGeneralChat(page);

  const mascot = page.getByRole('img', { name: 'Linh vật Muse' });
  await expect(mascot).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Cuộc trò chuyện mới' })).toBeVisible();

  // Mascot must not overlap the composer.
  const mascotBox = await mascot.boundingBox();
  const composerBox = await page.locator('.composer').boundingBox();
  expect(mascotBox).not.toBeNull();
  expect(composerBox).not.toBeNull();
  expect(mascotBox!.y + mascotBox!.height).toBeLessThanOrEqual(composerBox!.y);

  // Animation is active by default.
  const activeAnim = await page.locator('.mascot-body').evaluate((el) => getComputedStyle(el).animationName);
  expect(activeAnim).not.toBe('none');

  // Turning on "Giảm chuyển động" in Settings ▸ Giao diện stops mascot animation.
  await page.getByRole('button', { name: 'Cài đặt' }).click();
  const settings = page.getByRole('dialog', { name: 'Cài đặt' });
  await expect(settings).toBeVisible();
  await settings.getByRole('button', { name: /Giao diện/ }).click();
  const reduceSwitch = settings.getByRole('switch', { name: 'Giảm chuyển động' });
  await reduceSwitch.click();
  await settings.getByRole('button', { name: 'Đóng' }).click();

  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  const reducedAnim = await page.locator('.mascot-body').evaluate((el) => getComputedStyle(el).animationName);
  expect(reducedAnim).toBe('none');

  // Turn off app setting and test OS prefers-reduced-motion.
  await page.getByRole('button', { name: 'Cài đặt' }).click();
  await expect(settings).toBeVisible();
  await settings.getByRole('button', { name: /Giao diện/ }).click();
  await settings.getByRole('switch', { name: 'Giảm chuyển động' }).click();
  await settings.getByRole('button', { name: 'Đóng' }).click();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  const mediaReducedAnim = await page.locator('.mascot-body').evaluate((el) => getComputedStyle(el).animationName);
  expect(mediaReducedAnim).toBe('none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // Sending a message hides the empty-state mascot.
  const box = page.getByRole('textbox', { name: 'Soạn tin nhắn' });
  await expect(box).toBeEnabled();
  await box.fill('Xin chào Muse');
  await box.press('Enter');
  await expect(page.locator('.msg.user').filter({ hasText: 'Xin chào Muse' })).toBeVisible({ timeout: 30_000 });
  await expect(mascot).toHaveCount(0);
});
