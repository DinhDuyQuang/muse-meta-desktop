import type { ClipboardImage, ClipboardState } from '../shared/ipc';

/**
 * Clipboard reads for the chat context menus (CHAT-01). Main reads Electron's
 * clipboard (Electron 44: async, W3C-style `read()` → ClipboardItem with
 * MIME types and Blobs) only when the user opens the composer menu (what it
 * can paste) or picks Dán / Dán ảnh. The parts used here are injectable so
 * the checks run in unit tests without Electron.
 */
export interface ClipboardEntry {
  readonly types: string[];
  getType(type: string): Promise<unknown>;
}

export interface ClipboardReader {
  readText(): Promise<string>;
  read(): Promise<ClipboardEntry[]>;
}

/** Image types the composer can attach (src/shared/attachments.ts), in order of preference. */
export const PASTE_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const;

/** Same limit as an attached image: a bigger paste could not be sent. */
export const MAX_PASTE_IMAGE_BYTES = 8 * 1024 * 1024;

async function entries(cb: ClipboardReader): Promise<ClipboardEntry[]> {
  try {
    const list = await cb.read();
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** The first clipboard entry and type the composer can attach as an image. */
async function imageEntry(cb: ClipboardReader): Promise<{ entry: ClipboardEntry; type: (typeof PASTE_IMAGE_TYPES)[number] } | null> {
  const list = await entries(cb);
  for (const type of PASTE_IMAGE_TYPES) {
    const entry = list.find((e) => Array.isArray(e.types) && e.types.includes(type));
    if (entry) return { entry, type };
  }
  return null;
}

export async function clipboardText(cb: ClipboardReader): Promise<string> {
  try {
    const t = await cb.readText();
    return typeof t === 'string' ? t : '';
  } catch {
    return '';
  }
}

/** What the composer menu can paste: text, and/or an image it can attach. */
export async function clipboardState(cb: ClipboardReader): Promise<ClipboardState> {
  const [text, image] = await Promise.all([clipboardText(cb), imageEntry(cb)]);
  return { hasText: text.length > 0, hasImage: !!image };
}

/** The clipboard image (PNG, JPEG, GIF or WebP) as base64 for "Dán ảnh"; it goes into the Library like a Ctrl+V paste. */
export async function clipboardImage(cb: ClipboardReader, maxBytes = MAX_PASTE_IMAGE_BYTES): Promise<ClipboardImage> {
  const hit = await imageEntry(cb);
  if (!hit) return { ok: false, error: 'Clipboard không có ảnh.' };
  let bytes: Buffer;
  try {
    const blob = (await hit.entry.getType(hit.type)) as Blob;
    if (!blob || typeof blob.arrayBuffer !== 'function') return { ok: false, error: 'Không đọc được ảnh trong clipboard.' };
    if (blob.size > maxBytes) return { ok: false, error: `Ảnh trong clipboard lớn hơn ${Math.round(maxBytes / 1048576)} MB.` };
    bytes = Buffer.from(await blob.arrayBuffer());
  } catch {
    return { ok: false, error: 'Không đọc được ảnh trong clipboard.' };
  }
  if (!bytes.length) return { ok: false, error: 'Clipboard không có ảnh.' };
  if (bytes.length > maxBytes) return { ok: false, error: `Ảnh trong clipboard lớn hơn ${Math.round(maxBytes / 1048576)} MB.` };
  return { ok: true, mime: hit.type, base64: bytes.toString('base64') };
}
