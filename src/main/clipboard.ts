import type { ClipboardImage, ClipboardState } from '../shared/ipc';

/**
 * Clipboard reads for the chat context menus (CHAT-01). Main reads Electron's
 * clipboard only when the user opens the composer menu (what it can paste) or
 * picks Dán / Dán ảnh. The parts of `clipboard` used here are injectable so the
 * checks run in unit tests without Electron.
 */
export interface ClipboardReader {
  availableFormats(): string[];
  readText(): string;
  readImage(): { isEmpty(): boolean; toPNG(): Buffer };
}

/** Same limit as an attached image (src/shared/attachments.ts): a bigger paste could not be sent. */
export const MAX_PASTE_IMAGE_BYTES = 8 * 1024 * 1024;

/** What the composer menu can paste: text, and/or an image (any `image/*` format or a bitmap). */
export function clipboardState(cb: ClipboardReader): ClipboardState {
  let hasText = false;
  let hasImage = false;
  try {
    hasText = cb.readText().length > 0;
  } catch {
    /* unreadable: nothing to paste */
  }
  try {
    hasImage = cb.availableFormats().some((f) => /^image\//i.test(f)) || !cb.readImage().isEmpty();
  } catch {
    /* unreadable: nothing to paste */
  }
  return { hasText, hasImage };
}

export function clipboardText(cb: ClipboardReader): string {
  try {
    return cb.readText();
  } catch {
    return '';
  }
}

/** The clipboard image as PNG (base64), for "Dán ảnh" (it goes into the Library like a Ctrl+V paste). */
export function clipboardImagePng(cb: ClipboardReader, maxBytes = MAX_PASTE_IMAGE_BYTES): ClipboardImage {
  let png: Buffer;
  try {
    const img = cb.readImage();
    if (img.isEmpty()) return { ok: false, error: 'Clipboard không có ảnh.' };
    png = img.toPNG();
  } catch {
    return { ok: false, error: 'Không đọc được ảnh trong clipboard.' };
  }
  if (!png.length) return { ok: false, error: 'Clipboard không có ảnh.' };
  if (png.length > maxBytes) return { ok: false, error: `Ảnh trong clipboard lớn hơn ${Math.round(maxBytes / 1048576)} MB.` };
  return { ok: true, mime: 'image/png', base64: png.toString('base64') };
}
