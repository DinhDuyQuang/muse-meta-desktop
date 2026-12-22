import { copyFileSync, existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDataStore, BACKUP_DIR, DB_FILE } from '../../src/main/db';
import { MIGRATIONS, type Migration } from '../../src/main/db-migrations';
import { getPreviews, MAX_IDS, MAX_TEXT, putPreview } from '../../src/main/previews';

const dirs: string[] = [];
const stores: AppDataStore[] = [];
afterEach(() => {
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'muse-db-test-'));
  dirs.push(d);
  return d;
};
const store = (migrations: readonly Migration[] = MIGRATIONS, now?: () => Date) => {
  const s = new AppDataStore({ migrations, now });
  stores.push(s);
  return s;
};
const tables = (s: AppDataStore) => (s.db!.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[]).map((r) => r.name);
const backups = (dir: string) => (existsSync(join(dir, BACKUP_DIR)) ? readdirSync(join(dir, BACKUP_DIR)) : []);

const LATEST = MIGRATIONS[MIGRATIONS.length - 1].version;
const v2: Migration = { version: LATEST + 1, name: 'notes', up: (db) => db.exec('CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT)') };
const v3: Migration = { version: LATEST + 2, name: 'tags', up: (db) => db.exec('CREATE TABLE tags (id INTEGER PRIMARY KEY)') };

