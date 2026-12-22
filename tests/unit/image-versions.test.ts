import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, isAbsolute, join, resolve, sep } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDataStore } from '../../src/main/db';
import { MIGRATIONS } from '../../src/main/db-migrations';
import { ImageVersions, type ResolveMedia } from '../../src/main/image-versions';

const dirs: string[] = [];
const dbs: AppDataStore[] = [];
afterEach(() => {
  for (const s of dbs.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const PNG2 = Buffer.concat([PNG, Buffer.from('v2')]);
const SID = '0190f5a2-1111-7000-8000-000000000001';
const OTHER = '0190f5a2-1111-7000-8000-000000000002';
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

async function setup() {
  const box = mkdtempSync(join(tmpdir(), 'muse-imgver-test-'));
  dirs.push(box);
  const ws = join(box, 'ws');
  mkdirSync(join(ws, 'img'), { recursive: true });
  const outside = join(box, 'outside');
  mkdirSync(outside);
  const db = new AppDataStore();
  dbs.push(db);
  await db.open(join(box, 'data', 'db'));
  // Like src/main/media.ts checkMedia: only files inside the session's workspace (real path), images and videos.
  const resolver: ResolveMedia = async (sessionId, candidate) => {
    if (sessionId !== SID) return null;
    const ext = extname(candidate).toLowerCase();
    const kind = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg'].includes(ext) ? 'image' : ext === '.mp4' ? 'video' : null;
    if (!kind) return null;
    const abs = isAbsolute(candidate) ? candidate : resolve(ws, candidate);
    if (!existsSync(abs)) return null;
    const real = realpathSync(abs);
    const root = realpathSync(ws);
    if (!real.toLowerCase().startsWith(root.toLowerCase() + sep)) return null;
    return { path: real, mime: 'image/png', kind, size: statSync(real).size, root };
  };
  let t = Date.now();
  const store = new ImageVersions(join(box, 'data', 'image-versions'), () => db.db, resolver, { now: () => new Date((t += 1000)) });
  const file = (rel: string, bytes: Buffer | string, base = ws) => {
    const p = join(base, rel);
    writeFileSync(p, bytes);
    return realpathSync(p);
  };
  /** A file written "after" the edit started (mtime in the future of the fake clock). */
  const fresh = (rel: string, bytes: Buffer | string) => {
    const p = file(rel, bytes);
    const future = new Date(Date.now() + 120_000);
    utimesSync(p, future, future);
    return p;
  };
  return { box, ws, outside, db, store, file, fresh };
}

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error((r as { error?: string }).error);
  return r as Extract<T, { ok: true }>;
};

describe('ImageVersions', () => {
  it('begin keeps a copy of the source, adds a running version and returns the turn bytes and text', async () => {
    const { store, file, box } = await setup();
    const src = file('img/meo.png', PNG);
    const b = ok(await store.begin(SID, 'img/meo.png', '  đổi nền thành trắng '));
    expect(b.version).toMatchObject({ sessionId: SID, sourcePath: src, sourceSha256: sha(PNG), prompt: '  đổi nền thành trắng ', status: 'running', resultPath: null, sourceChanged: false });
    expect(Buffer.from(b.base64, 'base64').equals(PNG)).toBe(true);
    expect(b.mime).toBe('image/png');
    expect(b.text).toContain('`img/meo.png`');
    expect(b.text).toContain('`img/meo-v1.png`');
    expect(readdirSync(join(box, 'data', 'image-versions'))).toEqual([`${sha(PNG)}.png`]);
    const c = store.copy(b.version.id)!;
    expect(readFileSync(c.path).equals(PNG)).toBe(true);
    expect(c).toMatchObject({ mime: 'image/png', size: PNG.length });
    // Desktop never writes into the workspace.
    expect(readdirSync(join(box, 'ws', 'img'))).toEqual(['meo.png']);
    // One edit of the same image at a time.
    expect(await store.begin(SID, src, 'lần nữa')).toEqual({ ok: false, error: 'Ảnh này đang được sửa.' });
  });

  it('refuses files outside the workspace, other sessions, non-images, unsupported types, empty requests and big files', async () => {
    const { store, file, outside } = await setup();
    file('a.png', PNG);
    const out = file('x.png', PNG, outside);
    file('v.mp4', 'video');
    file('s.svg', '<svg/>');
    file('big.png', Buffer.alloc(8 * 1024 * 1024 + 1, 1));
    expect((await store.begin(SID, out, 'sửa')).ok).toBe(false);
    expect((await store.begin(SID, '../outside/x.png', 'sửa')).ok).toBe(false);
    expect((await store.begin(OTHER, 'a.png', 'sửa')).ok).toBe(false);
    expect((await store.begin('nope', 'a.png', 'sửa')).ok).toBe(false);
    expect(await store.begin(SID, 'v.mp4', 'sửa')).toMatchObject({ ok: false, error: expect.stringContaining('thư mục làm việc') });
    expect(await store.begin(SID, 's.svg', 'sửa')).toMatchObject({ ok: false, error: expect.stringContaining('PNG, JPEG, GIF hoặc WebP') });
    expect(await store.begin(SID, 'big.png', 'sửa')).toMatchObject({ ok: false, error: expect.stringContaining('8 MB') });
    expect(await store.begin(SID, 'a.png', '   ')).toEqual({ ok: false, error: 'Hãy nhập yêu cầu sửa ảnh.' });
    expect(store.list(SID)).toEqual([]);
  });

  it('complete: the first new image the turn named becomes the result; the source is unchanged', async () => {
    const { store, file, fresh } = await setup();
    const src = file('meo.png', PNG);
    const old = file('cu.png', PNG2);
    utimesSync(old, new Date(2020, 0, 1), new Date(2020, 0, 1));
    const b = ok(await store.begin(SID, 'meo.png', 'đổi nền'));
    expect(store.setRun(b.version.id, { turnId: 'turn-1', modelId: 'm', cliVersion: '1.5.1' })).toEqual({ ok: true });
    const out = fresh('meo-trang.png', PNG2);
    // The source itself, an old file, a file outside and a missing one are skipped.
    const r = await store.complete(b.version.id, ['meo.png', 'cu.png', '../x.png', 'khong-co.png', 'meo-trang.png']);
    expect(r.ok).toBe(true);
    expect(r.version).toMatchObject({ status: 'done', resultPath: out, turnId: 'turn-1', modelId: 'm', cliVersion: '1.5.1', sourceChanged: false, error: null });
    expect(readFileSync(src).equals(PNG)).toBe(true);
    // Settled once.
    expect(await store.complete(b.version.id, [])).toMatchObject({ ok: false });
    expect(store.fail(b.version.id, 'x')).toMatchObject({ ok: false });
  });

  it('complete falls back to the suggested name; nothing new is noResult; a changed source is noted', async () => {
    const { store, file, fresh } = await setup();
    file('a.png', PNG);
    const b1 = ok(await store.begin(SID, 'a.png', 'một'));
    const v1 = fresh('a-v1.png', PNG2);
    expect((await store.complete(b1.version.id, [])).version).toMatchObject({ status: 'done', resultPath: v1 });

    // The next edit of a.png suggests a-v2.png (a-v1.png exists); this turn wrote nothing new but overwrote the source.
    const b2 = ok(await store.begin(SID, 'a.png', 'hai'));
    expect(b2.text).toContain('`a-v2.png`');
    file('a.png', PNG2);
    const r2 = await store.complete(b2.version.id, ['a.png']);
    expect(r2.version).toMatchObject({ status: 'noResult', resultPath: null, sourceChanged: true });
    expect(r2.version?.error).toContain('không có file ảnh mới');
    // Desktop's copy still holds the original bytes.
    expect(readFileSync(store.copy(b2.version.id)!.path).equals(PNG)).toBe(true);
  });

  it('version chain: original → edit → edit of the result; fail and recover', async () => {
    const { store, file, fresh } = await setup();
    const a = file('a.png', PNG);
    const e1 = ok(await store.begin(SID, a, 'một'));
    const v1 = fresh('a-v1.png', PNG2);
    await store.complete(e1.version.id, [v1]);
    const e2 = ok(await store.begin(SID, v1, 'hai'));
    const v2 = fresh('a-v1-v1.png', Buffer.concat([PNG2, Buffer.from('3')]));
    await store.complete(e2.version.id, []);
    const e3 = ok(await store.begin(SID, a, 'ba'));
    expect(store.fail(e3.version.id, 'lượt sửa ảnh kết thúc (interrupted)')).toEqual({ ok: true });
    const e4 = ok(await store.begin(SID, a, 'bốn'));

    const chain = store.chain(SID, v2)!;
    expect(chain.original).toBe(a);
    expect(chain.versions.map((x) => [x.prompt, x.status, x.resultPath])).toEqual([
      ['một', 'done', v1],
      ['hai', 'done', v2],
      ['ba', 'failed', null],
      ['bốn', 'running', null],
    ]);
    expect(store.chain(SID, a)).toEqual(chain);
    expect(store.chain(OTHER, a)).toBeNull();
    // Startup: the edit left running by an earlier process fails.
    expect(store.recover()).toBe(1);
    expect(store.get(e4.version.id)).toMatchObject({ status: 'failed', error: expect.stringContaining('Bị gián đoạn') });
  });

  it('copy() only serves a stored copy by a valid id', async () => {
    const { store, file } = await setup();
    file('a.png', PNG);
    const b = ok(await store.begin(SID, 'a.png', 'x'));
    expect(store.copy('../../etc')).toBeNull();
    expect(store.copy('00000000-0000-4000-8000-000000000000')).toBeNull();
    rmSync(store.copy(b.version.id)!.path);
    expect(store.copy(b.version.id)).toBeNull();
  });

  it('a missing database is reported, not thrown', async () => {
    const store = new ImageVersions(join(tmpdir(), 'none'), () => null, async () => null);
    expect(await store.begin(SID, 'a.png', 'x')).toEqual({ ok: false, error: 'Cơ sở dữ liệu chưa sẵn sàng.' });
    expect(store.list(SID)).toEqual([]);
    expect(store.chain(SID, 'a.png')).toBeNull();
    expect(store.recover()).toBe(0);
  });

  it('migration v5 applies on top of a v4 database with one backup', async () => {
    const box = mkdtempSync(join(tmpdir(), 'muse-imgver-mig-'));
    dirs.push(box);
    const dir = join(box, 'db');
    const a = new AppDataStore({ migrations: MIGRATIONS.filter((m) => m.version <= 4) });
    await a.open(dir);
    a.db!.prepare("INSERT INTO session_previews (session_id, title, updated_at) VALUES ('s1', 'giữ lại', 't')").run();
    a.close();
    const b = new AppDataStore({ migrations: MIGRATIONS.filter((m) => m.version <= 5) });
    dbs.push(b);
    expect(await b.open(dir)).toMatchObject({ state: 'ok', version: 5 });
    expect(b.db!.prepare('SELECT title FROM session_previews').all()).toEqual([{ title: 'giữ lại' }]);
    expect(readdirSync(join(dir, 'backups')).filter((f) => f.endsWith('.db'))).toEqual([expect.stringMatching(/^app-[0-9TZ-]+-v4\.db$/)]);
    expect(b.db!.prepare("SELECT COUNT(*) AS n FROM image_versions").get()).toEqual({ n: 0 });
  });
});
