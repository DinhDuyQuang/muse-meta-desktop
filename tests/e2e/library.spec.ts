import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchApp, PIXEL_PNG, stubOpenDialog, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

function files(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

test('LIB-01: a file added to the Thư viện is stored once, has a thumbnail, survives a relaunch and stays out of git', async () => {
  test.setTimeout(180_000);
  let fixture = '';
  run = await launchApp({
    setup: ({ userData, project }) => {
      // The pinned project is a git repository; the Library must never write into it.
      execFileSync('git', ['init', '-q'], { cwd: project });
      const dir = join(userData, 'fixtures');
      mkdirSync(dir);
      fixture = join(dir, 'anh-mau.png');
      writeFileSync(fixture, PIXEL_PNG);
    },
  });
  const { app, page, userData, project } = run;
  await waitForHostReady(page);
  const blobs = join(userData, 'data', 'library', 'blobs');

  const nav = page.locator('aside.sidebar').getByRole('button', { name: 'Thư viện' });
  await nav.click();
  const popup = page.getByRole('dialog', { name: 'Thư viện' });
  await expect(popup).toBeVisible();
  await expect(popup.getByText('Thư viện trống')).toBeVisible();

  // Thêm file… → the card with its thumbnail.
  await stubOpenDialog(app, [fixture]);
  await popup.getByRole('button', { name: 'Thêm file…' }).click();
  const card = popup.locator('.lib-card').filter({ hasText: 'anh-mau.png' });
  await expect(card).toHaveCount(1);
  const thumb = card.locator('img');
  await expect(thumb).toHaveAttribute('src', /^muse-media:\/\/thumb\//);
  await expect.poll(() => thumb.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(1);
  expect(files(blobs)).toHaveLength(1);
  expect(files(join(userData, 'data', 'library', 'thumbs'))).toHaveLength(1);

  // Preview pane: metadata of the selected file.
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  const preview = popup.getByRole('complementary', { name: /Xem trước: anh-mau\.png/ });
  await expect(preview).toContainText('image/png');
  await expect(preview).toContainText('Chưa gửi trong chat nào');

  // Same file again: still one item, one blob, and a notice instead of a copy.
  await popup.getByRole('button', { name: 'Thêm file…' }).click();
  await expect(page.locator('.toast').filter({ hasText: 'đã có trong Thư viện' }).first()).toBeVisible();
  await expect(popup.locator('.lib-card')).toHaveCount(1);
  expect(files(blobs)).toHaveLength(1);

  // Tag + filter by tag and kind.
  await preview.getByRole('textbox', { name: 'Thêm tag' }).fill('mẫu');
  await preview.getByRole('button', { name: 'Thêm', exact: true }).click();
  await expect(preview.locator('.lib-tag')).toHaveText(['mẫu']);
  await popup.getByRole('combobox', { name: 'Loại file' }).selectOption('video');
  await expect(popup.getByText('Không có file nào khớp bộ lọc')).toBeVisible();
  await popup.getByRole('button', { name: 'Xoá bộ lọc' }).click();
  await popup.getByRole('combobox', { name: 'Tag' }).selectOption('mẫu');
  await expect(popup.locator('.lib-card')).toHaveCount(1);

  // Nothing in the project's git status.
  expect(execFileSync('git', ['status', '--porcelain'], { cwd: project, encoding: 'utf8' }).trim()).toBe('');

  // Relaunch on the same profile: the item is still there, with its tag.
  await run.close({ keep: true });
  run = await launchApp({ reuse: userData });
  await waitForHostReady(run.page);
  await run.page.locator('aside.sidebar').getByRole('button', { name: 'Thư viện' }).click();
  const again = run.page.getByRole('dialog', { name: 'Thư viện' });
  const card2 = again.locator('.lib-card').filter({ hasText: 'anh-mau.png' });
  await expect(card2).toHaveCount(1);
  await card2.click();
  await expect(again.getByRole('complementary', { name: /Xem trước: anh-mau\.png/ }).locator('.lib-tag')).toHaveText(['mẫu']);
  expect(files(blobs)).toHaveLength(1);
  expect(execFileSync('git', ['status', '--porcelain'], { cwd: run.project, encoding: 'utf8' }).trim()).toBe('');

  // Delete (confirmed): row, blob and thumbnail go.
  await again.getByRole('button', { name: 'Xoá', exact: true }).click();
  const confirm = run.page.getByRole('dialog', { name: 'Xoá file khỏi Thư viện' });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Xoá', exact: true }).click();
  await expect(again.getByText('Thư viện trống')).toBeVisible();
  expect(files(blobs)).toHaveLength(0);
});
