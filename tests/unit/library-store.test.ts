import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDataStore } from '../../src/main/db';
import { cleanTags, kindOf, LibraryStore, MAX_TAGS, mimeOf } from '../../src/main/library-store';
import { TempFileManager } from '../../src/main/temp-manager';

const dirs: string[] = [];
const dbs: AppDataStore[] = [];
afterEach(() => {
  for (const s of dbs.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const FAKE_THUMB = Buffer.from('thumb-png');

/** Sandbox: <box>/src (user files), <box>/data/{db,library}, <box>/temp. */
async function setup(opts: { maxBytes?: number; thumbnail?: (p: string, mime: string) => Buffer | null } = {}) {
  const box = mkdtempSync(join(tmpdir(), 'muse-lib-test-'));
  dirs.push(box);
  const src = join(box, 'src');
  mkdirSync(src);
  const db = new AppDataStore();
  dbs.push(db);
  await db.open(join(box, 'data', 'db'));
  const temp = new TempFileManager(join(box, 'temp'));
  const lib = new LibraryStore(join(box, 'data', 'library'), () => db.db, temp, { thumbnail: opts.thumbnail ?? ((_p, mime) => (mime.startsWith('image/') ? FAKE_THUMB : null)), maxBytes: opts.maxBytes });
  const file = (name: string, bytes: Buffer | string) => {
    const p = join(src, name);
    writeFileSync(p, bytes);
    return p;
  };
  return { box, src, db, temp, lib, file };
}

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}
const blobs = (lib: LibraryStore) => walk(join(lib.root, 'blobs'));

const SID = '0190f5a2-1111-7000-8000-000000000001';
const addRef = (db: AppDataStore, attachmentId: string, sessionId = SID, turnId = 't1') =>
  db.db!.prepare('INSERT INTO attachment_refs (attachment_id, session_id, turn_id, created_at) VALUES (?, ?, ?, ?)').run(attachmentId, sessionId, turnId, new Date().toISOString());

describe('LibraryStore', () => {
  it('adds a file as a content-addressed blob with a thumbnail and metadata', async () => {
    const { lib, file } = await setup();
    const r = await lib.addFile(file('anh.png', PNG), 'import');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.existed).toBe(false);
    expect(r.item).toMatchObject({ name: 'anh.png', mime: 'image/png', kind: 'image', size: PNG.length, tags: [], source: 'import', hasThumb: true, refs: 0 });
    expect(r.item.sha256).toMatch(/^[0-9a-f]{64}$/);
    const blob = lib.blobPath(r.item.sha256);
    expect(relative(lib.root, blob).split(/[\\/]/)).toEqual(['blobs', r.item.sha256.slice(0, 2), r.item.sha256]);
    expect(readFileSync(blob).equals(PNG)).toBe(true);
    expect(readFileSync(lib.thumbPath(r.item.sha256)).equals(FAKE_THUMB)).toBe(true);
    expect(lib.get(r.item.id)).toEqual(r.item);
    expect(lib.blob(r.item.id)).toMatchObject({ path: blob, mime: 'image/png', kind: 'image', size: PNG.length });
  });

  it('same content twice gives one row and one blob, whatever the name', async () => {
    const { lib, file } = await setup();
    const a = await lib.addFile(file('a.png', PNG), 'import');
    const b = await lib.addFile(file('a.png', PNG), 'drop');
    const c = await lib.addFile(file('khac-ten.png', PNG), 'import');
    const d = await lib.addBytes('dan.png', 'image/png', PNG.toString('base64'), 'paste');
    expect([a.ok, b.ok, c.ok, d.ok]).toEqual([true, true, true, true]);
    if (!a.ok || !b.ok || !c.ok || !d.ok) return;
    expect([b.existed, c.existed, d.existed]).toEqual([true, true, true]);
    expect(new Set([a.item.id, b.item.id, c.item.id, d.item.id]).size).toBe(1);
    expect(lib.list().items).toHaveLength(1);
    expect(lib.list().items[0].name).toBe('a.png');
    expect(blobs(lib)).toHaveLength(1);
  });

  it('different content gives separate items; addPaths counts added and existing', async () => {
    const { lib, file } = await setup();
    const r = await lib.addPaths([file('a.txt', 'một'), file('b.txt', 'hai'), file('c.txt', 'một')], 'drop');
    expect(r).toMatchObject({ ok: true, added: 2, existing: 1, errors: [] });
    expect(r.items.map((i) => i.name)).toEqual(['a.txt', 'b.txt', 'a.txt']);
    expect(lib.list().items).toHaveLength(2);
    expect(blobs(lib)).toHaveLength(2);
    expect((await lib.addPaths('x', 'drop')).ok).toBe(false);
    expect((await lib.addPaths(Array(51).fill(file('z.txt', 'z')), 'drop')).errors[0]).toMatch(/tối đa 50/);
  });

  it('kind comes from the MIME type', () => {
    expect([mimeOf('a.PNG'), mimeOf('b.mov'), mimeOf('c.mp3'), mimeOf('d.pdf'), mimeOf('e.bin')]).toEqual(['image/png', 'video/quicktime', 'audio/mpeg', 'application/pdf', 'application/octet-stream']);
    expect([kindOf('image/webp'), kindOf('video/mp4'), kindOf('audio/wav'), kindOf('text/markdown'), kindOf('application/vnd.ms-excel'), kindOf('application/zip')]).toEqual([
      'image',
      'video',
      'audio',
      'document',
      'document',
      'other',
    ]);
  });

  it('refuses empty, missing, relative, too large and non-file inputs', async () => {
    const { lib, file, src } = await setup({ maxBytes: 1000 });
    expect(await lib.addFile(file('rong.txt', ''), 'import')).toMatchObject({ ok: false, error: expect.stringMatching(/rỗng/) });
    expect(await lib.addFile(file('to.bin', Buffer.alloc(1001)), 'import')).toMatchObject({ ok: false, error: expect.stringMatching(/lớn hơn/) });
    expect((await lib.addFile(join(src, 'khong-co.txt'), 'import')).ok).toBe(false);
    expect((await lib.addFile('tuong-doi.txt', 'import')).ok).toBe(false);
    expect((await lib.addFile(src, 'import')).ok).toBe(false);
    expect(await lib.addBytes('to.bin', 'application/octet-stream', Buffer.alloc(1001).toString('base64'), 'paste')).toMatchObject({ ok: false });
    expect(await lib.addBytes('rong.bin', 'application/octet-stream', '', 'paste')).toMatchObject({ ok: false });
    expect(lib.list().items).toEqual([]);
    expect(blobs(lib)).toEqual([]);
  });

  it('writes nothing outside the library, the temp root and the database folder, and leaves no temp task', async () => {
    const { box, lib, file, temp, src } = await setup();
    const png = file('a.png', PNG);
    const before = walk(src);
    await lib.addFile(png, 'import');
    await lib.addFile(png, 'import');
    await lib.addBytes('b.txt', 'text/plain', Buffer.from('xin chào').toString('base64'), 'paste');
    await lib.addFile(join(src, 'missing.txt'), 'import');
    const allowed = [lib.root, temp.root, join(box, 'data', 'db')].map((d) => d.toLowerCase());
    for (const f of walk(box)) {
      if (f.toLowerCase().startsWith(src.toLowerCase())) continue;
      expect(allowed.some((d) => f.toLowerCase().startsWith(d))).toBe(true);
    }
    expect(walk(src)).toEqual(before);
    expect(temp.list()).toEqual([]);
  });

  it('a referenced item cannot be deleted; delete removes the row, blob and thumbnail', async () => {
    const { lib, file, db } = await setup();
    const r = await lib.addFile(file('a.png', PNG), 'import');
    if (!r.ok) throw new Error(r.error);
    addRef(db, r.item.id);
    addRef(db, r.item.id, SID, 't2');
    expect(lib.refCount(r.item.id)).toBe(2);
    expect(lib.get(r.item.id)?.refs).toBe(2);
    expect(lib.refs(r.item.id)).toMatchObject({ count: 2 });
    expect(lib.remove(r.item.id)).toMatchObject({ ok: false, refs: 2, error: expect.stringMatching(/2 lượt chat/) });
    expect(existsSync(lib.blobPath(r.item.sha256))).toBe(true);
    db.db!.prepare('DELETE FROM attachment_refs').run();
    expect(lib.remove(r.item.id)).toEqual({ ok: true });
    expect(lib.get(r.item.id)).toBeNull();
    expect(existsSync(lib.blobPath(r.item.sha256))).toBe(false);
    expect(existsSync(lib.thumbPath(r.item.sha256))).toBe(false);
    expect(lib.remove(r.item.id).ok).toBe(false);
    // Added again after the delete: a fresh blob.
    const again = await lib.addFile(file('a.png', PNG), 'import');
    expect(again.ok && !again.existed).toBe(true);
    expect(blobs(lib)).toHaveLength(1);
  });

  it('rename and tags', async () => {
    const { lib, file } = await setup();
    const r = await lib.addFile(file('a.txt', 'x'), 'import');
    if (!r.ok) throw new Error(r.error);
    expect(lib.rename(r.item.id, '  ghi chú\u0007.txt ')).toEqual({ ok: true });
    expect(lib.get(r.item.id)?.name).toBe('ghi chú.txt');
    expect(lib.rename(r.item.id, '   ').ok).toBe(false);
    expect(lib.rename('khong-phai-id', 'x').ok).toBe(false);
    expect(lib.setTags(r.item.id, ['Công việc', 'công việc', ' ảnh ', '', 3, 'x'.repeat(40)])).toEqual({ ok: true });
    expect(lib.get(r.item.id)?.tags).toEqual(['Công việc', 'ảnh', 'x'.repeat(32)]);
    expect(lib.setTags(r.item.id, 'abc').ok).toBe(false);
    expect(cleanTags(Array.from({ length: 30 }, (_, i) => `t${i}`))).toHaveLength(MAX_TAGS);
  });

  it('filters by name (diacritics ignored), kind, date, tag and size', async () => {
    let t = Date.parse('2026-12-01T00:00:00Z');
    const { box, db, temp } = await setup();
    const lib = new LibraryStore(join(box, 'data', 'library'), () => db.db, temp, { now: () => new Date((t += 86_400_000)) });
    const src = join(box, 'src');
    const add = async (name: string, bytes: Buffer | string) => {
      writeFileSync(join(src, name), bytes);
      const r = await lib.addFile(join(src, name), 'import');
      if (!r.ok) throw new Error(r.error);
      return r.item;
    };
    const anh = await add('Ảnh Việt.png', PNG);
    const doc = await add('báo cáo.pdf', 'pdf');
    const big = await add('lon.bin', Buffer.alloc(2 * 1024 * 1024, 1));
    lib.setTags(doc.id, ['việc']);
    const names = (f: Parameters<LibraryStore['list']>[0]) => lib.list(f).items.map((i) => i.name);
    expect(names({})).toEqual(['lon.bin', 'báo cáo.pdf', 'Ảnh Việt.png']);
    expect(names({ q: 'anh viet' })).toEqual(['Ảnh Việt.png']);
    expect(names({ q: 'BAO' })).toEqual(['báo cáo.pdf']);
    expect(names({ kind: 'image' })).toEqual(['Ảnh Việt.png']);
    expect(names({ kind: 'document' })).toEqual(['báo cáo.pdf']);
    expect(names({ since: doc.createdAt })).toEqual(['lon.bin', 'báo cáo.pdf']);
    expect(names({ tag: 'việc' })).toEqual(['báo cáo.pdf']);
    expect(names({ size: 'small' })).toEqual(['báo cáo.pdf', 'Ảnh Việt.png']);
    expect(names({ size: 'medium' })).toEqual(['lon.bin']);
    expect(names({ size: 'large' })).toEqual([]);
    expect(names({ kind: 'nope' as never, size: 'huge' as never, since: 'not a date' })).toHaveLength(3);
    expect(lib.list().tags).toEqual(['việc']);
    expect(big.kind).toBe('other');
    expect(anh.hasThumb).toBe(false); // no thumbnailer injected here
  });

  it('a thumbnailer that fails leaves the item without a thumbnail', async () => {
    const { lib, file } = await setup({
      thumbnail: () => {
        throw new Error('decode');
      },
    });
    const r = await lib.addFile(file('a.png', PNG), 'import');
    expect(r.ok && r.item.hasThumb).toBe(false);
    expect(walk(join(lib.root, 'thumbs'))).toEqual([]);
  });

  it('refs are added once per (item, session, turn); dropRefs of a deleted chat keeps every blob', async () => {
    const { lib, file } = await setup();
    const a = await lib.addFile(file('a.png', PNG), 'import');
    const b = await lib.addFile(file('b.txt', 'b'), 'import');
    if (!a.ok || !b.ok) throw new Error('add');
    const S2 = '0190f5a2-2222-7000-8000-000000000002';
    expect(lib.addRefs([a.item.id, a.item.id, b.item.id, '0190f5a2-9999-4000-8000-000000000009'], SID, 't1')).toEqual({ ok: true, added: 2 });
    expect(lib.addRefs([a.item.id], SID, 't1')).toEqual({ ok: true, added: 0 });
    expect(lib.addRefs([a.item.id], SID, 't2')).toEqual({ ok: true, added: 1 });
    expect(lib.addRefs([a.item.id], S2, 't1')).toEqual({ ok: true, added: 1 });
    expect(lib.refCount(a.item.id)).toBe(3);
    expect(lib.addRefs([a.item.id], 'not-a-session', 't')).toMatchObject({ ok: false });
    expect(lib.addRefs('x', SID, 't')).toMatchObject({ ok: false });

    // Chat SID is purged from the Trash: its refs go, the other chat's ref and every blob stay.
    expect(lib.dropRefs(SID)).toBe(3);
    expect(lib.refCount(a.item.id)).toBe(1);
    expect(lib.refCount(b.item.id)).toBe(0);
    expect(existsSync(lib.blobPath(a.item.sha256))).toBe(true);
    expect(existsSync(lib.blobPath(b.item.sha256))).toBe(true);
    expect(lib.list().items).toHaveLength(2);
    expect(lib.remove(a.item.id).ok).toBe(false);
    expect(lib.dropRefs(S2)).toBe(1);
    expect(lib.remove(a.item.id)).toEqual({ ok: true });
    expect(lib.dropRefs('bad')).toBe(0);
  });

  it('verify re-hashes the blob at send time and refuses a changed or missing one', async () => {
    const { lib, file } = await setup();
    const r = await lib.addFile(file('a.png', PNG), 'import');
    if (!r.ok) throw new Error(r.error);
    const v = await lib.verify(r.item.id);
    expect(v.ok && v.blob.path).toBe(lib.blobPath(r.item.sha256));
    writeFileSync(lib.blobPath(r.item.sha256), Buffer.concat([PNG, Buffer.from('x')]));
    expect(await lib.verify(r.item.id)).toMatchObject({ ok: false, error: expect.stringMatching(/thay đổi hoặc hỏng/) });
    rmSync(lib.blobPath(r.item.sha256));
    expect(await lib.verify(r.item.id)).toMatchObject({ ok: false, error: expect.stringMatching(/không còn file/) });
    expect(await lib.verify('0190f5a2-9999-4000-8000-000000000009')).toMatchObject({ ok: false });
  });

  it('reports an unavailable database instead of throwing', async () => {
    const { box, temp, file } = await setup();
    const lib = new LibraryStore(join(box, 'data', 'library'), () => null, temp);
    expect(await lib.addFile(file('a.txt', 'x'), 'import')).toMatchObject({ ok: false });
    expect(lib.list()).toMatchObject({ items: [], error: expect.any(String) });
    expect(lib.remove('0190f5a2-1111-4000-8000-000000000001').ok).toBe(false);
  });
});
