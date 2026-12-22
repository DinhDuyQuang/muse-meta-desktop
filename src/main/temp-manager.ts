import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import type { TempEntry, TempOwner, TempRemote } from '../shared/ipc';

/**
 * The single place where Muse Desktop creates temporary files (TEMP-01).
 * Everything lives under one root (src/main/app-paths.ts `tempRoot()`), one
 * folder per task:
 *
 *   <root>/<task-id>/manifest.json, input/, working/, output/
 *
 * The manifest names the owner, the creating pid, the expiry and, for Docker,
 * the matching folder inside the container (`/tmp/muse-desktop/<task-id>`).
 * `cleanup()` removes released or expired tasks that no live process holds;
 * links are removed as links and never followed. Nothing else in `src/` may
 * call `tmpdir()`/`mkdtemp` or name `/tmp` (tests/unit/temp-invariant.test.ts).
 *
 * No `electron` import, so the unit tests run it in plain Node.
 */

/** Temp folder of a task inside the Docker container: `${CONTAINER_TEMP_ROOT}/<task-id>`. */
export const CONTAINER_TEMP_ROOT = '/tmp/muse-desktop';
export const MANIFEST = 'manifest.json';
export const DEFAULT_TTL_MS = 24 * 60 * 60_000;
export const DEFAULT_CLEANUP_INTERVAL_MS = 60 * 60_000;
const TASK_ID = /^[a-z0-9-]{8,64}$/;
const SUBDIRS = ['input', 'working', 'output'] as const;
export type TempSub = (typeof SUBDIRS)[number];

export interface TempManifest {
  schema_version: 1;
  id: string;
  owner: TempOwner;
  createdAt: string;
  expiresAt: string;
  pid: number;
  releasedAt?: string;
  remote?: TempRemote;
}

export interface TempManagerOptions {
  ttlMs?: number;
  now?: () => number;
  /** Whether a pid is alive (default `process.kill(pid, 0)`). */
  isAlive?: (pid: number) => boolean;
  /** Removes a task's remote folder (Docker), best effort; called for every task cleanup/remove deletes. */
  removeRemote?: (remote: TempRemote) => Promise<unknown> | unknown;
}

export type TempRemoveResult = { ok: true } | { ok: false; reason: 'invalid' | 'notFound' | 'inUse' | 'failed'; error: string };

