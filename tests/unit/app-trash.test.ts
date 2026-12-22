import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AppTrash, MANIFEST, TRASH_TTL_MS, trashScope, type TrashManifest } from '../../src/main/app-trash';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'muse-trash-test-'));
  dirs.push(d);
  return d;
};

const ID = '019b4c2e-7a10-7c3d-9e8f-0123456789ab';
const HOUR = 60 * 60_000;
const T0 = Date.parse('2026-12-23T10:00:00Z');
const noSleep = async () => undefined;

/** A muse home with one stored session (log + subagent child) and two view caches of it. */
function fixture(id = ID) {
  const base = tmp();
  const museHome = join(base, 'muse');
  const sessions = join(museHome, 'sessions');
  const dir = join(sessions, '2026', '12', '23', id);
  mkdirSync(join(dir, 'children'), { recursive: true });
  writeFileSync(join(dir, 'session.jsonl'), '{"type":"turn"}\n{"type":"item"}\n');
  writeFileSync(join(dir, 'children', 'a.jsonl'), 'child');
  const caches = ['.msp-view-1', '.msp-view-2'].map((v) => join(sessions, v, id));
  for (const c of caches) {
    mkdirSync(c, { recursive: true });
    writeFileSync(join(c, 'view.bin'), 'cache');
  }
  // Another session that must stay untouched.
  const other = join(sessions, '2026', '12', '23', '019b4c2e-0000-7000-8000-000000000000');
  mkdirSync(other, { recursive: true });
  writeFileSync(join(other, 'session.jsonl'), 'other');
  return { base, museHome, sessions, dir, caches, other, logPath: join(dir, 'session.jsonl'), root: join(base, 'data', 'trash') };
}

/** A rename that fails with EXDEV whenever it crosses the trash root (another volume). */
const crossVolume = (root: string) => (from: string, to: string) => {
  const into = !relative(root, to).startsWith('..');
  const outOf = !relative(root, from).startsWith('..');
  if (into !== outOf) throw Object.assign(new Error('cross-device'), { code: 'EXDEV' });
  renameSync(from, to);
};

const manifestOf = (root: string, id: string): TrashManifest => JSON.parse(readFileSync(join(root, id, MANIFEST), 'utf8'));
const general = { kind: 'general' } as const;

