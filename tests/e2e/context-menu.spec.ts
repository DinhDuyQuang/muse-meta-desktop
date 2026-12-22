import { expect, test, type Locator, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { launchApp, PIXEL_PNG, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

type G = { __copied: string[]; __images: Array<{ type: string; width: number; height: number }> };
const copied = (r: Launched) => r.app.evaluate(() => (globalThis as unknown as G).__copied);

/** A contextmenu event on `loc` without a mousedown first, so the current selection stays as it is. */
async function contextAt(loc: Locator): Promise<void> {
  await loc.evaluate((el) => {
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: Math.round(r.left + 8), clientY: Math.round(r.top + r.height / 2) }));
  });
}

function menu(page: Page, name: string): Locator {
  return page.getByRole('menu', { name });
}

async function labels(m: Locator): Promise<string[]> {
  await expect(m).toBeVisible();
  return m.locator('.dropdown-item .label').allTextContents();
}

/** A solid-colour RGB PNG big enough to right-click (the 1×1 fixture renders too small to hit). */
function solidPng(w: number, h: number): Buffer {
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
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 0x5a)]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}
const IMAGE = solidPng(64, 48);

const CODE = 'const a = 1;';
const PROMPT = ['Ảnh: hinh-mau.png', '', '```ts', CODE, '```'].join('\n');