describe('AppDataStore', () => {
  it('creates a fresh database at the latest version, without a backup', async () => {
    const dir = tmp();
    const st = await store().open(dir);
    expect(st.state).toBe('ok');
    expect(st.path).toBe(join(dir, DB_FILE));
    expect(st.version).toBe(MIGRATIONS[MIGRATIONS.length - 1].version);
    expect(st.latest).toBe(st.version);
    expect(st.integrity).toBe('ok');
    expect(st.sizeBytes).toBeGreaterThan(0);
    expect(st.backups).toEqual([]);
    expect(backups(dir)).toEqual([]);
  });

  it('reports FTS5 support', async () => {
    expect((await store().open(tmp())).fts5).toBe(true);
  });

  it('a second open applies nothing and writes no backup', async () => {
    const dir = tmp();
    const a = store();
    await a.open(dir);
    a.db!.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('k', 'v');
    a.close();
    const b = store();
    const st = await b.open(dir);
    expect(st.state).toBe('ok');
    expect(backups(dir)).toEqual([]);
    expect(b.db!.prepare('SELECT COUNT(*) AS n FROM migrations').get()).toEqual({ n: MIGRATIONS.length });
    expect(b.db!.prepare('SELECT value FROM meta WHERE key = ?').get('k')).toEqual({ value: 'v' });
  });

  it('pending migrations on an existing database make exactly one backup, named after the old version', async () => {
    const dir = tmp();
    const a = store();
    await a.open(dir);
    a.db!.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('k', 'v');
    a.close();
    const b = store([...MIGRATIONS, v2, v3]);
    const st = await b.open(dir);
    expect(st.state).toBe('ok');
    expect(st.version).toBe(LATEST + 2);
    expect(tables(b)).toEqual(expect.arrayContaining(['meta', 'migrations', 'notes', 'tags']));
    const files = backups(dir);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(new RegExp(`^app-[0-9TZ-]+-v${LATEST}\\.db$`));
    expect(st.backups.map((x) => x.name)).toEqual(files);
    // The backup is a real database at the old version.
    const other = tmp();
    copyFileSync(join(dir, BACKUP_DIR, files[0]), join(other, DB_FILE));
    const copy = store();
    const restored = await copy.open(other);
    expect(restored.state).toBe('ok');
    expect(restored.version).toBe(LATEST);
    expect(tables(copy)).not.toContain('notes');
    expect(copy.db!.prepare('SELECT value FROM meta WHERE key = ?').get('k')).toEqual({ value: 'v' });
  });

  it('a migration that throws is rolled back: version and tables unchanged, state error', async () => {
    const dir = tmp();
    const a = store();
    await a.open(dir);
    a.close();
    const bad: Migration = {
      version: LATEST + 1,
      name: 'bad',
      up: (db) => {
        db.exec('CREATE TABLE half (id INTEGER)');
        throw new Error('boom');
      },
    };
    const b = store([...MIGRATIONS, bad]);
    const st = await b.open(dir);
    expect(st.state).toBe('error');
    expect(st.version).toBe(LATEST);
    expect(st.message).toContain(`v${LATEST + 1}`);
    expect(st.message).toContain('boom');
    expect(b.db).toBeNull();
    b.close();
    const c = store();
    await c.open(dir);
    expect(tables(c)).not.toContain('half');
    expect(c.db!.prepare('SELECT MAX(version) AS v FROM migrations').get()).toEqual({ v: LATEST });
  });

  it('a garbage app.db gives the error state instead of throwing', async () => {
    const dir = tmp();
    writeFileSync(join(dir, DB_FILE), 'this is not a database '.repeat(200));
    const s = store();
    const st = await s.open(dir);
    expect(st.state).toBe('error');
    expect(st.message).toMatch(/cơ sở dữ liệu/i);
    expect(s.db).toBeNull();
    expect((await s.backupNow()).ok).toBe(false);
  });

  it('resetBroken keeps the broken file renamed and creates an empty database', async () => {
    const dir = tmp();
    writeFileSync(join(dir, DB_FILE), 'garbage '.repeat(500));
    const s = store();
    await s.open(dir);
    const r = await s.resetBroken();
    expect(r.ok).toBe(true);
    expect(s.status().state).toBe('ok');
    expect(readdirSync(dir).some((n) => /^app\.db\.broken-[0-9TZ-]+$/.test(n))).toBe(true);
  });

  it('restoreBackup brings back a listed backup', async () => {
    const dir = tmp();
    const s = store();
    await s.open(dir);
    s.db!.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('k', 'saved');
    const b = await s.backupNow();
    expect(b.ok).toBe(true);
    s.db!.prepare('UPDATE meta SET value = ? WHERE key = ?').run('changed', 'k');
    const r = await s.restoreBackup(b.name);
    expect(r).toEqual({ ok: true });
    expect(s.db!.prepare('SELECT value FROM meta WHERE key = ?').get('k')).toEqual({ value: 'saved' });
    expect(readdirSync(dir).some((n) => n.startsWith('app.db.before-restore-'))).toBe(true);
  });

  it('restoreBackup recovers a database that became garbage', async () => {
    const dir = tmp();
    const s = store();
    await s.open(dir);
    const b = await s.backupNow();
    s.close();
    writeFileSync(join(dir, DB_FILE), 'garbage '.repeat(500));
    for (const ext of ['-wal', '-shm']) rmSync(join(dir, DB_FILE + ext), { force: true });
    expect((await s.open(dir)).state).toBe('error');
    expect((await s.restoreBackup(b.name)).ok).toBe(true);
    expect(s.status().state).toBe('ok');
  });

  it('refuses invalid backup names', async () => {
    const dir = tmp();
    const s = store();
    await s.open(dir);
    for (const bad of ['../app.db', 'app.db', 'app-x-v1.db', '..\\backups\\app-2026-v1.db', 'app-2026-v1.db/../../x', 42, null]) {
      const r = await s.restoreBackup(bad as unknown as string);
      expect(r.ok).toBe(false);
    }
    expect((await s.restoreBackup('app-2026-01-01T00-00-00-000Z-v1.db')).error).toMatch(/Không tìm thấy/);
    expect(s.status().state).toBe('ok');
  });

  it('v2 session_previews applies on top of a v1 database with one backup, keeping v1 data', async () => {
    const dir = tmp();
    const a = store(MIGRATIONS.filter((m) => m.version === 1));
    await a.open(dir);
    a.db!.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('k', 'v');
    a.close();
    const b = store(MIGRATIONS.filter((m) => m.version <= 2));
    const st = await b.open(dir);
    expect(st.state).toBe('ok');
    expect(st.version).toBe(2);
    expect(tables(b)).toEqual(expect.arrayContaining(['meta', 'session_previews']));
    expect(b.db!.prepare('SELECT value FROM meta WHERE key = ?').get('k')).toEqual({ value: 'v' });
    const files = backups(dir);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^app-[0-9TZ-]+-v1\.db$/);
  });

  it('v3 library tables apply on top of a v2 database with one backup, keeping the previews', async () => {
    const dir = tmp();
    const a = store(MIGRATIONS.filter((m) => m.version <= 2));
    await a.open(dir);
    putPreview(a.db, '019b0000-0000-7000-8000-000000000001', { title: 'giữ lại', firstPrompt: null });
    a.close();
    const b = store(MIGRATIONS.filter((m) => m.version <= 3));
    const st = await b.open(dir);
    expect(st.state).toBe('ok');
    expect(st.version).toBe(3);
    expect(tables(b)).toEqual(expect.arrayContaining(['library_items', 'attachment_refs', 'session_previews']));
    expect(getPreviews(b.db, ['019b0000-0000-7000-8000-000000000001'])).toEqual({ '019b0000-0000-7000-8000-000000000001': { title: 'giữ lại', firstPrompt: null } });
    expect(backups(dir)).toEqual([expect.stringMatching(/^app-[0-9TZ-]+-v2\.db$/)]);
    // sha256 is unique: one row per content.
    const ins = b.db!.prepare("INSERT INTO library_items (id, sha256, name, mime, kind, size, source, created_at, updated_at) VALUES (?, 'abc', 'a', 'x/y', 'other', 1, 'import', 't', 't')");
    ins.run('1');
    expect(() => ins.run('2')).toThrow(/UNIQUE/);
  });

  it('preview cache: put/get by UUID, strings cut to 300, bad ids refused', async () => {
    const s = store();
    await s.open(tmp());
    const id = '019b0000-0000-7000-8000-000000000001';
    expect(putPreview(s.db, id, { title: null, firstPrompt: 'x'.repeat(500) })).toEqual({ ok: true });
    expect(getPreviews(s.db, [id, 'nope', 42])).toEqual({ [id]: { title: null, firstPrompt: 'x'.repeat(MAX_TEXT) } });
    // Upsert replaces the earlier value.
    putPreview(s.db, id, { title: 'Tiêu đề', firstPrompt: '  ' });
    expect(getPreviews(s.db, [id])[id]).toEqual({ title: 'Tiêu đề', firstPrompt: null });
    expect(putPreview(s.db, '../x', { title: 't' }).ok).toBe(false);
    expect(putPreview(null, id, { title: 't' }).ok).toBe(false);
    expect(getPreviews(s.db, 'not-an-array')).toEqual({});
    // At most 200 ids are looked up.
    const many = Array.from({ length: 250 }, (_, i) => `019b0000-0000-7000-8000-${String(i).padStart(12, '0')}`);
    for (const m of many) putPreview(s.db, m, { title: m });
    expect(Object.keys(getPreviews(s.db, many))).toHaveLength(MAX_IDS);
  });

  it('keeps only the newest 5 backups', async () => {
    let t = Date.parse('2026-12-23T00:00:00Z');
    const s = store(MIGRATIONS, () => new Date((t += 1000)));
    const dir = tmp();
    await s.open(dir);
    const names: string[] = [];
    for (let i = 0; i < 7; i++) names.push((await s.backupNow()).name!);
    expect(backups(dir).sort()).toEqual(names.slice(2).sort());
    expect(s.status().backups[0].name).toBe(names[6]);
  });
});