describe('AppTrash.moveToTrash', () => {
  it('moves the session dir and its view caches into <trash>/<id>/ with a manifest', async () => {
    const f = fixture();
    const trash = new AppTrash(f.root, { now: () => T0, sleep: noSleep });
    const r = await trash.moveToTrash({ sessionId: ID, logPath: f.logPath, title: 'Xin chào', workspaceRoot: 'C:\\x\\general' }, f.museHome, general);
    expect(r.ok).toBe(true);
    const id = r.id!;
    expect(id).toMatch(/^[a-z0-9]{6,12}-[0-9a-f]{8}$/);
    expect(existsSync(f.dir)).toBe(false);
    for (const c of f.caches) expect(existsSync(c)).toBe(false);
    expect(existsSync(f.other)).toBe(true);
    expect(readFileSync(join(f.root, id, 'session', 'session.jsonl'), 'utf8')).toContain('"turn"');
    expect(readFileSync(join(f.root, id, 'session', 'children', 'a.jsonl'), 'utf8')).toBe('child');
    const m = manifestOf(f.root, id);
    expect(m).toMatchObject({
      schema_version: 1,
      id,
      kind: 'session',
      sessionId: ID,
      title: 'Xin chào',
      scope: general,
      workspaceRoot: 'C:\\x\\general',
      deletedAt: '2026-12-23T10:00:00.000Z',
      expiresAt: new Date(T0 + TRASH_TTL_MS).toISOString(),
      state: 'trashed',
    });
    expect(m.expiresAt).toBe('2026-12-30T10:00:00.000Z');
    expect(m.items.map((i) => [i.role, i.original])).toEqual([['session', f.dir], ...f.caches.map((c) => ['view-cache', c])]);
    expect(trash.list()).toEqual([expect.objectContaining({ id, sessionId: ID, title: 'Xin chào', scope: general, deletedAt: m.deletedAt, expiresAt: m.expiresAt })]);
  });

  it('refuses paths outside the CLI sessions root, a wrong id or file name, and a missing museHome', async () => {
    const f = fixture();
    const trash = new AppTrash(f.root, { sleep: noSleep });
    const outside = join(f.base, 'elsewhere', ID, 'session.jsonl');
    expect((await trash.moveToTrash({ sessionId: ID, logPath: outside }, f.museHome, general)).reason).toBe('invalid');
    expect((await trash.moveToTrash({ sessionId: ID, logPath: join(f.sessions, '..', '..', ID, 'session.jsonl') }, f.museHome, general)).reason).toBe('invalid');
    expect((await trash.moveToTrash({ sessionId: 'not-a-uuid', logPath: f.logPath }, f.museHome, general)).reason).toBe('invalid');
    expect((await trash.moveToTrash({ sessionId: ID, logPath: join(f.dir, 'other.txt') }, f.museHome, general)).reason).toBe('invalid');
    expect((await trash.moveToTrash({ sessionId: ID, logPath: f.logPath }, undefined, general)).ok).toBe(false);
    expect(existsSync(f.dir)).toBe(true);
    expect(existsSync(f.root) ? readdirSync(f.root) : []).toEqual([]);
  });

  it('reports a session held open elsewhere as inUse and leaves it in place', async () => {
    const f = fixture();
    const busy = Object.assign(new Error('busy'), { code: 'EBUSY' });
    const trash = new AppTrash(f.root, {
      sleep: noSleep,
      rename: (from, to) => {
        if (to.endsWith('.muse-desktop-probe')) throw busy;
        renameSync(from, to);
      },
    });
    const r = await trash.moveToTrash({ sessionId: ID, logPath: f.logPath }, f.museHome, general);
    expect(r).toMatchObject({ ok: false, reason: 'inUse' });
    expect(existsSync(f.logPath)).toBe(true);
  });

  it('a folder opened again between the probe and the move (fresh host, re-read tab) is retried, not failed', async () => {
    const f = fixture();
    const busy = Object.assign(new Error('operation not permitted'), { code: 'EPERM' });
    let refusals = 2;
    const trash = new AppTrash(f.root, {
      sleep: noSleep,
      rename: (from, to) => {
        if (from === f.dir && to.endsWith('session') && refusals-- > 0) throw busy;
        renameSync(from, to);
      },
    });
    const r = await trash.moveToTrash({ sessionId: ID, logPath: f.logPath }, f.museHome, general);
    expect(r.ok).toBe(true);
    expect(refusals).toBe(-1);
    expect(existsSync(f.dir)).toBe(false);
    expect(manifestOf(f.root, r.id!).state).toBe('trashed');
  });

  it('a folder that stays busy after the probe is reported as inUse, left in place, no entry kept', async () => {
    const f = fixture();
    const busy = Object.assign(new Error('busy'), { code: 'EBUSY' });
    const trash = new AppTrash(f.root, {
      sleep: noSleep,
      rename: (from, to) => {
        if (from === f.dir && !to.endsWith('.muse-desktop-probe')) throw busy;
        renameSync(from, to);
      },
    });
    const r = await trash.moveToTrash({ sessionId: ID, logPath: f.logPath }, f.museHome, general);
    expect(r).toMatchObject({ ok: false, reason: 'inUse' });
    expect(existsSync(f.logPath)).toBe(true);
    expect(existsSync(f.root) ? readdirSync(f.root) : []).toEqual([]);
  });

  it('across volumes (EXDEV): copies, verifies, then deletes the source', async () => {
    const f = fixture();
    const exdev = Object.assign(new Error('cross-device'), { code: 'EXDEV' });
    const copies: string[] = [];
    const trash = new AppTrash(f.root, {
      now: () => T0,
      sleep: noSleep,
      rename: (from, to) => {
        const into = !relative(f.root, to).startsWith('..');
        const outOf = !relative(f.root, from).startsWith('..');
        if (into !== outOf) throw exdev;
        renameSync(from, to);
      },
      cp: (from, to) => {
        copies.push(to);
        cpSync(from, to, { recursive: true });
      },
    });
    const r = await trash.moveToTrash({ sessionId: ID, logPath: f.logPath }, f.museHome, general);
    expect(r.ok).toBe(true);
    expect(copies.every((c) => c.endsWith('.partial'))).toBe(true);
    expect(copies).toHaveLength(3);
    expect(existsSync(f.dir)).toBe(false);
    expect(readdirSync(join(f.root, r.id!)).sort()).toEqual([MANIFEST, 'session', 'view-1', 'view-2'].sort());
    // And back across volumes.
    const back = trash.restore(r.id!);
    expect(back.ok).toBe(true);
    expect(readFileSync(f.logPath, 'utf8')).toContain('"item"');
    expect(readFileSync(join(f.dir, 'children', 'a.jsonl'), 'utf8')).toBe('child');
    expect(existsSync(join(f.root, r.id!))).toBe(false);
  });

  it('EXDEV, source delete fails after the verified copy landed: the copy is kept (moving), recover() finishes it', async () => {
    const f = fixture();
    const busy = Object.assign(new Error('resource busy'), { code: 'EBUSY' });
    let rmCalls = 0;
    const trash = new AppTrash(f.root, {
      sleep: noSleep,
      rename: crossVolume(f.root),
      rm: (p) => {
        if (p === f.dir) {
          rmCalls++;
          // Part of the source is gone, one file stays open.
          rmSync(join(f.dir, 'children'), { recursive: true, force: true });
          throw busy;
        }
        rmSync(p, { recursive: true, force: true });
      },
    });
    const r = await trash.moveToTrash({ sessionId: ID, logPath: f.logPath }, f.museHome, general);
    expect(r).toMatchObject({ ok: false, reason: 'failed' });
    expect(rmCalls).toBeGreaterThan(1);
    const [entryId] = readdirSync(f.root);
    expect(manifestOf(f.root, entryId).state).toBe('moving');
    expect(readFileSync(join(f.root, entryId, 'session', 'session.jsonl'), 'utf8')).toBe('{"type":"turn"}\n{"type":"item"}\n');
    expect(readFileSync(join(f.root, entryId, 'session', 'children', 'a.jsonl'), 'utf8')).toBe('child');
    expect(trash.list()).toEqual([]);
    // Next start: the leftover source goes, the entry is trashed and restores whole.
    const next = new AppTrash(f.root);
    expect(next.recover().trashed).toEqual([entryId]);
    expect(existsSync(f.dir)).toBe(false);
    expect(next.list().map((e) => e.id)).toEqual([entryId]);
    expect(next.restore(entryId, f.museHome).ok).toBe(true);
    expect(readFileSync(join(f.dir, 'children', 'a.jsonl'), 'utf8')).toBe('child');
  });

  it('EXDEV, source delete busy for a moment: retried, entry trashed', async () => {
    const f = fixture();
    const busy = Object.assign(new Error('resource busy'), { code: 'EBUSY' });
    let refusals = 2;
    const trash = new AppTrash(f.root, {
      sleep: noSleep,
      rename: crossVolume(f.root),
      rm: (p) => {
        if (p === f.dir && refusals-- > 0) throw busy;
        rmSync(p, { recursive: true, force: true });
      },
    });
    const r = await trash.moveToTrash({ sessionId: ID, logPath: f.logPath }, f.museHome, general);
    expect(r.ok).toBe(true);
    expect(refusals).toBe(-1);
    expect(existsSync(f.dir)).toBe(false);
    expect(manifestOf(f.root, r.id!).state).toBe('trashed');
    expect(manifestOf(f.root, r.id!).items).toHaveLength(3);
  });

  it('EXDEV restore whose trash copy cannot be deleted: still restored, entry gone', async () => {
    const f = fixture();
    const busy = Object.assign(new Error('resource busy'), { code: 'EBUSY' });
    const trash = new AppTrash(f.root, {
      sleep: noSleep,
      rename: crossVolume(f.root),
      rm: (p) => {
        if (!relative(f.root, p).startsWith('..')) throw busy;
        rmSync(p, { recursive: true, force: true });
      },
    });
    const { id } = await trash.moveToTrash({ sessionId: ID, logPath: f.logPath }, f.museHome, general);
    const r = trash.restore(id, f.museHome);
    expect(r).toMatchObject({ ok: true, sessionId: ID });
    expect(readFileSync(f.logPath, 'utf8')).toBe('{"type":"turn"}\n{"type":"item"}\n');
    for (const c of f.caches) expect(readFileSync(join(c, 'view.bin'), 'utf8')).toBe('cache');
    expect(existsSync(join(f.root, id!))).toBe(false);
    expect(trash.list()).toEqual([]);
  });

  it('EXDEV with a copy that does not match: nothing deleted, entry dropped', async () => {
    const f = fixture();
    const exdev = Object.assign(new Error('cross-device'), { code: 'EXDEV' });
    const trash = new AppTrash(f.root, {
      sleep: noSleep,
      rename: (from, to) => {
        if (!relative(f.root, to).startsWith('..') && relative(f.root, from).startsWith('..')) throw exdev;
        renameSync(from, to);
      },
      cp: (from, to) => {
        cpSync(from, to, { recursive: true });
        writeFileSync(join(to, 'session.jsonl'), 'truncated');
      },
    });
    const r = await trash.moveToTrash({ sessionId: ID, logPath: f.logPath }, f.museHome, general);
    expect(r.ok).toBe(false);
    expect(readFileSync(f.logPath, 'utf8')).toContain('"turn"');
    expect(readdirSync(f.root)).toEqual([]);
  });
});

