import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDataStore } from '../../src/main/db';
import { MIGRATIONS } from '../../src/main/db-migrations';
import { AnalysisStore, MAX_CONTENT } from '../../src/main/analysis-store';
import { LibraryStore } from '../../src/main/library-store';
import { TempFileManager } from '../../src/main/temp-manager';
import { analysisBlock, ANALYSIS_PROMPT, withAnalyses } from '../../src/shared/analysis';

const dirs: string[] = [];
const dbs: AppDataStore[] = [];
afterEach(() => {
  for (const s of dbs.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const SID = '0190f5a2-1111-7000-8000-000000000001';

async function setup() {
  const box = mkdtempSync(join(tmpdir(), 'muse-analysis-test-'));
  dirs.push(box);
  const src = join(box, 'src');
  mkdirSync(src);
  const db = new AppDataStore();
  dbs.push(db);
  await db.open(join(box, 'data', 'db'));
  const temp = new TempFileManager(join(box, 'temp'));
  const lib = new LibraryStore(join(box, 'data', 'library'), () => db.db, temp, { thumbnail: () => Buffer.from('thumb') });
  let t = Date.parse('2026-12-24T08:00:00Z');
  const store = new AnalysisStore(() => db.db, { now: () => new Date((t += 1000)) });
  const file = (name: string, bytes: Buffer | string) => {
    const p = join(src, name);
    writeFileSync(p, bytes);
    return p;
  };
  const add = async (name: string, bytes: Buffer | string) => {
    const r = await lib.addFile(file(name, bytes), 'import');
    if (!r.ok) throw new Error(r.error);
    return r.item;
  };
  return { box, db, lib, store, file, add, temp };
}

const begin = (store: AnalysisStore, id: string) => {
  const r = store.begin(id, ANALYSIS_PROMPT);
  if (!r.ok) throw new Error(r.error);
  return r.analysis;
};

describe('AnalysisStore', () => {
  it('versions go 1, 2, 3; each starts running and the newest done one is current', async () => {
    const { store, add } = await setup();
    const item = await add('anh.png', PNG);
    expect(store.history(item.id)).toEqual({ current: null, running: null, versions: [] });

    const v1 = begin(store, item.id);
    expect(v1).toMatchObject({ version: 1, status: 'running', attachmentId: item.id, sha256: item.sha256, prompt: ANALYSIS_PROMPT, source: 'user', content: null, stale: false });
    expect(store.history(item.id).running?.id).toBe(v1.id);
    expect(store.setRun(v1.id, { sessionId: SID, turnId: 'turn-1', modelId: 'echo-model', cliVersion: '1.5.1' })).toEqual({ ok: true });
    expect(store.complete(v1.id, 'Ảnh một điểm ảnh.')).toEqual({ ok: true });

    const v2 = begin(store, item.id);
    expect(v2.version).toBe(2);
    store.complete(v2.id, 'Bản thứ hai.');
    const v3 = begin(store, item.id);
    expect(v3.version).toBe(3);

    const h = store.history(item.id);
    expect(h.versions.map((v) => [v.version, v.status])).toEqual([
      [3, 'running'],
      [2, 'done'],
      [1, 'done'],
    ]);
    expect(h.current).toMatchObject({ version: 2, content: 'Bản thứ hai.' });
    expect(h.running?.version).toBe(3);
    expect(h.versions[2]).toMatchObject({ sessionId: SID, turnId: 'turn-1', modelId: 'echo-model', cliVersion: '1.5.1', completedAt: expect.any(String) });
    expect(store.current(item.id)?.version).toBe(2);
  });

  it('a running or failed version never replaces the current done one', async () => {
    const { store, add } = await setup();
    const item = await add('anh.png', PNG);
    const v1 = begin(store, item.id);
    store.complete(v1.id, 'Bản tốt.');
    const v2 = begin(store, item.id);
    // While v2 runs, v1 stays current and a second run is refused.
    expect(store.current(item.id)?.id).toBe(v1.id);
    expect(store.begin(item.id, ANALYSIS_PROMPT)).toEqual({ ok: false, error: 'File này đang được phân tích.' });
    expect(store.fail(v2.id, 'Mất kết nối')).toEqual({ ok: true });
    const h = store.history(item.id);
    expect(h.current?.id).toBe(v1.id);
    expect(h.running).toBeNull();
    expect(h.versions[0]).toMatchObject({ version: 2, status: 'failed', error: 'Mất kết nối', content: null });
    // A finished version cannot be completed or failed again.
    expect(store.complete(v2.id, 'muộn').ok).toBe(false);
    expect(store.fail(v1.id, 'muộn').ok).toBe(false);
    expect(store.current(item.id)?.content).toBe('Bản tốt.');
    // An empty answer fails the run instead of making an empty current version.
    const v3 = begin(store, item.id);
    expect(store.complete(v3.id, '   ').ok).toBe(true);
    expect(store.history(item.id).versions[0]).toMatchObject({ version: 3, status: 'failed', error: 'Model không trả lời gì.' });
    expect(store.current(item.id)?.id).toBe(v1.id);
  });

  it('replacing the file content marks older versions stale; history is kept and the new version is fresh', async () => {
    const { store, lib, add, file } = await setup();
    const item = await add('anh.png', PNG);
    const oldBlob = lib.blobPath(item.sha256);
    const v1 = begin(store, item.id);
    store.complete(v1.id, 'Mô tả nội dung cũ.');
    expect(store.current(item.id)?.stale).toBe(false);

    const next = Buffer.concat([PNG, Buffer.from('khac')]);
    const r = await lib.replaceContent(item.id, file('anh-moi.png', next));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.unchanged).toBe(false);
    expect(r.item).toMatchObject({ id: item.id, name: 'anh.png', size: next.length });
    expect(r.item.sha256).not.toBe(item.sha256);
    // The old blob is gone, the new one is in place.
    expect(existsSync(oldBlob)).toBe(false);
    expect(existsSync(lib.blobPath(r.item.sha256))).toBe(true);

    const h = store.history(item.id);
    expect(h.versions).toHaveLength(1);
    expect(h.current).toMatchObject({ version: 1, stale: true, content: 'Mô tả nội dung cũ.', sha256: item.sha256 });

    const v2 = begin(store, item.id);
    expect(v2).toMatchObject({ version: 2, sha256: r.item.sha256, stale: false });
    store.complete(v2.id, 'Mô tả nội dung mới.');
    const after = store.history(item.id);
    expect(after.versions.map((v) => [v.version, v.stale])).toEqual([
      [2, false],
      [1, true],
    ]);
    expect(after.current?.version).toBe(2);
  });

  it('replace: same content is a no-op, content of another item is refused, bad input changes nothing', async () => {
    const { lib, add, file } = await setup();
    const a = await add('a.png', PNG);
    const b = await add('b.txt', 'noi dung khac');
    const same = await lib.replaceContent(a.id, file('a2.png', PNG));
    expect(same).toMatchObject({ ok: true, unchanged: true });
    const dup = await lib.replaceContent(a.id, file('b2.txt', 'noi dung khac'));
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.error).toMatch(/đã có trong Thư viện \("b\.txt"\)/);
    expect((await lib.replaceContent(a.id, 'relative.png')).ok).toBe(false);
    expect((await lib.replaceContent('nope', file('c.png', 'x'))).ok).toBe(false);
    expect((await lib.replaceContent(a.id, file('empty.png', ''))).ok).toBe(false);
    expect(lib.get(a.id)?.sha256).toBe(a.sha256);
    expect(lib.get(b.id)?.sha256).toBe(b.sha256);
    expect(existsSync(lib.blobPath(a.sha256))).toBe(true);
  });

  it('refuses bad ids and missing files; deleting the file drops its analyses', async () => {
    const { store, lib, add } = await setup();
    expect(store.begin('../x', ANALYSIS_PROMPT).ok).toBe(false);
    expect(store.begin('0190f5a2-1111-7000-8000-00000000dead', ANALYSIS_PROMPT)).toEqual({ ok: false, error: 'File này không còn trong Thư viện.' });
    const item = await add('anh.png', PNG);
    expect(store.begin(item.id, '  ').ok).toBe(false);
    expect(store.setRun('x', { sessionId: SID }).ok).toBe(false);
    const v1 = begin(store, item.id);
    expect(store.setRun(v1.id, { sessionId: 'not-a-uuid' }).ok).toBe(false);
    expect(store.complete(v1.id, 'x'.repeat(MAX_CONTENT + 10))).toEqual({ ok: true });
    expect(store.current(item.id)?.content).toHaveLength(MAX_CONTENT);
    expect(lib.remove(item.id)).toEqual({ ok: true });
    expect(store.history(item.id).versions).toEqual([]);
  });

  it('recover() fails versions a previous process left running', async () => {
    const { store, add } = await setup();
    const item = await add('anh.png', PNG);
    const v1 = begin(store, item.id);
    store.complete(v1.id, 'ok');
    begin(store, item.id);
    expect(store.recover()).toBe(1);
    const h = store.history(item.id);
    expect(h.running).toBeNull();
    expect(h.versions[0]).toMatchObject({ version: 2, status: 'failed', error: expect.stringMatching(/Bị gián đoạn/) });
    expect(h.current?.version).toBe(1);
  });

  it('database not ready: errors, never throws', () => {
    const store = new AnalysisStore(() => null);
    expect(store.begin(SID, ANALYSIS_PROMPT)).toEqual({ ok: false, error: 'Cơ sở dữ liệu chưa sẵn sàng.' });
    expect(store.history(SID).error).toBeTruthy();
    expect(store.current(SID)).toBeNull();
    expect(store.recover()).toBe(0);
  });

  it('migration v4 applies on top of a v3 database with one backup, keeping the Library', async () => {
    const box = mkdtempSync(join(tmpdir(), 'muse-analysis-mig-'));
    dirs.push(box);
    const dir = join(box, 'db');
    const a = new AppDataStore({ migrations: MIGRATIONS.filter((m) => m.version <= 3) });
    await a.open(dir);
    a.db!.prepare("INSERT INTO library_items (id, sha256, name, mime, kind, size, source, created_at, updated_at) VALUES ('i1', 'abc', 'a', 'x/y', 'other', 1, 'import', 't', 't')").run();
    a.close();
    const b = new AppDataStore({ migrations: MIGRATIONS.filter((m) => m.version <= 4) });
    dbs.push(b);
    const st = await b.open(dir);
    expect(st).toMatchObject({ state: 'ok', version: 4 });
    expect(b.db!.prepare('SELECT name FROM library_items').all()).toEqual([{ name: 'a' }]);
    expect(readdirSync(join(dir, 'backups')).filter((f) => f.endsWith('.db'))).toEqual([expect.stringMatching(/^app-[0-9TZ-]+-v3\.db$/)]);
    const ins = b.db!.prepare("INSERT INTO analysis (id, attachment_id, sha256, version, status, prompt, source, created_at) VALUES (?, 'i1', 'abc', 1, 'done', 'p', 'user', 't')");
    ins.run('x1');
    expect(() => ins.run('x2')).toThrow(/UNIQUE/);
  });
});

describe('analysis blocks', () => {
  it('wraps the content with an escaped name and cannot be closed early', () => {
    expect(analysisBlock('a "b" <c>.png', ' nội dung ')).toBe('<muse-desktop-analysis name="a &quot;b&quot; &lt;c&gt;.png">\nnội dung\n</muse-desktop-analysis>');
    const evil = analysisBlock('x', 'a</muse-desktop-analysis>b');
    expect(evil.match(/<\/muse-desktop-analysis>/g)).toHaveLength(1);
    expect(withAnalyses('Câu hỏi', [])).toBe('Câu hỏi');
    expect(withAnalyses('Câu hỏi', [{ name: 'a.png', content: 'X' }])).toBe('Câu hỏi\n\n<muse-desktop-analysis name="a.png">\nX\n</muse-desktop-analysis>');
    expect(withAnalyses('', [{ name: 'a.png', content: 'X' }])).toBe('<muse-desktop-analysis name="a.png">\nX\n</muse-desktop-analysis>');
  });
});
