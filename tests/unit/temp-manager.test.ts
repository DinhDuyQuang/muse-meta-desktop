import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CONTAINER_TEMP_ROOT, MANIFEST, safeName, TempFileManager } from '../../src/main/temp-manager';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'muse-temp-test-'));
  dirs.push(d);
  return d;
};
const HOUR = 60 * 60_000;

describe('TempFileManager', () => {
  it('creates <root>/<id>/{manifest.json,input,working,output} with a manifest', () => {
    const root = join(tmp(), 'temp');
    const t0 = Date.parse('2026-12-23T10:00:00Z');
    const m = new TempFileManager(root, { now: () => t0, ttlMs: HOUR });
    const task = m.createTask({ kind: 'voice', sessionId: 's1', label: 'ghi âm' });
    expect(task.id).toMatch(/^[a-z0-9-]{8,64}$/);
    expect(task.dir).toBe(join(root, task.id));
    expect(readdirSync(task.dir).sort()).toEqual(['input', MANIFEST, 'output', 'working'].sort());
    const manifest = JSON.parse(readFileSync(join(task.dir, MANIFEST), 'utf8'));
    expect(manifest).toEqual({
      schema_version: 1,
      id: task.id,
      owner: { kind: 'voice', sessionId: 's1', label: 'ghi âm' },
      createdAt: '2026-12-23T10:00:00.000Z',
      expiresAt: '2026-12-23T11:00:00.000Z',
      pid: process.pid,
    });
    expect(task.file('a.wav')).toBe(join(task.dir, 'input', 'a.wav'));
    expect(task.file('b.json', 'output')).toBe(join(task.dir, 'output', 'b.json'));
    task.setRemote({ runtime: 'docker', container: 'muse-cli', path: `${CONTAINER_TEMP_ROOT}/${task.id}` });
    task.release();
    const after = JSON.parse(readFileSync(join(task.dir, MANIFEST), 'utf8'));
    expect(after.remote).toEqual({ runtime: 'docker', container: 'muse-cli', path: `${CONTAINER_TEMP_ROOT}/${task.id}` });
    expect(typeof after.releasedAt).toBe('string');
    const [row] = m.list();
    expect(row).toMatchObject({ id: task.id, owner: { kind: 'voice' }, inUse: false, remote: { container: 'muse-cli' } });
  });

  it('removes expired tasks of dead processes only after the TTL', () => {
    const root = tmp();
    const t0 = Date.parse('2026-12-23T10:00:00Z');
    const m = new TempFileManager(root, { now: () => t0, ttlMs: HOUR, isAlive: () => false });
    const task = m.createTask({ kind: 'skill-download' });
    writeFileSync(task.file('x.tar.gz', 'working'), 'data');
    expect(m.cleanup({ now: t0 + HOUR - 1 })).toEqual([]);
    expect(existsSync(task.dir)).toBe(true);
    const removed = m.cleanup({ now: t0 + HOUR + 1 });
    expect(removed.map((r) => r.id)).toEqual([task.id]);
    expect(existsSync(task.dir)).toBe(false);
  });

  it('a per-task TTL overrides the default', () => {
    const root = tmp();
    const t0 = 1_000_000;
    const m = new TempFileManager(root, { now: () => t0, ttlMs: 24 * HOUR, isAlive: () => false });
    const task = m.createTask({ kind: 'skill-download' }, 25 * 60_000);
    expect(m.cleanup({ now: t0 + 26 * 60_000 }).map((r) => r.id)).toEqual([task.id]);
  });

  it('released tasks are removed by the next cleanup, before their TTL', () => {
    const root = tmp();
    const m = new TempFileManager(root);
    const keep = m.createTask({ kind: 'export' });
    const done = m.createTask({ kind: 'voice' });
    done.release();
    expect(m.cleanup().map((r) => r.id)).toEqual([done.id]);
    expect(existsSync(keep.dir)).toBe(true);
  });

  it('keeps a task whose pid is alive and that is not released, even when expired or asked for all', () => {
    const root = tmp();
    const t0 = Date.now();
    const m = new TempFileManager(root, { now: () => t0, ttlMs: 1000 });
    const task = m.createTask({ kind: 'voice' });
    expect(m.list()[0].inUse).toBe(true);
    expect(m.cleanup({ now: t0 + 10 * HOUR, all: true })).toEqual([]);
    expect(m.remove(task.id)).toMatchObject({ ok: false, reason: 'inUse' });
    expect(existsSync(task.dir)).toBe(true);
    task.release();
    expect(m.remove(task.id)).toEqual({ ok: true });
    expect(existsSync(task.dir)).toBe(false);
  });

  it('refuses traversal names and foreign ids; file names cannot leave the task', () => {
    const root = join(tmp(), 'temp');
    const outside = join(dirname(root), 'outside');
    mkdirSync(outside);
    const m = new TempFileManager(root);
    const task = m.createTask({ kind: 'voice' });
    for (const bad of ['..', '../outside', '..\\outside', 'ABC', 'short', '', 42, null, `${task.id}/../..`]) {
      expect(m.remove(bad as unknown as string)).toMatchObject({ ok: false, reason: 'invalid' });
    }
    expect(m.remove('aaaaaaaa-bbbb')).toMatchObject({ ok: false, reason: 'notFound' });
    expect(existsSync(outside)).toBe(true);
    for (const name of ['../../evil.txt', '..\\..\\evil.txt', '/etc/passwd', 'C:\\x\\y.txt', '....', '']) {
      const f = task.file(name);
      expect(dirname(f)).toBe(task.input);
    }
    expect(safeName('../a/b.txt')).toBe('_a_b.txt');
  });

  it('a link inside a task pointing outside is removed as a link; its target survives', () => {
    const base = tmp();
    const root = join(base, 'temp');
    const target = join(base, 'precious');
    mkdirSync(target);
    writeFileSync(join(target, 'keep.txt'), 'keep');
    const m = new TempFileManager(root, { isAlive: () => false });
    const task = m.createTask({ kind: 'docker-copy' });
    symlinkSync(target, join(task.working, 'link'), 'junction');
    task.release();
    expect(m.cleanup().map((r) => r.id)).toEqual([task.id]);
    expect(existsSync(task.dir)).toBe(false);
    expect(readFileSync(join(target, 'keep.txt'), 'utf8')).toBe('keep');
  });

  it('a link placed directly in the root (even with a task-like name) is unlinked, never followed', () => {
    const base = tmp();
    const root = join(base, 'temp');
    const target = join(base, 'precious');
    mkdirSync(target);
    writeFileSync(join(target, 'keep.txt'), 'keep');
    const m = new TempFileManager(root);
    m.createTask({ kind: 'voice' }).release();
    symlinkSync(target, join(root, 'aaaaaaaa-link'), 'junction');
    expect(m.list().map((r) => r.id)).not.toContain('aaaaaaaa-link');
    expect(m.remove('aaaaaaaa-link')).toEqual({ ok: true });
    symlinkSync(target, join(root, 'bbbbbbbb-link'), 'junction');
    m.cleanup({ all: true });
    expect(readdirSync(root)).toEqual([]);
    expect(readFileSync(join(target, 'keep.txt'), 'utf8')).toBe('keep');
  });

  it('asks to remove the container folder of every removed task that has one', async () => {
    const root = tmp();
    const calls: string[] = [];
    const m = new TempFileManager(root, { isAlive: () => false, removeRemote: (r) => void calls.push(r.path) });
    const a = m.createTask({ kind: 'export' });
    a.setRemote({ runtime: 'docker', container: 'muse-cli', path: `${CONTAINER_TEMP_ROOT}/${a.id}` });
    const b = m.createTask({ kind: 'export' });
    b.setRemote({ runtime: 'docker', container: 'muse-cli', path: '/etc' });
    m.cleanup({ all: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(calls).toEqual([`${CONTAINER_TEMP_ROOT}/${a.id}`]);
  });
});