describe('AppTrash purge', () => {
  it('fake clock: kept at 6 d 23 h, purged at 7 d', async () => {
    const f = fixture();
    const trash = new AppTrash(f.root, { now: () => T0, sleep: noSleep });
    const { id } = await trash.moveToTrash({ sessionId: ID, logPath: f.logPath }, f.museHome, general);
    expect(trash.purgeExpired(T0 + 6 * 24 * HOUR + 23 * HOUR)).toEqual([]);
    expect(existsSync(join(f.root, id!))).toBe(true);
    expect(trash.purgeExpired(T0 + 7 * 24 * HOUR)).toEqual([id]);
    expect(existsSync(join(f.root, id!))).toBe(false);
    expect(trash.list()).toEqual([]);
  });

  it('skips sessions the host has loaded', async () => {
    const f = fixture();
    const trash = new AppTrash(f.root, { now: () => T0, sleep: noSleep });
    const { id } = await trash.moveToTrash({ sessionId: ID, logPath: f.logPath }, f.museHome, general);
    const late = T0 + 8 * 24 * HOUR;
    expect(trash.purgeExpired(late, (s) => s === ID)).toEqual([]);
    expect(trash.empty((s) => s === ID)).toEqual({ removed: [], skipped: 1 });
    expect(trash.purge(id, (s) => s === ID)).toMatchObject({ ok: false, reason: 'inUse' });
    expect(trash.purgeExpired(late, () => false)).toEqual([id]);
  });

  it('purge and empty delete for good; a link in the trash is removed as a link, never followed', async () => {
    const f = fixture();
    const trash = new AppTrash(f.root, { now: () => T0, sleep: noSleep });
    const a = await trash.moveToTrash({ sessionId: ID, logPath: f.logPath }, f.museHome, general);
    expect(trash.purge(a.id)).toEqual({ ok: true });
    expect(existsSync(join(f.root, a.id!))).toBe(false);

    const g = fixture('019b4c2e-1111-7000-8000-000000000001');
    const b = await trash.moveToTrash({ sessionId: '019b4c2e-1111-7000-8000-000000000001', logPath: g.logPath }, g.museHome, general);
    expect(trash.empty()).toEqual({ removed: [b.id], skipped: 0 });

    const target = join(f.base, 'precious');
    mkdirSync(target);
    writeFileSync(join(target, 'keep.txt'), 'keep');
    const link = join(f.root, 'mjz0a1b2-0123abcd');
    symlinkSync(target, link, 'junction');
    expect(trash.purge('mjz0a1b2-0123abcd').ok).toBe(true);
    expect(existsSync(link)).toBe(false);
    expect(readFileSync(join(target, 'keep.txt'), 'utf8')).toBe('keep');
  });

  it('tells onPurged which chat is gone for good (purge, empty, 7-day purge), not when a purge is refused', async () => {
    const purged: string[] = [];
    const ID2 = '019b4c2e-2222-7000-8000-000000000002';
    const ID3 = '019b4c2e-3333-7000-8000-000000000003';
    const f = fixture();
    const g = fixture(ID2);
    const h = fixture(ID3);
    const trash = new AppTrash(f.root, { now: () => T0, sleep: noSleep, onPurged: (s) => purged.push(s) });
    const a = await trash.moveToTrash({ sessionId: ID, logPath: f.logPath }, f.museHome, general);
    await trash.moveToTrash({ sessionId: ID2, logPath: g.logPath }, g.museHome, general);
    expect(trash.purge(a.id, (s) => s === ID).ok).toBe(false);
    expect(purged).toEqual([]);
    expect(trash.purge(a.id).ok).toBe(true);
    expect(trash.purgeExpired(T0 + 8 * 24 * HOUR)).toHaveLength(1);
    await trash.moveToTrash({ sessionId: ID3, logPath: h.logPath }, h.museHome, general);
    trash.empty();
    expect(purged).toEqual([ID, ID2, ID3]);
    // A failing hook never blocks the purge.
    const k = fixture('019b4c2e-4444-7000-8000-000000000004');
    const bad = new AppTrash(k.root, {
      now: () => T0,
      sleep: noSleep,
      onPurged: () => {
        throw new Error('db');
      },
    });
    const e = await bad.moveToTrash({ sessionId: '019b4c2e-4444-7000-8000-000000000004', logPath: k.logPath }, k.museHome, general);
    expect(bad.purge(e.id)).toEqual({ ok: true });
  });

  it('refuses traversal and malformed ids', () => {
    const f = fixture();
    const trash = new AppTrash(f.root, { sleep: noSleep });
    for (const bad of ['..', '../x', '..\\..\\muse', 'a/b', '', 'mjz0a1b2-0123abcd/..', 42, null]) {
      expect(trash.purge(bad)).toMatchObject({ ok: false, reason: 'invalid' });
      expect(trash.restore(bad)).toMatchObject({ ok: false, reason: 'invalid' });
    }
    expect(existsSync(f.dir)).toBe(true);
  });
});