test('CHAT-01: context menus by region: composer cuts/copies/pastes text and images, messages/code/images are read-only', async () => {
  test.setTimeout(150_000);
  run = await launchApp({
    setup: ({ userData }) => {
      // The general chat folder is the workspace of a chat without a project: the echo answer names this image.
      const general = join(userData, 'data', 'general');
      mkdirSync(general, { recursive: true });
      writeFileSync(join(general, 'hinh-mau.png'), IMAGE);
    },
  });
  const { app, page, userData } = run;
  const savePath = join(userData, 'luu-anh.png');
  await waitForHostReady(page);
  // Main's clipboard and save dialog are replaced by recorders (no real clipboard in tests).
  await app.evaluate(
    ({ clipboard, dialog, nativeImage }, { png, savePath }) => {
      const g = globalThis as unknown as G & { __clip: { text: string; image: boolean } };
      g.__copied = [];
      g.__images = [];
      g.__clip = { text: 'chữ dán', image: true };
      clipboard.writeText = (async (t: string) => void g.__copied.push(t)) as typeof clipboard.writeText;
      clipboard.readText = (async () => g.__clip.text) as typeof clipboard.readText;
      // Electron 44 clipboard: read() → entries of MIME type → Blob; write() takes ClipboardItem entries.
      clipboard.read = (async () => [
        ...(g.__clip.text ? [{ types: ['text/plain'], getType: async () => new Blob([g.__clip.text]) }] : []),
        ...(g.__clip.image ? [{ types: ['image/png'], getType: async () => new Blob([new Uint8Array(Buffer.from(png, 'base64'))], { type: 'image/png' }) }] : []),
      ]) as unknown as typeof clipboard.read;
      clipboard.write = (async (items: Array<{ types: string[]; getType(t: string): Promise<Blob> }>) => {
        for (const it of items) {
          for (const t of it.types) {
            const bytes = Buffer.from(await (await it.getType(t)).arrayBuffer());
            g.__images.push({ type: t, ...nativeImage.createFromBuffer(bytes).getSize() });
          }
        }
      }) as unknown as typeof clipboard.write;
      dialog.showSaveDialog = (async () => ({ canceled: false, filePath: savePath })) as unknown as typeof dialog.showSaveDialog;
    },
    { png: PIXEL_PNG.toString('base64'), savePath },
  );

  await page.locator('.new-session').click();
  await page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' }).getByRole('button', { name: 'Tạo' }).click();
  const box = page.getByRole('textbox', { name: 'Soạn tin nhắn' });
  await expect(box).toBeEnabled();

  // --- Composer ---
  await box.fill('xin chào thế giới');
  const select = (word: string) => box.evaluate((el: HTMLTextAreaElement, w) => el.setSelectionRange(el.value.indexOf(w), el.value.indexOf(w) + w.length), word);
  const composerMenu = menu(page, 'Menu khung soạn');

  // A real right-click opens the menu; Esc closes it and gives focus back to the text box.
  await box.click({ button: 'right' });
  expect(await labels(composerMenu)).toEqual(['Cắt', 'Sao chép', 'Dán', 'Dán ảnh', 'Chọn tất cả']);
  await page.keyboard.press('Escape');
  await expect(composerMenu).toBeHidden();
  await expect(box).toBeFocused();
  // Keyboard: Shift+F10 opens it too, focus on the first item.
  await box.press('Shift+F10');
  await expect(composerMenu.locator('.dropdown-item:not(:disabled)').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(box).toBeFocused();

  await select('thế giới');
  await contextAt(box);
  await composerMenu.getByRole('menuitem', { name: /^Sao chép/ }).click();
  await expect.poll(() => copied(run!)).toEqual(['thế giới']);
  await expect(box).toHaveValue('xin chào thế giới');

  await select('thế giới');
  await contextAt(box);
  await composerMenu.getByRole('menuitem', { name: /^Cắt/ }).click();
  await expect(box).toHaveValue('xin chào ');
  await expect.poll(() => copied(run!)).toEqual(['thế giới', 'thế giới']);

  // Nothing selected: Cut and Copy are off.
  await box.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(el.value.length, el.value.length));
  await contextAt(box);
  await expect(composerMenu.getByRole('menuitem', { name: /^Cắt/ })).toBeDisabled();
  await expect(composerMenu.getByRole('menuitem', { name: /^Sao chép/ })).toBeDisabled();
  await composerMenu.getByRole('menuitem', { name: /^Dán(?! ảnh)/ }).click();
  await expect(box).toHaveValue('xin chào chữ dán');
  await expect(box).toBeFocused();
  // The paste went through the text box: Ctrl+Z undoes it.
  await box.press('Control+z');
  await expect(box).toHaveValue('xin chào ');

  await contextAt(box);
  await composerMenu.getByRole('menuitem', { name: /^Chọn tất cả/ }).click();
  expect(await box.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd, el.value.length])).toEqual([0, 9, 9]);

  // Dán ảnh: the clipboard image goes into the Library and onto the composer as an attachment.
  await contextAt(box);
  await composerMenu.getByRole('menuitem', { name: /^Dán ảnh/ }).click();
  const att = page.locator('.composer .att');
  await expect(att).toHaveCount(1);
  await expect(att.locator('.att-name')).toHaveText(/^anh-dan-.*\.png$/);
  await att.locator('button[aria-label^="Bỏ "]').click();
  await expect(att).toHaveCount(0);

  // An empty clipboard: nothing to paste.
  await app.evaluate(() => {
    (globalThis as unknown as { __clip: { text: string; image: boolean } }).__clip = { text: '', image: false };
  });
  await contextAt(box);
  await expect(composerMenu.getByRole('menuitem', { name: /^Dán(?! ảnh)/ })).toBeDisabled();
  await expect(composerMenu.getByRole('menuitem', { name: /^Dán ảnh/ })).toBeDisabled();
  await page.keyboard.press('Escape');

  // --- Transcript (read-only regions) ---
  await box.fill(PROMPT);
  await box.press('Enter');
  const answer = page.locator('.msg.agent').filter({ has: page.locator('.codeblock') }).last();
  await expect(answer).toBeVisible({ timeout: 30_000 });
  const img = answer.locator('.media-preview img');
  await expect(img).toBeVisible({ timeout: 15_000 });

  // Code block: the code only, not the header text ("ts", "Sao chép").
  await answer.locator('.codeblock pre').click({ button: 'right' });
  const codeMenu = menu(page, 'Menu khối mã');
  expect(await labels(codeMenu)).toEqual(['Sao chép mã']);
  await codeMenu.getByRole('menuitem', { name: 'Sao chép mã' }).click();
  await expect.poll(async () => (await copied(run!)).at(-1)).toBe(CODE);

  // Agent message: the whole text; with a selection, the selection first.
  const para = answer.locator('.md p').first();
  await para.click({ button: 'right' });
  const msgMenu = menu(page, 'Menu tin nhắn');
  expect(await labels(msgMenu)).toEqual(['Sao chép tin nhắn']);
  await msgMenu.getByRole('menuitem', { name: 'Sao chép tin nhắn' }).click();
  await expect.poll(async () => (await copied(run!)).at(-1)).toContain('Ảnh: hinh-mau.png');
  expect((await copied(run!)).at(-1)).toContain('```ts\n' + CODE);

  const picked = await para.evaluate((el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    const s = window.getSelection()!;
    s.removeAllRanges();
    s.addRange(r);
    return s.toString();
  });
  expect(picked).toContain('hinh-mau.png');
  await contextAt(para);
  expect(await labels(msgMenu)).toEqual(['Sao chép phần đã chọn', 'Sao chép tin nhắn']);
  await msgMenu.getByRole('menuitem', { name: /^Sao chép phần đã chọn/ }).click();
  await expect.poll(async () => (await copied(run!)).at(-1)).toBe(picked);
  await page.evaluate(() => window.getSelection()?.removeAllRanges());

  // User message: its text, read-only.
  await page.locator('.msg.user .bubble').last().locator('.md p').first().click({ button: 'right' });
  expect(await labels(msgMenu)).toEqual(['Sao chép tin nhắn']);
  await msgMenu.getByRole('menuitem', { name: 'Sao chép tin nhắn' }).click();
  await expect.poll(async () => (await copied(run!)).at(-1)).toBe(PROMPT);

  // Image: copied by main as an image (1×1), saved byte for byte.
  await img.click({ button: 'right' });
  const imgMenu = menu(page, 'Menu ảnh');
  expect(await labels(imgMenu)).toEqual(['Xem ảnh', 'Sao chép ảnh', 'Lưu ảnh…']);
  await imgMenu.getByRole('menuitem', { name: 'Sao chép ảnh' }).click();
  await expect.poll(() => app.evaluate(() => (globalThis as unknown as G).__images)).toEqual([{ type: 'image/png', width: 64, height: 48 }]);
  await img.click({ button: 'right' });
  await imgMenu.getByRole('menuitem', { name: 'Lưu ảnh…' }).click();
  await expect.poll(() => existsSync(savePath)).toBe(true);
  expect(readFileSync(savePath).equals(IMAGE)).toBe(true);

  // Elsewhere in the transcript without a selection: no menu at all.
  await page.locator('.transcript').click({ button: 'right', position: { x: 4, y: 4 } });
  await expect(page.locator('.dropdown-menu.ctx')).toHaveCount(0);
});
