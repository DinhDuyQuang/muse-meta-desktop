import { expect, test } from '@playwright/test';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LibrarySnapshot, MuseApi } from '../../src/shared/ipc';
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

test('STORE-02: Settings ▸ Lưu trữ shows the Library size, "Dọn…" on Cache lists and deletes only cache items, the Library file still opens, integrity is ok', async () => {
  test.setTimeout(180_000);
  let png = '';
  run = await launchApp({
    setup: ({ userData }) => {
      const dir = join(userData, 'fixtures');
      mkdirSync(dir);
      png = join(dir, 'anh-luu-tru.png');
      writeFileSync(png, PIXEL_PNG);
      // Rebuildable data a later feature would keep in <data>/cache.
      const cache = join(userData, 'data', 'cache');
      mkdirSync(join(cache, 'du-an-a'), { recursive: true });
      writeFileSync(join(cache, 'tom-tat.json'), JSON.stringify({ summary: 'tóm tắt' }));
      writeFileSync(join(cache, 'du-an-a', 'chunk.bin'), Buffer.alloc(2048, 7));
      // A chat file in the general folder and a memory file: never part of a cache cleanup.
      mkdirSync(join(userData, 'data', 'general'), { recursive: true });
      writeFileSync(join(userData, 'data', 'general', 'ghi-chu.txt'), 'chat chung');
      mkdirSync(join(userData, 'data', 'memory'), { recursive: true });
      writeFileSync(join(userData, 'data', 'memory', 'global.json'), '{}');
    },
  });
  const { app, page, userData } = run;
  await waitForHostReady(page);
  const data = join(userData, 'data');

  // A Library file first.
  await page.locator('aside.sidebar').getByRole('button', { name: 'Thư viện', exact: true }).click();
  const lib = page.getByRole('dialog', { name: 'Thư viện' });
  await stubOpenDialog(app, [png]);
  await lib.getByRole('button', { name: 'Thêm file…' }).click();
  await expect(lib.locator('.lib-card')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(lib).toBeHidden();
  const item = (await page.evaluate(() => (window as unknown as { muse: MuseApi }).muse.library.list({}))) as LibrarySnapshot;
  const libraryFiles = files(join(data, 'library'));
  expect(libraryFiles.length).toBeGreaterThan(0);

  // Settings ▸ Lưu trữ.
  await page.locator('.profile-card [aria-label="Cài đặt"]').click();
  await page.locator('.settings-nav').getByRole('button', { name: 'Lưu trữ' }).click();
  const libCard = page.locator('.storage-card[data-group="library"]');
  await expect(libCard).toBeVisible();
  await expect(libCard).toContainText('dữ liệu gốc');
  await expect(page.getByTestId('storage-bytes-library')).not.toHaveText('0 B');
  await expect(libCard.getByRole('button', { name: 'Dọn…' })).toHaveCount(0);
  await expect(libCard.getByRole('button', { name: 'Mở Thư viện' })).toBeVisible();
  const cacheCard = page.locator('.storage-card[data-group="cache"]');
  await expect(cacheCard).toContainText('tái tạo được');
  await expect(cacheCard).toContainText('2 file');
  for (const g of ['memory', 'rag', 'trash', 'temp', 'db']) await expect(page.locator(`.storage-card[data-group="${g}"]`)).toBeVisible();

  // Dọn… on Cache: the confirmation lists exactly the cache entries, nothing else.
  const before = Object.fromEntries(['library', 'general', 'memory'].map((k) => [k, files(join(data, k))]));
  await cacheCard.getByRole('button', { name: 'Dọn…' }).click();
  const confirm = page.getByRole('dialog', { name: 'Dọn Cache' });
  await expect(confirm).toBeVisible();
  const listed = await confirm.locator('.detail-list li').allTextContents();
  expect(listed).toHaveLength(2);
  expect(listed[0]).toMatch(/^cache\/du-an-a\/ · 2 KB$/);
  expect(listed[1]).toMatch(/^cache\/tom-tat\.json · \d+ B$/);
  expect(listed.join('\n')).not.toMatch(/library|blobs|general|memory|app\.db/);
  await expect(confirm.getByRole('button', { name: 'Huỷ' })).toBeVisible();
  await confirm.getByRole('button', { name: 'Dọn Cache' }).click();
  await expect(confirm).toBeHidden();
  await expect.poll(() => readdirSync(join(data, 'cache'))).toEqual([]);
  await expect(cacheCard).toContainText('0 file');
  for (const [k, list] of Object.entries(before)) expect(files(join(data, k))).toEqual(list);

  // Kiểm tra toàn vẹn → ok.
  const dbCard = page.locator('.storage-card[data-group="db"]');
  await dbCard.getByRole('button', { name: 'Kiểm tra toàn vẹn' }).click();
  await expect(page.getByTestId('storage-integrity')).toHaveText('ok');
  await expect(dbCard).toContainText('Phiên bản schema');

  // The Library file still opens: Mở Thư viện → preview image loads from the blob.
  await libCard.getByRole('button', { name: 'Mở Thư viện' }).click();
  await expect(lib).toBeVisible();
  await lib.locator('.lib-card').filter({ hasText: 'anh-luu-tru.png' }).click();
  const img = lib.getByRole('complementary', { name: /Xem trước: anh-luu-tru\.png/ }).locator('.lib-media img');
  await expect(img).toHaveAttribute('src', `muse-media://library/${item.items[0].id}`);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBe(1);
});