describe('AppTrash.restore', () => {
  it('puts the directories back at their original paths and keeps the scope', async () => {
    const f = fixture();
    const scope = { kind: 'project', path: 'C:\\Projects\\shop' } as const;
    const trash = new AppTrash(f.root, { now: () => T0, sleep: noSleep });
    const { id } = await trash.moveToTrash({ sessionId: ID, logPath: f.logPath, workspaceRoot: 'C:\\Projects\\shop' }, f.museHome, scope);
    expect(trash.list()[0].scope).toEqual(scope);
    const r = trash.restore(id);
    expect(r).toEqual({ ok: true, sessionId: ID, scope });
    expect(readFileSync(f.logPath, 'utf8')).toBe('{"type":"turn"}\n{"type":"item"}\n');
    expect(readFileSync(join(f.dir, 'children', 'a.jsonl'), 'utf8')).toBe('child');
    for (const c of f.caches) expect(readFileSync(join(c, 'view.bin'), 'utf8')).toBe('cache');
    expect(existsSync(join(f.root, id!))).toBe(false);
    expect(trash.list()).toEqual([]);
  });

  it('refuses when something exists at the original path again (never overwrites)', async () => {
    const f = fixture();
    const trash = new AppTrash(f.root, { sleep: noSleep });
    const { id } = await trash.moveToTrash({ sessionId: ID, logPath: f.logPath }, f.museHome, general);
    mkdirSync(f.dir, { recursive: true });
    writeFileSync(f.logPath, 'new');
    expect(trash.restore(id)).toMatchObject({ ok: false, reason: 'exists' });
    expect(readFileSync(f.logPath, 'utf8')).toBe('new');
    expect(trash.list()).toHaveLength(1);
  });

  it('refuses a manifest whose original paths are not session folders', async () => {
    const f = fixture();
    const trash = new AppTrash(f.root, { sleep: noSleep });
    const { id } = await trash.moveToTrash({ sessionId: ID, logPath: f.logPath }, f.museHome, general);
    const m = manifestOf(f.root, id!);
    m.items[0].original = join(f.base, 'Windows', 'System32');
    writeFileSync(join(f.root, id!, MANIFEST), JSON.stringify(m));
    expect(trash.restore(id)).toMatchObject({ ok: false, reason: 'invalid' });
    expect(existsSync(join(f.base, 'Windows'))).toBe(false);
  });

  it('refuses original paths outside the CLI sessions root (current museHome, else the session item\'s)', async () => {
    const f = fixture();
    const trash = new AppTrash(f.root, { sleep: noSleep });
    const { id } = await trash.moveToTrash({ sessionId: ID, logPath: f.logPath }, f.museHome, general);
    const good = manifestOf(f.root, id!);
    // The host now reports another muse home.
    expect(trash.restore(id, join(f.base, 'other-muse'))).toMatchObject({ ok: false, reason: 'invalid' });
    const rewrite = (edit: (m: TrashManifest) => void) => {
      const m: TrashManifest = JSON.parse(JSON.stringify(good));
      edit(m);
      writeFileSync(join(f.root, id!, MANIFEST), JSON.stringify(m));
    };
    // Right basename, but no sessions root above it.
    rewrite((m) => (m.items[0].original = join(f.base, 'evil', ID)));
    expect(trash.restore(id)).toMatchObject({ ok: false, reason: 'invalid' });
    // Nor does recover() roll such an entry forward.
    rewrite((m) => {
      m.state = 'restoring';
      m.items[0].original = join(f.base, 'evil', ID);
    });
    expect(trash.recover().restored).toEqual([]);
    // A view cache under another sessions root than the session.
    rewrite((m) => (m.items[1].original = join(f.base, 'x', 'sessions', '.msp-view-1', ID)));
    expect(trash.restore(id)).toMatchObject({ ok: false, reason: 'invalid' });
    // A session item pointing into a view cache folder.
    rewrite((m) => (m.items[0].original = join(f.sessions, '.msp-view-9', ID)));
    expect(trash.restore(id, f.museHome)).toMatchObject({ ok: false, reason: 'invalid' });
    expect(existsSync(join(f.base, 'evil'))).toBe(false);
    expect(existsSync(join(f.base, 'x'))).toBe(false);
    rewrite(() => undefined);
    expect(trash.restore(id, f.museHome)).toMatchObject({ ok: true, sessionId: ID });
    expect(readFileSync(f.logPath, 'utf8')).toContain('"turn"');
  });
});

