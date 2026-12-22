import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CLI_PARTS_REASON, IMAGE_LIMIT_BYTES, MAX_ATTACHMENTS, partFor, planParts, VIDEO_LIMIT_BYTES } from '../../src/shared/attachments';
import { AppDataStore } from '../../src/main/db';
import { LibraryStore } from '../../src/main/library-store';
import { buildLibraryPayload } from '../../src/main/media';
import { TempFileManager } from '../../src/main/temp-manager';

const MB = 1024 * 1024;

const dirs: string[] = [];
const dbs: AppDataStore[] = [];
afterEach(() => {
  for (const s of dbs.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('buildLibraryPayload', () => {
  const SID = '0190f5a2-1111-7000-8000-000000000001';
  async function setup() {
    const box = mkdtempSync(join(tmpdir(), 'muse-payload-test-'));
    dirs.push(box);
    mkdirSync(join(box, 'src'));
    const db = new AppDataStore();
    dbs.push(db);
    await db.open(join(box, 'db'));
    const lib = new LibraryStore(join(box, 'library'), () => db.db, new TempFileManager(join(box, 'temp')));
    const add = async (name: string, bytes: Buffer) => {
      writeFileSync(join(box, 'src', name), bytes);
      const r = await lib.addFile(join(box, 'src', name), 'import');
      if (!r.ok) throw new Error(r.error);
      return r.item;
    };
    const calls: Array<{ method: string; params: Record<string, unknown> }> = [];
    const host = {
      call: async (method: string, params: unknown) => {
        calls.push({ method, params: params as Record<string, unknown> });
        return { ok: true as const, result: {} };
      },
      sessionRoot: () => undefined,
    };
    return { lib, add, host, calls };
  }

  it('images go inline, videos through media/upload chunks, in the given order', async () => {
    const { lib, add, host, calls } = await setup();
    const img = await add('a.png', Buffer.from('png-bytes'));
    const vid = await add('b.mp4', Buffer.alloc(MB + 10, 7));
    const r = await buildLibraryPayload(host, lib, [vid.id, img.id], SID);
    expect(r.ok).toBe(true);
    expect(r.parts[0]).toMatchObject({ type: 'video', uploadId: expect.any(String) });
    expect(r.parts[1]).toEqual({ type: 'image', mediaType: 'image/png', base64Data: Buffer.from('png-bytes').toString('base64') });
    expect(calls.map((c) => c.method)).toEqual(['media/upload', 'media/upload']);
    expect(calls[0].params).toMatchObject({ sessionId: SID, mediaType: 'video/mp4', totalBytes: MB + 10, chunkCount: 2, chunkIndex: 0 });
  });

  it('a refused, missing or changed file stops the whole payload with its reason', async () => {
    const { lib, add, host, calls } = await setup();
    const img = await add('a.png', Buffer.from('png'));
    const doc = await add('c.pdf', Buffer.from('pdf'));
    expect(await buildLibraryPayload(host, lib, [img.id, doc.id], SID)).toMatchObject({ ok: false, parts: [], error: `c.pdf: ${CLI_PARTS_REASON}` });
    expect(await buildLibraryPayload(host, lib, ['0190f5a2-9999-4000-8000-000000000009'], SID)).toMatchObject({ ok: false, error: expect.stringMatching(/không còn/) });
    expect(await buildLibraryPayload(host, lib, [img.id], 'not-a-session')).toMatchObject({ ok: false });
    writeFileSync(lib.blobPath(img.sha256), 'changed');
    expect(await buildLibraryPayload(host, lib, [img.id], SID)).toMatchObject({ ok: false, error: expect.stringMatching(/thay đổi/) });
    expect(calls).toEqual([]);
  });
});

describe('planParts', () => {
  it('images up to 8 MB and mp4/mov up to 50 MB become parts, in order', () => {
    const r = planParts([
      { id: 'a', mime: 'image/png', size: 1 },
      { id: 'b', mime: 'video/mp4', size: VIDEO_LIMIT_BYTES },
      { id: 'c', mime: 'image/JPEG', size: IMAGE_LIMIT_BYTES },
      { id: 'd', mime: 'video/quicktime', size: 10 * MB },
      { id: 'e', mime: 'image/webp', size: 5 },
      { id: 'f', mime: 'image/gif', size: 5 },
    ]);
    expect(r.parts).toEqual([
      { kind: 'image', id: 'a' },
      { kind: 'video', id: 'b' },
      { kind: 'image', id: 'c' },
      { kind: 'video', id: 'd' },
      { kind: 'image', id: 'e' },
      { kind: 'image', id: 'f' },
    ]);
    expect(r.refused).toEqual([]);
  });

  it('refuses over-limit, unsupported image/video formats and every other type with the reason', () => {
    const r = planParts([
      { id: 'big-img', mime: 'image/png', size: IMAGE_LIMIT_BYTES + 1 },
      { id: 'big-vid', mime: 'video/mp4', size: VIDEO_LIMIT_BYTES + 1 },
      { id: 'svg', mime: 'image/svg+xml', size: 10 },
      { id: 'webm', mime: 'video/webm', size: 10 },
      { id: 'pdf', mime: 'application/pdf', size: 10 },
      { id: 'mp3', mime: 'audio/mpeg', size: 10 },
      { id: 'empty', mime: 'image/png', size: 0 },
    ]);
    expect(r.parts).toEqual([]);
    const reason = Object.fromEntries(r.refused.map((x) => [x.id, x.reason]));
    expect(reason['big-img']).toMatch(/Ảnh lớn hơn 8 MB/);
    expect(reason['big-vid']).toMatch(/Video lớn hơn 50 MB/);
    expect(reason.svg).toMatch(/PNG, JPEG, GIF hoặc WebP/);
    expect(reason.webm).toMatch(/MP4 hoặc MOV/);
    expect(reason.pdf).toBe(CLI_PARTS_REASON);
    expect(reason.mp3).toBe(CLI_PARTS_REASON);
    expect(CLI_PARTS_REASON).toContain('TurnInputPart: text | image | skill | video');
    expect(reason.empty).toMatch(/rỗng/);
  });

  it('drops duplicates and caps the count per turn', () => {
    const many = Array.from({ length: MAX_ATTACHMENTS + 2 }, (_, i) => ({ id: `i${i}`, mime: 'image/png', size: 1 }));
    const r = planParts([{ id: 'i0', mime: 'image/png', size: 1 }, ...many]);
    expect(r.parts).toHaveLength(MAX_ATTACHMENTS);
    expect(r.parts[0].id).toBe('i0');
    expect(r.refused.map((x) => x.id)).toEqual([`i${MAX_ATTACHMENTS}`, `i${MAX_ATTACHMENTS + 1}`]);
  });

  it('limits can be passed in', () => {
    expect(partFor({ id: 'x', mime: 'image/png', size: 2 * MB }, { imageBytes: MB, videoBytes: MB })).toMatchObject({ ok: false, reason: expect.stringMatching(/1 MB/) });
  });
});
