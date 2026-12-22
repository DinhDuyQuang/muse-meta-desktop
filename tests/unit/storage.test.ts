import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDataStore } from '../../src/main/db';
import { exportDb, measure, StorageManager, STORAGE_GROUPS, type TrashLike } from '../../src/main/storage';
import { TempFileManager } from '../../src/main/temp-manager';

const dirs: string[] = [];
const dbs: AppDataStore[] = [];
afterEach(() => {
  for (const s of dbs.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function put(path: string, content: string | Buffer): string {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, content);
  return path;
}

/** Every file under `root`, relative, with its content (the open database folder is left out: SQLite holds its files). */
function snapshot(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (p: string) => {
    if (!existsSync(p)) return;
    for (const n of readdirSync(p)) {
      const q = join(p, n);
      if (p === root && n === 'db') continue;
      if (statSync(q).isDirectory()) walk(q);
      else out[relative(root, q)] = readFileSync(q).toString('base64');
    }
  };
  walk(root);
  return out;
}

/** A Trash stand-in over real folders: one entry per folder of `<trash>`. */
function fakeTrash(root: string, active: Set<string> = new Set()): TrashLike & { purged: string[] } {
  const purged: string[] = [];
  return {
    root,
    purged,
    list: () =>
      existsSync(root)
        ? readdirSync(root).map((id) => ({ id, title: `Chat ${id}`, sessionId: `s-${id}`, bytes: measure(join(root, id)).bytes }))
        : [],
    purge: (id, isActive) => {
      if (isActive?.(`s-${id}`) || active.has(`s-${id}`)) return { ok: false, error: 'Session đang được Muse CLI nạp.' };
      rmSync(join(root, id), { recursive: true, force: true });
      purged.push(id);
      return { ok: true };
    },
  };
}

/** Sandbox: <box>/data/{library,memory,rag,cache,trash,general,db} and <box>/temp, each with some files. */
async function setup() {
  const box = mkdtempSync(join(tmpdir(), 'muse-storage-test-'));
  dirs.push(box);
  const data = join(box, 'data');
  const d = (k: string) => join(data, k);
  put(join(d('library'), 'blobs', 'ab', 'ab'.padEnd(64, '0')), 'anh goc');
  put(join(d('library'), 'thumbs', `${'ab'.padEnd(64, '0')}.png`), 'thumb');
  put(join(d('memory'), 'global.json'), '{"m":1}');
  put(join(d('rag'), 'index.bin'), 'rag-index');
  put(join(d('cache'), 'summary.json'), '{"s":"tom tat"}');
  put(join(d('cache'), 'project-a', 'chunk-1.bin'), Buffer.alloc(1000, 1));
  put(join(d('cache'), 'project-a', 'deep', 'chunk-2.bin'), Buffer.alloc(500, 2));
  put(join(d('trash'), 'entry-1', 'manifest.json'), '{"id":"entry-1"}');
  put(join(d('trash'), 'entry-1', 'session', 'session.jsonl'), '{}\n');
  put(join(d('general'), 'ghi-chu.txt'), 'chat chung');
  const db = new AppDataStore();
  dbs.push(db);
  await db.open(d('db'));
  db.db!.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('k', 'v');
  const temp = new TempFileManager(join(box, 'temp'));
  const trash = fakeTrash(d('trash'));
  const storage = new StorageManager({ dirs: { library: d('library'), memory: d('memory'), rag: d('rag'), cache: d('cache'), db: d('db') }, trash, temp, isActive: () => false });
  return { box, data, d, db, temp, trash, storage };
}

describe('StorageManager', () => {
  it('summary: one row per group with size, file count, kind and whether it can be cleared', async () => {
    const { storage, d } = await setup();
    const rows = storage.summary();
    expect(rows.map((r) => r.group)).toEqual([...STORAGE_GROUPS]);
    const by = Object.fromEntries(rows.map((r) => [r.group, r]));
    expect(by.cache).toMatchObject({ path: d('cache'), bytes: 15 + 1000 + 500, files: 3, kind: 'rebuildable', clearable: true, exists: true });
    expect(by.library).toMatchObject({ files: 2, bytes: 'anh goc'.length + 'thumb'.length, kind: 'original', clearable: false });
    expect(by.memory).toMatchObject({ files: 1, kind: 'original', clearable: false });
    expect(by.rag).toMatchObject({ files: 1, kind: 'rebuildable', clearable: true });
    expect(by.trash).toMatchObject({ files: 2, kind: 'original', clearable: true });
    expect(by.temp).toMatchObject({ kind: 'rebuildable', clearable: true });
    expect(by.db.kind).toBe('original');
    expect(by.db.clearable).toBe(false);
    expect(by.db.bytes).toBeGreaterThan(0);
  });

  it('clearing Cache deletes exactly its plan and leaves Library, Trash, the general folder, Memory, RAG and the DB untouched', async () => {
    const { storage, data, d, db } = await setup();
    const outside = () => Object.fromEntries(Object.entries(snapshot(data)).filter(([k]) => !k.startsWith('cache')));
    const before = outside();
    expect(Object.keys(before)).toEqual(expect.arrayContaining([expect.stringMatching(/^library/), expect.stringMatching(/^trash/), expect.stringMatching(/^general/), expect.stringMatching(/^memory/), expect.stringMatching(/^rag/)]));

    const plan = storage.plan('cache');
    expect(plan.ok).toBe(true);
    expect(plan.items.map((i) => [i.id, i.name, i.bytes])).toEqual([
      ['project-a', 'cache/project-a/', 1500],
      ['summary.json', 'cache/summary.json', 15],
    ]);
    expect(plan.bytes).toBe(1515);

    const r = storage.clear('cache', plan.items.map((i) => i.id));
    expect(r).toMatchObject({ ok: true, failed: [], bytes: 1515 });
    expect(r.removed).toEqual(plan.items);
    expect(readdirSync(d('cache'))).toEqual([]);
    expect(outside()).toEqual(before);
    // The database is still the same, open and healthy.
    expect(db.db!.prepare('SELECT value FROM meta WHERE key = ?').get('k')).toEqual({ value: 'v' });
    expect(db.integrityCheck()).toBe('ok');
  });

  it('clear deletes only the confirmed ids that are still in the plan', async () => {
    const { storage, d } = await setup();
    const plan = storage.plan('cache');
    // Something new arrives after the confirmation was shown.
    put(join(d('cache'), 'moi.json'), 'new');
    const r = storage.clear('cache', [...plan.items.map((i) => i.id), '..', '../library', 'khong-co']);
    expect(r.removed.map((i) => i.id)).toEqual(['project-a', 'summary.json']);
    expect(readdirSync(d('cache'))).toEqual(['moi.json']);
    expect(existsSync(join(d('library'), 'blobs'))).toBe(true);
    // No ids → nothing is deleted.
    expect(storage.clear('cache', []).removed).toEqual([]);
    expect(storage.clear('cache', 'moi.json').ok).toBe(false);
    expect(readdirSync(d('cache'))).toEqual(['moi.json']);
  });

  it('a link inside Cache is removed as a link; its target outside stays', async () => {
    const { storage, d, box } = await setup();
    const target = join(box, 'ben-ngoai');
    put(join(target, 'quan-trong.txt'), 'giu lai');
    symlinkSync(target, join(d('cache'), 'lien-ket'), 'junction');
    const plan = storage.plan('cache');
    const link = plan.items.find((i) => i.id === 'lien-ket');
    expect(link).toMatchObject({ bytes: 0 });
    const r = storage.clear('cache', ['lien-ket']);
    expect(r.ok).toBe(true);
    expect(existsSync(join(d('cache'), 'lien-ket'))).toBe(false);
    expect(readFileSync(join(target, 'quan-trong.txt'), 'utf8')).toBe('giu lai');
  });

  it('Temp clear removes released tasks and keeps the ones in use; plan lists only what goes', async () => {
    const { storage, temp } = await setup();
    const done = temp.createTask({ kind: 'export', label: 'xuất session' });
    writeFileSync(done.file('a.json', 'output'), 'x'.repeat(100));
    done.release();
    const busy = temp.createTask({ kind: 'voice' });
    writeFileSync(busy.file('rec.wav', 'input'), 'y'.repeat(50));
    const plan = storage.plan('temp');
    expect(plan.items.map((i) => i.id)).toEqual([done.id]);
    expect(plan.items[0].name).toContain('xuất session');
    const r = storage.clear('temp', [done.id, busy.id]);
    expect(r.removed.map((i) => i.id)).toEqual([done.id]);
    expect(r.failed).toEqual([]);
    expect(existsSync(done.dir)).toBe(false);
    expect(existsSync(busy.dir)).toBe(true);
  });

  it('Trash clear purges the listed entries (a loaded session stays)', async () => {
    const { d, temp } = await setup();
    put(join(d('trash'), 'entry-2', 'manifest.json'), '{}');
    const trash = fakeTrash(d('trash'));
    const storage = new StorageManager({ dirs: { library: d('library'), memory: d('memory'), rag: d('rag'), cache: d('cache'), db: d('db') }, trash, temp, isActive: (s) => s === 's-entry-2' });
    const plan = storage.plan('trash');
    expect(plan.items.map((i) => [i.id, i.name])).toEqual([
      ['entry-1', 'Chat entry-1'],
      ['entry-2', 'Chat entry-2'],
    ]);
    const r = storage.clear('trash', ['entry-1', 'entry-2']);
    expect(r.removed.map((i) => i.id)).toEqual(['entry-1']);
    expect(r.failed.map((i) => i.id)).toEqual(['entry-2']);
    expect(r.ok).toBe(false);
    expect(trash.purged).toEqual(['entry-1']);
    expect(existsSync(join(d('trash'), 'entry-2'))).toBe(true);
  });

  it('Library, Memory and DB refuse plan and clear; nothing is deleted; unknown groups too', async () => {
    const { storage, data } = await setup();
    const before = snapshot(data);
    for (const g of ['library', 'memory', 'db'] as const) {
      const plan = storage.plan(g);
      expect(plan.ok).toBe(false);
      expect(plan.items).toEqual([]);
      expect(plan.error).toBeTruthy();
      const r = storage.clear(g, ['blobs', 'global.json', 'app.db', 'backups']);
      expect(r.ok).toBe(false);
      expect(r.removed).toEqual([]);
    }
    expect(storage.plan('general' as never).ok).toBe(false);
    expect(storage.clear('../x' as never, ['a']).ok).toBe(false);
    expect(snapshot(data)).toEqual(before);
    expect(existsSync(join(data, 'db', 'app.db'))).toBe(true);
  });

  it('a group whose folder does not exist yet: zero size and an empty plan', async () => {
    const { storage, d } = await setup();
    rmSync(d('rag'), { recursive: true, force: true });
    const row = storage.summary().find((r) => r.group === 'rag')!;
    expect(row).toMatchObject({ bytes: 0, files: 0, exists: false });
    expect(storage.plan('rag')).toMatchObject({ ok: true, items: [], bytes: 0 });
  });

  it('exportDb writes a readable copy of the database to a .db path, refuses bad targets', async () => {
    const { db, box } = await setup();
    const target = join(box, 'ban-sao.db');
    expect(await exportDb(db.db, target)).toMatchObject({ ok: true });
    const copy = new DatabaseSync(target);
    expect(copy.prepare('SELECT value FROM meta WHERE key = ?').get('k')).toEqual({ value: 'v' });
    copy.close();
    expect((await exportDb(db.db, 'relative.db')).ok).toBe(false);
    expect((await exportDb(db.db, join(box, 'x.txt'))).ok).toBe(false);
    expect((await exportDb(db.db, join(box, 'khong-co', 'x.db'))).ok).toBe(false);
    expect((await exportDb(null, target)).ok).toBe(false);
  });
});
