import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { clipboardImage, clipboardState, clipboardText, MAX_PASTE_IMAGE_BYTES, type ClipboardReader } from '../../src/main/clipboard';
import { copyMediaImage } from '../../src/main/media';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** Electron 44's clipboard shape: `readText()` and `read()` → entries of MIME type → Blob. */
function fakeClipboard(opts: { text?: string; items?: Array<Record<string, Buffer | string>>; throws?: boolean }): ClipboardReader {
  const fail = async (): Promise<never> => {
    throw new Error('clipboard busy');
  };
  return {
    readText: () => (opts.throws ? fail() : Promise.resolve(opts.text ?? '')),
    read: () =>
      opts.throws
        ? fail()
        : Promise.resolve(
            (opts.items ?? []).map((m) => ({
              types: Object.keys(m),
              getType: async (t: string) => {
                if (!(t in m)) throw new Error('not present');
                const v = m[t];
                return new Blob([typeof v === 'string' ? v : new Uint8Array(v)]);
              },
            })),
          ),
  };
}

describe('clipboard reads for the composer menu', () => {
  it('reports text and an attachable image separately', async () => {
    expect(await clipboardState(fakeClipboard({}))).toEqual({ hasText: false, hasImage: false });
    expect(await clipboardState(fakeClipboard({ text: 'xin chào', items: [{ 'text/plain': 'xin chào' }] }))).toEqual({ hasText: true, hasImage: false });
    expect(await clipboardState(fakeClipboard({ items: [{ 'image/png': Buffer.from('png') }] }))).toEqual({ hasText: false, hasImage: true });
    // An image type the CLI cannot take is not offered (Dán ảnh stays off).
    expect(await clipboardState(fakeClipboard({ items: [{ 'image/svg+xml': '<svg/>' }, { 'image/bmp': Buffer.from('bmp') }] }))).toEqual({ hasText: false, hasImage: false });
  });

  it('an unreadable clipboard means nothing to paste, never a throw', async () => {
    const cb = fakeClipboard({ throws: true });
    expect(await clipboardState(cb)).toEqual({ hasText: false, hasImage: false });
    expect(await clipboardText(cb)).toBe('');
    expect(await clipboardImage(cb)).toEqual({ ok: false, error: 'Clipboard không có ảnh.' });
  });

  it('returns the text exactly', async () => {
    expect(await clipboardText(fakeClipboard({ text: 'a\tb\r\n  c ' }))).toBe('a\tb\r\n  c ');
  });

  it('gives the image bytes with their MIME type, PNG first, refuses none or over the attachment limit', async () => {
    const png = Buffer.from('PNGDATA');
    expect(await clipboardImage(fakeClipboard({ items: [{ 'text/html': '<img>', 'image/jpeg': Buffer.from('JPG'), 'image/png': png }] }))).toEqual({
      ok: true,
      mime: 'image/png',
      base64: png.toString('base64'),
    });
    expect(await clipboardImage(fakeClipboard({ items: [{ 'image/webp': Buffer.from('WEBP') }] }))).toEqual({ ok: true, mime: 'image/webp', base64: Buffer.from('WEBP').toString('base64') });
    expect(await clipboardImage(fakeClipboard({ items: [{ 'text/plain': 'chữ' }] }))).toEqual({ ok: false, error: 'Clipboard không có ảnh.' });
    expect(await clipboardImage(fakeClipboard({ items: [{ 'image/png': Buffer.alloc(0) }] }))).toEqual({ ok: false, error: 'Clipboard không có ảnh.' });
    expect(MAX_PASTE_IMAGE_BYTES).toBe(8 * 1024 * 1024);
    const big = await clipboardImage(fakeClipboard({ items: [{ 'image/png': Buffer.alloc(11) }] }), 10);
    expect(big.ok).toBe(false);
  });
});

describe('copyMediaImage ("Sao chép ảnh")', () => {
  const SID = '0190f5a2-2222-7000-8000-000000000001';
  function setup() {
    const box = mkdtempSync(join(tmpdir(), 'muse-copy-image-'));
    dirs.push(box);
    const ws = join(box, 'workspace');
    const outside = join(box, 'outside');
    mkdirSync(join(ws, 'out'), { recursive: true });
    mkdirSync(outside);
    writeFileSync(join(ws, 'out', 'anh.png'), 'png');
    writeFileSync(join(ws, 'anh.jpg'), 'jpg');
    writeFileSync(join(ws, 'dong.gif'), 'gif');
    writeFileSync(join(ws, 'clip.mp4'), 'mp4');
    writeFileSync(join(outside, 'bi-mat.png'), 'secret');
    const host = { call: async () => ({ ok: false as const, error: { code: -1, message: 'no' } }), sessionRoot: (id: string) => (id === SID ? ws : undefined) };
    const written: string[] = [];
    const write = (file: string) => {
      written.push(file);
      return true;
    };
    return { box, ws, outside, host, written, write };
  }

  it('copies PNG and JPEG inside the workspace (relative or absolute), by real path', async () => {
    const { ws, host, written, write } = setup();
    expect(await copyMediaImage(host, SID, 'out/anh.png', write)).toEqual({ ok: true });
    expect(await copyMediaImage(host, SID, join(ws, 'anh.jpg'), write)).toEqual({ ok: true });
    expect(written).toEqual([realpathSync(join(ws, 'out', 'anh.png')), realpathSync(join(ws, 'anh.jpg'))]);
  });

  it('refuses files outside the workspace, traversal, junctions out, other sessions and bad ids without writing', async () => {
    const { ws, outside, host, written, write } = setup();
    symlinkSync(outside, join(ws, 'lien-ket'), 'junction');
    for (const p of [join(outside, 'bi-mat.png'), '../outside/bi-mat.png', 'lien-ket/bi-mat.png', 'khong-co.png', '']) {
      expect(await copyMediaImage(host, SID, p, write)).toEqual({ ok: false, error: 'File không nằm trong dự án của session.' });
    }
    expect((await copyMediaImage(host, '0190f5a2-2222-7000-8000-000000000999', 'out/anh.png', write)).ok).toBe(false);
    expect((await copyMediaImage(host, 'not-a-session', 'out/anh.png', write)).ok).toBe(false);
    expect(written).toEqual([]);
  });

  it('refuses videos and images the clipboard cannot decode, with the reason', async () => {
    const { host, written, write } = setup();
    expect(await copyMediaImage(host, SID, 'clip.mp4', write)).toEqual({ ok: false, error: 'Chỉ sao chép được ảnh.' });
    const gif = await copyMediaImage(host, SID, 'dong.gif', write);
    expect(gif.ok).toBe(false);
    expect(gif.error).toContain('.gif');
    expect(gif.error).toContain('Lưu ảnh…');
    expect(written).toEqual([]);
  });

  it('reports a file that does not decode, or a clipboard write that fails', async () => {
    const { host } = setup();
    expect(await copyMediaImage(host, SID, 'out/anh.png', async () => false)).toEqual({ ok: false, error: 'Không đọc được nội dung ảnh.' });
    expect(await copyMediaImage(host, SID, 'out/anh.png', async () => Promise.reject(new Error('clipboard busy')))).toEqual({ ok: false, error: 'clipboard busy' });
  });
});