describe('trashScope', () => {
  const pinned = ['C:\\Projects\\shop', 'D:\\work\\api'];
  const generalDir = 'C:\\Users\\u\\AppData\\Local\\Muse Desktop\\data\\general';
  it('general folder or no workspace → general', () => {
    expect(trashScope(generalDir, pinned, generalDir)).toEqual({ kind: 'general' });
    expect(trashScope(undefined, pinned, generalDir)).toEqual({ kind: 'general' });
    expect(trashScope('', pinned, generalDir)).toEqual({ kind: 'general' });
  });
  it('pinned project (path spelled differently) → project with the pinned path; other folder → folder', () => {
    if (process.platform === 'win32') expect(trashScope('\\\\?\\c:\\projects\\SHOP\\', pinned, generalDir)).toEqual({ kind: 'project', path: 'C:\\Projects\\shop' });
    expect(trashScope('D:\\work\\api', pinned, generalDir)).toEqual({ kind: 'project', path: 'D:\\work\\api' });
    expect(trashScope('E:\\scratch', pinned, generalDir)).toEqual({ kind: 'folder', path: 'E:\\scratch' });
  });
});

describe('AppTrash.recover (restart in the middle of a move)', () => {
  /** Writes an entry as a crash would have left it. */
  function crashed(f: ReturnType<typeof fixture>, state: TrashManifest['state'], entryId = 'mjz0a1b2-00000001'): string {
    const dir = join(f.root, entryId);
    mkdirSync(dir, { recursive: true });
    const m: TrashManifest = {
      schema_version: 1,
      id: entryId,
      kind: 'session',
      sessionId: ID,
      title: 't',
      scope: { kind: 'folder', path: 'E:\\scratch' },
      workspaceRoot: 'E:\\scratch',
      deletedAt: new Date(T0).toISOString(),
      expiresAt: new Date(T0 + TRASH_TTL_MS).toISOString(),
      state,
      items: [{ role: 'session', original: f.dir, stored: 'session' }, ...f.caches.map((c, i) => ({ role: 'view-cache' as const, original: c, stored: `view-${i + 1}` }))],
    };
    writeFileSync(join(dir, MANIFEST), JSON.stringify(m));
    return dir;
  }

  it('source still present (copy unfinished): partial copy and entry dropped, session untouched', () => {
    const f = fixture();
    const dir = crashed(f, 'moving');
    // EXDEV copy cut short, one view cache already moved.
    mkdirSync(join(dir, 'session.partial'));
    writeFileSync(join(dir, 'session.partial', 'session.jsonl'), '{"type":');
    renameSync(f.caches[0], join(dir, 'view-1'));
    const trash = new AppTrash(f.root);
    expect(trash.recover()).toEqual({ trashed: [], undone: ['mjz0a1b2-00000001'], restored: [] });
    expect(existsSync(dir)).toBe(false);
    expect(readFileSync(f.logPath, 'utf8')).toContain('"item"');
    expect(readFileSync(join(f.caches[0], 'view.bin'), 'utf8')).toBe('cache');
    expect(trash.list()).toEqual([]);
  });

  it('source gone (session moved, caches not yet): entry becomes trashed and restorable', () => {
    const f = fixture();
    const dir = crashed(f, 'moving');
    renameSync(f.dir, join(dir, 'session'));
    const trash = new AppTrash(f.root);
    expect(trash.recover().trashed).toEqual(['mjz0a1b2-00000001']);
    const m = manifestOf(f.root, 'mjz0a1b2-00000001');
    expect(m.state).toBe('trashed');
    expect(m.items.map((i) => i.role)).toEqual(['session']);
    expect(trash.list().map((e) => e.id)).toEqual(['mjz0a1b2-00000001']);
    // The caches never moved and stay where the CLI keeps them.
    expect(existsSync(f.caches[0])).toBe(true);
    rmSync(f.caches[0], { recursive: true });
    rmSync(f.caches[1], { recursive: true });
    expect(trash.restore('mjz0a1b2-00000001')).toMatchObject({ ok: true, scope: { kind: 'folder', path: 'E:\\scratch' } });
    expect(readFileSync(f.logPath, 'utf8')).toContain('"turn"');
  });

  it('verified copy present but source delete unfinished: the leftover source is removed, entry trashed', () => {
    const f = fixture();
    const dir = crashed(f, 'moving');
    cpSync(f.dir, join(dir, 'session'), { recursive: true });
    rmSync(join(f.dir, 'children'), { recursive: true });
    const trash = new AppTrash(f.root);
    expect(trash.recover().trashed).toEqual(['mjz0a1b2-00000001']);
    expect(existsSync(f.dir)).toBe(false);
    expect(readFileSync(join(dir, 'session', 'children', 'a.jsonl'), 'utf8')).toBe('child');
  });

  it('restore interrupted: rolled forward, every directory back, entry removed', () => {
    const f = fixture();
    const dir = crashed(f, 'restoring');
    // Session already back; both caches still in the entry.
    for (const [i, c] of f.caches.entries()) renameSync(c, join(dir, `view-${i + 1}`));
    const trash = new AppTrash(f.root);
    expect(trash.recover().restored).toEqual(['mjz0a1b2-00000001']);
    expect(existsSync(dir)).toBe(false);
    expect(existsSync(f.logPath)).toBe(true);
    for (const c of f.caches) expect(readFileSync(join(c, 'view.bin'), 'utf8')).toBe('cache');
  });
});