function alive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    // EPERM: the process exists but belongs to someone else.
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** A file name without separators, `..` or control characters. */
export function safeName(name: string): string {
  const s = String(name ?? '')
    .replace(/[\\/]/g, '_')
    .replace(/[\u0000-\u001f<>:"|?*]/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/^[.\s]+/, '')
    .trim()
    .slice(0, 120);
  return s || 'file';
}

function dirBytes(p: string): number {
  let total = 0;
  let entries: string[] = [];
  try {
    entries = readdirSync(p);
  } catch {
    return 0;
  }
  for (const e of entries) {
    const f = join(p, e);
    try {
      const st = lstatSync(f);
      if (st.isSymbolicLink()) continue;
      total += st.isDirectory() ? dirBytes(f) : st.size;
    } catch {
      /* gone meanwhile */
    }
  }
  return total;
}

export class TempTask {
  readonly id: string;
  readonly dir: string;
  readonly input: string;
  readonly working: string;
  readonly output: string;
  private manifest: TempManifest;
  private readonly save: (m: TempManifest) => void;

  constructor(dir: string, manifest: TempManifest, save: (m: TempManifest) => void) {
    this.id = manifest.id;
    this.dir = dir;
    this.input = join(dir, 'input');
    this.working = join(dir, 'working');
    this.output = join(dir, 'output');
    this.manifest = manifest;
    this.save = save;
  }

  /** Path for `name` (sanitized) inside one of the task's folders. */
  file(name: string, sub: TempSub = 'input'): string {
    const where = SUBDIRS.includes(sub) ? sub : 'input';
    return join(this.dir, where, safeName(name));
  }

  /** The owner is done with it: the next cleanup (or `remove`) may delete it. */
  release(): void {
    if (this.manifest.releasedAt) return;
    this.manifest = { ...this.manifest, releasedAt: new Date().toISOString() };
    this.save(this.manifest);
  }

  /** Records the matching folder inside a container, so a later cleanup removes it there too. */
  setRemote(remote: TempRemote): void {
    this.manifest = { ...this.manifest, remote };
    this.save(this.manifest);
  }

  get released(): boolean {
    return !!this.manifest.releasedAt;
  }
}

export class TempFileManager {
  readonly root: string;
  private readonly ttlMs: number;
  private readonly now: () => number;
  private readonly isAlive: (pid: number) => boolean;
  private readonly removeRemote?: TempManagerOptions['removeRemote'];

  constructor(root: string, opts: TempManagerOptions = {}) {
    this.root = root;
    this.ttlMs = opts.ttlMs ?? DEFAULT_TTL_MS;
    this.now = opts.now ?? Date.now;
    this.isAlive = opts.isAlive ?? alive;
    this.removeRemote = opts.removeRemote;
  }

  createTask(owner: TempOwner, ttlMs?: number): TempTask {
    mkdirSync(this.root, { recursive: true });
    const t = this.now();
    const id = `${t.toString(36)}-${randomUUID().slice(0, 8)}`;
    const dir = join(this.root, id);
    mkdirSync(dir);
    for (const s of SUBDIRS) mkdirSync(join(dir, s));
    const manifest: TempManifest = {
      schema_version: 1,
      id,
      owner: { kind: String(owner?.kind || 'unknown'), ...(owner?.sessionId ? { sessionId: owner.sessionId } : {}), ...(owner?.label ? { label: String(owner.label).slice(0, 120) } : {}) },
      createdAt: new Date(t).toISOString(),
      expiresAt: new Date(t + Math.max(0, ttlMs ?? this.ttlMs)).toISOString(),
      pid: process.pid,
    };
    const save = (m: TempManifest) => this.writeManifest(dir, m);
    save(manifest);
    return new TempTask(dir, manifest, save);
  }

  list(): TempEntry[] {
    return this.taskIds()
      .map((id) => this.entry(id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  private entry(id: string, m: TempManifest | null = this.readManifest(join(this.root, id))): TempEntry {
    const dir = join(this.root, id);
    const created = m?.createdAt ?? this.mtimeIso(dir);
    return {
      id,
      owner: m?.owner ?? { kind: 'unknown' },
      createdAt: created,
      expiresAt: m?.expiresAt ?? new Date(Date.parse(created) + this.ttlMs).toISOString(),
      releasedAt: m?.releasedAt ?? null,
      bytes: dirBytes(dir),
      inUse: this.inUse(dir, m),
      ...(m?.remote ? { remote: m.remote } : {}),
    };
  }

  /** Deletes one task unless it is in use. */
  remove(id: unknown): TempRemoveResult {
    if (typeof id !== 'string' || !TASK_ID.test(id)) return { ok: false, reason: 'invalid', error: 'Mã tác vụ tạm không hợp lệ.' };
    const dir = join(this.root, id);
    let st;
    try {
      st = lstatSync(dir);
    } catch {
      return { ok: false, reason: 'notFound', error: 'Không còn thư mục tạm này.' };
    }
    if (st.isSymbolicLink()) return this.unlinkLink(dir);
    if (!st.isDirectory() || !this.inside(dir)) return { ok: false, reason: 'invalid', error: 'Thư mục tạm không nằm trong thư mục gốc.' };
    const m = this.readManifest(dir);
    if (this.inUse(dir, m)) return { ok: false, reason: 'inUse', error: 'Tác vụ tạm đang được dùng.' };
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 2 });
    } catch (e) {
      return { ok: false, reason: 'failed', error: e instanceof Error ? e.message : String(e) };
    }
    if (m?.remote) this.dropRemote(m.remote);
    return { ok: true };
  }

  /** Removes released or expired tasks (all with `all`) that are not in use; returns what it removed. */
  cleanup(opts: { now?: number; all?: boolean } = {}): TempEntry[] {
    const now = opts.now ?? this.now();
    const removed: TempEntry[] = [];
    let names: string[] = [];
    try {
      names = readdirSync(this.root);
    } catch {
      return removed;
    }
    for (const name of names) {
      const p = join(this.root, name);
      let st;
      try {
        st = lstatSync(p);
      } catch {
        continue;
      }
      // A link (or junction) directly in the root is never followed.
      if (st.isSymbolicLink()) {
        this.unlinkLink(p);
        continue;
      }
      if (!st.isDirectory() || !TASK_ID.test(name)) continue;
      const m = this.readManifest(p);
      const expires = m ? Date.parse(m.expiresAt) : st.mtimeMs + this.ttlMs;
      const due = opts.all || !!m?.releasedAt || !Number.isFinite(expires) || expires <= now;
      if (!due) continue;
      const entry = { ...this.entry(name, m), inUse: false };
      if (this.remove(name).ok) removed.push(entry);
    }
    return removed;
  }

  /** Runs `cleanup()` every `intervalMs` (timer does not keep the process alive). Returns a stop function. */
  startSchedule(intervalMs = DEFAULT_CLEANUP_INTERVAL_MS): () => void {
    const timer = setInterval(() => {
      try {
        this.cleanup();
      } catch {
        /* next round */
      }
    }, intervalMs);
    timer.unref?.();
    return () => clearInterval(timer);
  }

  private taskIds(): string[] {
    let names: string[] = [];
    try {
      names = readdirSync(this.root);
    } catch {
      return [];
    }
    return names.filter((n) => {
      if (!TASK_ID.test(n)) return false;
      try {
        const st = lstatSync(join(this.root, n));
        return st.isDirectory() && !st.isSymbolicLink();
      } catch {
        return false;
      }
    });
  }

  /** Realpath of `p` is inside realpath(root). */
  private inside(p: string): boolean {
    try {
      const rel = relative(realpathSync(this.root), realpathSync(p));
      return !!rel && !rel.startsWith('..') && !isAbsolute(rel);
    } catch {
      return false;
    }
  }

  private unlinkLink(p: string): TempRemoveResult {
    try {
      unlinkSync(p);
    } catch {
      try {
        // A directory symlink/junction on Windows: rmdir removes the link, never the target.
        rmdirSync(p);
      } catch (e) {
        return { ok: false, reason: 'failed', error: e instanceof Error ? e.message : String(e) };
      }
    }
    return { ok: true };
  }

  private inUse(dir: string, m: TempManifest | null): boolean {
    if (m && !m.releasedAt && this.isAlive(m.pid)) return true;
    // A file still open inside the folder makes the rename fail on Windows.
    const probe = `${dir}.probe`;
    try {
      renameSync(dir, probe);
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      return code === 'EBUSY' || code === 'EPERM' || code === 'EACCES';
    }
    try {
      renameSync(probe, dir);
    } catch {
      /* leave it; the next cleanup sees an invalid name and skips it */
    }
    return false;
  }

  private readManifest(dir: string): TempManifest | null {
    try {
      const m = JSON.parse(readFileSync(join(dir, MANIFEST), 'utf8')) as TempManifest;
      if (m?.schema_version !== 1 || typeof m.id !== 'string' || typeof m.expiresAt !== 'string') return null;
      return m;
    } catch {
      return null;
    }
  }

  private writeManifest(dir: string, m: TempManifest): void {
    const part = join(dir, `${MANIFEST}.part`);
    writeFileSync(part, JSON.stringify(m, null, 2), 'utf8');
    renameSync(part, join(dir, MANIFEST));
  }

  private mtimeIso(p: string): string {
    try {
      return lstatSync(p).mtime.toISOString();
    } catch {
      return new Date(this.now()).toISOString();
    }
  }

  private dropRemote(remote: TempRemote): void {
    if (!this.removeRemote) return;
    if (remote?.runtime !== 'docker' || typeof remote.path !== 'string' || !remote.path.startsWith(`${CONTAINER_TEMP_ROOT}/`) || !/^[A-Za-z0-9/_.-]+$/.test(remote.path) || remote.path.includes('..')) return;
    try {
      void Promise.resolve(this.removeRemote(remote)).catch(() => undefined);
    } catch {
      /* best effort */
    }
  }
}
