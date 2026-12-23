import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchApp, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

test('Settings Appearance (background, fonts, cursors), Personalization layout, and Workflows popup have no overlap and persist', async () => {
  run = await launchApp();
  const { page, userData } = run;
  await waitForHostReady(page);

  // Open Settings ▸ Giao diện
  await page.getByRole('button', { name: 'Cài đặt', exact: true }).first().click();
  await page.getByRole('button', { name: 'Giao diện', exact: true }).click();
  const body = page.locator('.settings-body');

  // 1. Background artwork activates, shows .app-bg-layer, makes .main transparent
  await body.getByRole('button', { name: 'Lưới kỹ thuật' }).click();
  await expect(page.locator('.app')).toHaveAttribute('data-has-bg', '1');
  await expect(page.locator('.app-bg-layer')).toBeVisible();
  const mainBg = await page.locator('.main').evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(mainBg).toBe('rgba(0, 0, 0, 0)');

  // 2. Per-area fonts update CSS vars and computed fontFamily on .settings-body
  const beforeFont = await body.evaluate((el) => getComputedStyle(el).fontFamily);
  await body.getByRole('button', { name: /Tiếng Việt rõ nét/i }).click();
  const afterFont = await body.evaluate((el) => getComputedStyle(el).fontFamily);
  expect(afterFont).toContain('Be Vietnam Pro');
  expect(afterFont).not.toBe(beforeFont);

  // 3. Custom cursors apply to .app
  await body.getByRole('button', { name: 'Neon Xanh' }).click();
  await body.getByRole('button', { name: 'Áp dụng', exact: true }).click();
  await expect(page.locator('.app')).toHaveAttribute('data-custom-cursor', '1');
  const cursorVar = await page.locator('.app').evaluate((el) => el.style.getPropertyValue('--cursor-default'));
  expect(cursorVar).toContain('data:image/svg+xml');

  // 4. Verify .settings-group buttons have inset padding (never flush with border)
  const flushIssues = await body.evaluate(() => {
    const issues: string[] = [];
    for (const grp of document.querySelectorAll('.settings-group')) {
      const gr = grp.getBoundingClientRect();
      for (const btn of grp.querySelectorAll('button')) {
        const br = btn.getBoundingClientRect();
        if (br.width === 0 || br.height === 0) continue;
        if (br.left - gr.left < 6 || gr.right - br.right < 6 || br.top - gr.top < 6 || gr.bottom - br.bottom < 6) {
          issues.push(`${btn.textContent?.trim()}: inset=(${Math.round(br.left - gr.left)},${Math.round(br.top - gr.top)},${Math.round(gr.right - br.right)},${Math.round(gr.bottom - br.bottom)})`);
        }
      }
    }
    return issues;
  });
  expect(flushIssues).toEqual([]);

  // 5. Personalization tab: textarea is stacked (full-width below label) and action bar has padding
  await page.getByRole('button', { name: 'Cá nhân hoá', exact: true }).click();
  const textarea = page.getByLabel('Hướng dẫn mặc định');
  await expect(textarea).toBeVisible();
  const layout = await textarea.evaluate((el) => {
    const field = el.closest('.ui-field')!;
    const label = field.querySelector('.ui-field-text')!;
    const tr = el.getBoundingClientRect();
    const lr = label.getBoundingClientRect();
    const gr = field.closest('.settings-group')!.getBoundingClientRect();
    return { width: tr.width, top: tr.top, labelBottom: lr.bottom, groupWidth: gr.width };
  });
  expect(layout.top).toBeGreaterThanOrEqual(layout.labelBottom - 1);
  expect(layout.width).toBeGreaterThan(layout.groupWidth * 0.8);

  // Close Settings
  await page.getByRole('button', { name: 'Đóng' }).first().click();

  // 6. Workflows popup: .screen-note must NOT overlap the segmented filter bar
  await page.getByRole('button', { name: /Workflows/i }).first().click();
  const segRect = await page.locator('.popup-workflows [role="radiogroup"]').boundingBox();
  const noteRect = await page.locator('.popup-workflows .screen-note').boundingBox();
  expect(segRect).not.toBeNull();
  expect(noteRect).not.toBeNull();
  expect(noteRect!.y).toBeGreaterThanOrEqual(segRect!.y + segRect!.height);

  // 7. Verify all changes were persisted to userSettings.json
  const saved = JSON.parse(readFileSync(join(userData, 'userSettings.json'), 'utf8'));
  expect(saved.background?.enabled).toBe(true);
  expect(saved.background?.presetId).toBe('grid-mesh');
  expect(saved.fonts?.preset).toBe('vietnamese-clean');
  expect(saved.cursors).toEqual({ enabled: true, packId: 'neon-ring' });
});
