import { expect, test, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { launchApp, mspRead, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

/** A solid-colour RGB PNG. */
function solidPng(w: number, h: number, shade: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, shade)]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}

const ORIGINAL = solidPng(2400, 1600, 0x40);
const RESULT = solidPng(800, 600, 0xd0);

type Node = Record<string, unknown>;
function userMessages(v: unknown, out: Node[] = []): Node[] {
  if (Array.isArray(v)) for (const x of v) userMessages(x, out);
  else if (v && typeof v === 'object') {
    const o = v as Node;
    if (o.kind === 'userMessage') out.push(o);
    for (const x of Object.values(o)) userMessages(x, out);
  }
  return out;
}

const zoomText = (page: Page) => page.locator('.lb-zoom').innerText();
const pct = async (page: Page) => Number((await zoomText(page)).replace('%', ''));

test('CHAT-03: image viewer zooms, pans and fits; an edit makes a new version (echo) and the original is always one click away', async () => {
  test.setTimeout(180_000);
  run = await launchApp({
    setup: ({ userData }) => {
      const general = join(userData, 'data', 'general');
      mkdirSync(general, { recursive: true });
      writeFileSync(join(general, 'hinh-lon.png'), ORIGINAL);
      // The "edited" file the echo answer will name: written "after" the edit starts (mtime in the future).
      const out = join(general, 'ket-qua.png');
      writeFileSync(out, RESULT);
      const future = new Date(Date.now() + 30 * 60_000);
      utimesSync(out, future, future);
    },
  });
  const { app, page, userData } = run;
  const general = join(userData, 'data', 'general');
  const savePath = join(userData, 'tai-ve.png');
  await waitForHostReady(page);
  await app.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath: p })) as unknown as typeof dialog.showSaveDialog;
  }, savePath);

  await page.locator('.new-session').click();
  await page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' }).getByRole('button', { name: 'Tạo' }).click();
  const box = page.getByRole('textbox', { name: 'Soạn tin nhắn' });
  await expect(box).toBeEnabled();
  const prompt = `Ảnh: hinh-lon.png ${Date.now()}`;
  await box.fill(prompt);
  await box.press('Enter');
  const open = page.getByRole('button', { name: 'Xem ảnh hinh-lon.png' }).first();
  await expect(open).toBeVisible({ timeout: 30_000 });

  // --- Lightbox ---
  await open.click();
  // The title follows the shown version, so the dialog is found by its class.
  const viewer = page.locator('.modal.lightbox');
  await expect(viewer).toBeVisible();
  await expect(viewer).toHaveAccessibleName(/^hinh-lon\.png/);
  const stage = viewer.locator('.lb-stage');
  const img = stage.locator('img');
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(2400);
  // Fit: the whole 2400×1600 image inside the stage, so below 100 %.
  const fitBtn = viewer.getByRole('button', { name: 'Vừa khung' });
  const actualBtn = viewer.getByRole('button', { name: '100%' });
  await expect(fitBtn).toHaveAttribute('aria-pressed', 'true');
  const fit = await pct(page);
  expect(fit).toBeGreaterThan(0);
  expect(fit).toBeLessThan(100);
  const stageBox = (await stage.boundingBox())!;
  // The transform animates (150 ms): wait for the fitted box.
  await expect.poll(async () => (await img.boundingBox())!.width).toBeLessThanOrEqual(stageBox.width + 1);
  expect((await img.boundingBox())!.height).toBeLessThanOrEqual(stageBox.height + 1);
  // No version section yet: this image was never edited.
  await expect(viewer.getByRole('heading', { name: 'Phiên bản' })).toHaveCount(0);

  // Keyboard: 1 = actual size, + = one step in, 0 = fit again.
  await stage.focus();
  await page.keyboard.press('1');
  await expect(viewer.locator('.lb-zoom')).toHaveText('100%');
  await expect(actualBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(fitBtn).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('+');
  await expect(viewer.locator('.lb-zoom')).toHaveText('125%');
  await page.keyboard.press('-');
  await expect(viewer.locator('.lb-zoom')).toHaveText('100%');
  // Arrows pan the enlarged image; the transform moves.
  const before = await img.evaluate((el) => el.style.transform);
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => img.evaluate((el) => el.style.transform)).not.toBe(before);
  // Drag pans too.
  const t1 = await img.evaluate((el) => el.style.transform);
  await page.mouse.move(stageBox.x + stageBox.width / 2, stageBox.y + stageBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(stageBox.x + stageBox.width / 2 - 120, stageBox.y + stageBox.height / 2 - 60, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => img.evaluate((el) => el.style.transform)).not.toBe(t1);
  await page.keyboard.press('0');
  await expect(fitBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(viewer.locator('.lb-zoom')).toHaveText(`${fit}%`);
  // The wheel zooms in around the pointer.
  await page.mouse.move(stageBox.x + stageBox.width / 2, stageBox.y + stageBox.height / 2);
  await page.mouse.wheel(0, -200);
  await expect.poll(() => pct(page)).toBeGreaterThan(fit);
  // Buttons do the same.
  await fitBtn.click();
  await expect(viewer.locator('.lb-zoom')).toHaveText(`${fit}%`);
  await viewer.getByRole('button', { name: 'Phóng to' }).click();
  await expect.poll(() => pct(page)).toBeGreaterThan(fit);
  await actualBtn.click();
  await expect(viewer.locator('.lb-zoom')).toHaveText('100%');

  // Esc closes and gives focus back to the image button.
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await expect(open).toBeFocused();

  // --- Edit (echo: the answer repeats the request, which names ket-qua.png) ---
  await open.click();
  await expect(viewer).toBeVisible();
  const request = viewer.getByRole('textbox', { name: 'Yêu cầu sửa' });
  const editBtn = viewer.getByRole('button', { name: 'Sửa ảnh…' });
  await expect(editBtn).toBeDisabled();
  await request.fill('đổi nền thành trắng, lưu thành ket-qua.png');
  await editBtn.click();
  const confirm = page.getByRole('dialog', { name: 'Sửa ảnh' });
  await expect(confirm).toBeVisible();
  await expect(confirm.locator('.risk-badge.risk-model')).toContainText('Dùng model');
  // Huỷ: nothing is sent, no version.
  await confirm.getByRole('button', { name: 'Huỷ' }).click();
  await expect(confirm).toBeHidden();
  await expect(viewer.getByRole('heading', { name: 'Phiên bản' })).toHaveCount(0);

  await editBtn.click();
  await confirm.getByRole('button', { name: 'Sửa ảnh' }).click();
  const versions = viewer.locator('.lb-versions');
  await expect(versions.getByRole('button', { name: /Bản 1.*Xong/ })).toBeVisible({ timeout: 30_000 });
  // The new version is shown: the result file.
  await expect(viewer).toHaveAccessibleName(/ket-qua\.png · Bản 1/);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(800);
  // The original stays as it was.
  expect(readFileSync(join(general, 'hinh-lon.png')).equals(ORIGINAL)).toBe(true);

  // The turn carried the image as an image part (TurnInputPart image).
  let sid = '';
  await expect
    .poll(async () => {
      const r = await mspRead<{ sessions: Array<{ sessionId: string; firstUserPrompt?: string }> }>(page, 'session/list', { limit: 50, workspaceRoot: general });
      sid = (r.ok && r.result.sessions.find((s) => (s.firstUserPrompt || '').includes(prompt))?.sessionId) || '';
      return sid;
    }, { timeout: 30_000 })
    .not.toBe('');
  const read = await mspRead(page, 'session/read', { sessionId: sid, excludeItems: false });
  const edits = userMessages(read.ok ? read.result : null).filter((m) => Array.isArray(m.attachments) && (m.attachments as Node[]).some((a) => a.type === 'image' && a.mediaType === 'image/png'));
  expect(edits).toHaveLength(1);

  // Back to the original: served from Desktop's copy, byte for byte.
  await viewer.getByRole('button', { name: 'Về bản gốc' }).click();
  await expect(viewer).toHaveAccessibleName(/hinh-lon\.png · Bản gốc/);
  await expect(img).toHaveAttribute('src', /^muse-media:\/\/imgsrc\//);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(2400);
  await viewer.getByRole('button', { name: 'Tải về' }).click();
  await expect.poll(() => existsSync(savePath)).toBe(true);
  expect(readFileSync(savePath).equals(ORIGINAL)).toBe(true);
  const copies = readdirSync(join(userData, 'data', 'image-versions'));
  expect(copies).toHaveLength(1);
  expect(readFileSync(join(userData, 'data', 'image-versions', copies[0])).equals(ORIGINAL)).toBe(true);

  // A second edit whose answer names no new image: "Không có ảnh mới", never a fake success.
  await request.fill('làm ảnh sáng hơn');
  await viewer.getByRole('button', { name: 'Sửa ảnh…' }).click();
  await confirm.getByRole('button', { name: 'Sửa ảnh' }).click();
  await expect(versions.getByRole('button', { name: /Bản 2.*Không có ảnh mới/ })).toBeVisible({ timeout: 30_000 });
  await expect(viewer.locator('.lb-empty')).toContainText('không có file ảnh mới');
  await viewer.locator('.lb-empty').getByRole('button', { name: 'Về bản gốc' }).click();
  await expect(viewer).toHaveAccessibleName(/Bản gốc/);
  // Opening the result image from the chat shows the same chain.
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  const openResult = page.getByRole('button', { name: 'Xem ảnh ket-qua.png' }).first();
  await expect(openResult).toBeVisible({ timeout: 15_000 });
  await openResult.click();
  const v2 = page.locator('.modal.lightbox');
  await expect(v2).toBeVisible();
  await expect(v2).toHaveAccessibleName(/^ket-qua\.png · Bản 1/);
  await expect(v2.locator('.lb-versions li')).toHaveCount(3);
  expect(readFileSync(join(general, 'hinh-lon.png')).equals(ORIGINAL)).toBe(true);
});
