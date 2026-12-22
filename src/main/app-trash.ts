import { randomUUID } from 'node:crypto';
import { cpSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { TrashEntry, TrashRequest, TrashRestoreResult, TrashResult, TrashScope } from '../shared/ipc';
import { UUID_RE } from '../shared/uuid';

/**
 * Muse Desktop's own Trash (STORE-01).
 *
 * Muse Code CLI has no delete/archive command. A stored session is one
 * directory, `<museHome>\sessions\YYYY\MM\DD\<id>\` (log, locks, subagent
 * children), plus derived view caches `<museHome>\sessions\.msp-view-*\<id>\`.
 * Once the directory is gone the CLI answers `sessionNotFound` and drops the
 * session from `session/list` after a host restart (verified on an isolated
 * muse home).
 *
 * "Delete" moves those directories into `<data>/trash/<entry-id>/` with a
 * `manifest.json` (deletedAt, expiresAt = deletedAt + 7 days, scope, original
 * paths). Restore moves them back to the same paths; entries past their expiry
 * are purged at startup and every 6 hours, except sessions the host has loaded.
 *
 * Guards kept from the Recycle Bin version:
 *  - the path must be exactly the directory the CLI reported for that id
 *    (`dirname(Session.path)`), inside the CLI's sessions root;
 *  - a rename probe detects a session held open by another muse process.
 *
 * Moves: same volume → rename; `EXDEV` → copy to `<dst>.partial`, verify (file
 * list and bytes per file), rename to `<dst>`, then delete the source. So a
 * final `<dst>` always is a complete copy, which `recover()` relies on after a
 * restart in the middle of a move. Links are never followed when purging.
 *
 * No `electron` import, so the unit tests run it in plain Node.
 */

export const TRASH_TTL_MS = 7 * 24 * 60 * 60_000;
export const PURGE_INTERVAL_MS = 6 * 60 * 60_000;
export const MANIFEST = 'manifest.json';
const ENTRY_ID = /^[a-z0-9]{6,12}-[0-9a-f]{8}$/;
const STORED = /^(session|view-\d{1,3})$/;
const PROBE_ATTEMPTS = 20;
const PROBE_DELAY_MS = 400;
/** Error codes Windows gives for a rename of a directory with open handles. */
const BUSY = new Set(['EBUSY', 'EPERM', 'EACCES']);
const MAX_TITLE = 200;

export interface TrashItem {
  role: 'session' | 'view-cache';
  /** Absolute path the directory came from (and goes back to). */
  original: string;
  /** Name inside the entry folder. */
  stored: string;
}

export interface TrashManifest {
  schema_version: 1;
  id: string;
  kind: 'session';
  sessionId: string;
  title: string;
  scope: TrashScope;
  workspaceRoot: string;
  deletedAt: string;
  expiresAt: string;
  /** `moving` while directories go in, `restoring` while they go back; `recover()` finishes both. */
  state: 'moving' | 'trashed' | 'restoring';
  items: TrashItem[];
}

export interface AppTrashOptions {
  now?: () => number;
  /** Directory rename (tests inject `EXDEV`). */
  rename?: (from: string, to: string) => void;
  /** Recursive directory copy used when a rename crosses volumes. */
  cp?: (from: string, to: string) => void;
  /** Recursive delete of a moved directory's source (tests inject a failure). */
  rm?: (p: string) => void;
  sleep?: (ms: number) => Promise<void>;
  /** A chat was deleted for good (purge, empty, 7-day purge): e.g. drop its Library references. Errors are ignored. */
  onPurged?: (sessionId: string) => void;
}

/**
 * A cross-volume move whose complete, verified copy is in place at `<dst>`
 * but whose source could not be deleted (or only partly). Never a reason to
 * delete the copy: it is the only complete one.
 */
class SourceLeftError extends Error {
  constructor(readonly src: string, cause: unknown) {
    super(`Đã chép xong nhưng chưa xoá hết thư mục gốc: ${errText(cause)}`);
  }
}

export type TrashOpResult = { ok: true } | { ok: false; reason: 'invalid' | 'notFound' | 'inUse' | 'failed'; error: string };

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const code = (e: unknown) => (e as NodeJS.ErrnoException)?.code;

function exists(p: string): boolean {
  try {
    lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

/** Comparable form of a folder path: no `\\?\` prefix, resolved, no trailing separator, case-folded on Windows. */
function pathKey(p: string | undefined): string {
  if (!p) return '';
  const s = resolve(p.replace(/^\\\\\?\\/, '')).replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? s.toLowerCase() : s;
}

/** Where a session belongs, from its workspace: the general chat folder, a pinned project, or another folder. */
export function trashScope(workspaceRoot: string | undefined, pinned: string[], generalDir: string): TrashScope {
  const key = pathKey(workspaceRoot);
  if (!key || key === pathKey(generalDir)) return { kind: 'general' };
  const hit = pinned.find((p) => pathKey(p) === key);
  return hit ? { kind: 'project', path: hit } : { kind: 'folder', path: workspaceRoot! };
}

/** Relative path → size of every file under `dir` (links recorded as -1, never followed). */
function tree(dir: string, base = dir, out = new Map<string, number>()): Map<string, number> {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = lstatSync(p);
    const rel = relative(base, p);
    if (st.isSymbolicLink()) out.set(rel, -1);
    else if (st.isDirectory()) {
      out.set(rel + sep, 0);
      tree(p, base, out);
    } else out.set(rel, st.size);
  }
  return out;
}

function sameTree(a: string, b: string): boolean {
  const x = tree(a);
  const y = tree(b);
  if (x.size !== y.size) return false;
  for (const [k, v] of x) if (y.get(k) !== v) return false;
  return true;
}

function dirBytes(p: string): number {
  let total = 0;
  try {
    for (const v of tree(p).values()) if (v > 0) total += v;
  } catch {
    /* gone meanwhile */
  }
  return total;
}

function rmTree(p: string): void {
  rmSync(p, { recursive: true, force: true, maxRetries: 2 });
}

/** `p` lies strictly inside `root`. */
function under(root: string, p: string): boolean {
  const rel = relative(root, p);
  return !!rel && !rel.startsWith('..') && !isAbsolute(rel);
}

/** The nearest ancestor of `p` named `sessions` (the CLI's sessions root), or ''. */
function sessionsRootOf(p: string): string {
  for (let d = dirname(p); d !== dirname(d); d = dirname(d)) if (basename(d).toLowerCase() === 'sessions') return d;
  return '';
}

export class AppTrash {
  readonly root: string;
  private readonly now: () => number;
  private readonly rename: (from: string, to: string) => void;
  private readonly cp: (from: string, to: string) => void;
  private readonly rm: (p: string) => void;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly onPurged?: (sessionId: string) => void;

  constructor(root: string, opts: AppTrashOptions = {}) {
    this.root = root;
    this.onPurged = opts.onPurged;
    this.now = opts.now ?? Date.now;
    this.rename = opts.rename ?? renameSync;
    this.cp = opts.cp ?? ((from, to) => cpSync(from, to, { recursive: true, errorOnExist: true, force: false, verbatimSymlinks: true }));
    this.rm = opts.rm ?? rmTree;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  /** Moves a session's directory and its view caches into a new entry. */
  async moveToTrash(req: TrashRequest, museHome: string | undefined, scope: TrashScope): Promise<TrashResult> {
    if (!museHome) return { ok: false, reason: 'failed', error: 'Muse CLI chưa sẵn sàng.' };
    const id = String(req?.sessionId || '');
    if (!UUID_RE.test(id) || typeof req.logPath !== 'string' || !req.logPath) return { ok: false, reason: 'invalid', error: 'Session không hợp lệ.' };

    const sessions = resolve(museHome, 'sessions');
    const dir = resolve(dirname(req.logPath));
    const rel = relative(sessions, dir);
    const inside = rel && !rel.startsWith('..') && !rel.includes(`..${sep}`) && !isAbsolute(rel);
    if (!inside || basename(dir).toLowerCase() !== id.toLowerCase() || basename(req.logPath) !== 'session.jsonl') {
      return { ok: false, reason: 'invalid', error: 'Đường dẫn session không nằm trong thư mục session của Muse CLI.' };
    }
    let st;
    try {
      st = lstatSync(dir);
    } catch {
      return { ok: false, reason: 'notFound', error: 'Session không còn trên đĩa.' };
    }
    if (!st.isDirectory() || st.isSymbolicLink()) return { ok: false, reason: 'invalid', error: 'Đường dẫn session không phải thư mục.' };

    // In-use probe: Windows refuses to rename a directory with open handles.
    // A freshly started `muse serve` briefly opens every session directory
    // (startup maintenance), so retry for a few seconds before concluding that
    // another muse process really holds this session.
    const probe = `${dir}.muse-desktop-probe`;
    let renamed = false;
    for (let attempt = 0; attempt < PROBE_ATTEMPTS && !renamed; attempt++) {
      try {
        this.rename(dir, probe);
        renamed = true;
      } catch (e) {
        if (!BUSY.has(code(e) ?? '')) return { ok: false, reason: 'failed', error: errText(e) };
        await this.sleep(PROBE_DELAY_MS);
      }
    }
    if (!renamed) return { ok: false, reason: 'inUse', error: 'Session đang được một tiến trình Muse khác mở (ví dụ terminal). Hãy đóng nó trước.' };
    try {
      this.rename(probe, dir);
    } catch (e) {
      return { ok: false, reason: 'failed', error: `Không khôi phục được tên thư mục sau khi kiểm tra: ${errText(e)}` };
    }

    const items: TrashItem[] = [{ role: 'session', original: dir, stored: 'session' }];
    try {
      for (const name of readdirSync(sessions)) {
        if (!name.startsWith('.msp-view-')) continue;
        const cache = join(sessions, name, id);
        try {
          const cs = lstatSync(cache);
          if (cs.isDirectory() && !cs.isSymbolicLink()) items.push({ role: 'view-cache', original: cache, stored: `view-${items.length}` });
        } catch {
          /* no cache for this session */
        }
      }
    } catch {
      /* the view caches are derived data */
    }

    const t = this.now();
    const entryId = `${t.toString(36)}-${randomUUID().slice(0, 8)}`;
    const entry = join(this.root, entryId);
    const manifest: TrashManifest = {
      schema_version: 1,
      id: entryId,
      kind: 'session',
      sessionId: id,
      title: String(req.title ?? '').slice(0, MAX_TITLE),
      scope,
      workspaceRoot: typeof req.workspaceRoot === 'string' ? req.workspaceRoot.slice(0, 1000) : '',
      deletedAt: new Date(t).toISOString(),
      expiresAt: new Date(t + TRASH_TTL_MS).toISOString(),
      state: 'moving',
      items,
    };
    try {
      mkdirSync(entry, { recursive: true });
      this.writeManifest(entry, manifest);
    } catch (e) {
      rmTree(entry);
      return { ok: false, reason: 'failed', error: errText(e) };
    }
    // The probe passed, but a host that just started (or a session/read of an
    // open tab) can open the folder again before the real move: retry the same way.
    const target = join(entry, 'session');
    for (let attempt = 1; ; attempt++) {
      try {
        this.move(dir, target);
        break;
      } catch (e) {
        if (e instanceof SourceLeftError) {
          // The complete copy is in the entry: never roll back from here.
          if (await this.finishSourceDelete(dir)) break;
          // The manifest stays `moving`, so the next start's recover() removes the rest of the source and marks it trashed.
          return { ok: false, reason: 'failed', error: 'Đã chép session vào Thùng rác nhưng chưa xoá hết thư mục gốc (có file đang được mở). Muse Desktop sẽ hoàn tất ở lần khởi động sau.' };
        }
        const busy = BUSY.has(code(e) ?? '') && exists(dir) && !exists(target);
        if (busy && attempt < PROBE_ATTEMPTS) {
          await this.sleep(PROBE_DELAY_MS);
          continue;
        }
        rmTree(entry);
        if (busy) return { ok: false, reason: 'inUse', error: 'Session đang được một tiến trình Muse khác mở (ví dụ terminal). Hãy đóng nó trước.' };
        return { ok: false, reason: 'failed', error: errText(e) };
      }
    }
    // View caches: best effort (the CLI rebuilds them if ever needed).
    const kept: TrashItem[] = [items[0]];
    for (const it of items.slice(1)) {
      try {
        this.move(it.original, join(entry, it.stored));
        kept.push(it);
      } catch (e) {
        if (e instanceof SourceLeftError && (await this.finishSourceDelete(it.original))) kept.push(it);
        // Derived data whose source stays: the copy is dropped so a later restore is not refused for it.
        else if (e instanceof SourceLeftError) rmTree(join(entry, it.stored));
        else rmTree(`${join(entry, it.stored)}.partial`);
      }
    }
    this.writeManifest(entry, { ...manifest, items: kept, state: 'trashed' });
    return { ok: true, id: entryId };
  }

  /** Trashed entries, newest first (entries still moving and unreadable folders are left out). */
  list(): TrashEntry[] {
    const out: TrashEntry[] = [];
    for (const id of this.entryIds()) {
      const m = this.readManifest(join(this.root, id));
      if (!m || m.state !== 'trashed') continue;
      out.push({ id, sessionId: m.sessionId, title: m.title, scope: m.scope, deletedAt: m.deletedAt, expiresAt: m.expiresAt, bytes: dirBytes(join(this.root, id)) });
    }
    return out.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  }

  /** Moves an entry's directories back to where they were; refused when something is there again. */
  restore(id: unknown, museHome?: string): TrashRestoreResult {
    const found = this.open(id, museHome);
    if ('error' in found) return { ok: false, reason: found.reason, error: found.error };
    const { dir, m } = found;
    if (m.state !== 'trashed') return { ok: false, reason: 'failed', error: 'Mục này đang được xử lý.' };
    const session = m.items.find((i) => i.role === 'session')!;
    if (!exists(join(dir, session.stored))) return { ok: false, reason: 'failed', error: 'Thùng rác thiếu thư mục của session này.' };
    if (m.items.some((i) => exists(i.original))) return { ok: false, reason: 'exists', error: 'Vị trí gốc của session đã có thư mục khác; Desktop không ghi đè.' };
    this.writeManifest(dir, { ...m, state: 'restoring' });
    for (const it of [session, ...m.items.filter((i) => i !== session)]) {
      try {
        mkdirSync(dirname(it.original), { recursive: true });
        this.move(join(dir, it.stored), it.original);
      } catch (e) {
        // A complete copy is back at the original path; what is left in the entry goes with it below.
        if (e instanceof SourceLeftError) continue;
        if (it.role === 'session') {
          rmTree(`${it.original}.partial`);
          this.writeManifest(dir, { ...m, state: 'trashed' });
          return { ok: false, reason: 'failed', error: errText(e) };
        }
        // A view cache that cannot go back is derived data: dropped with the entry.
      }
    }
    try {
      rmTree(dir);
    } catch {
      /* the manifest says `restoring`: recover() removes the entry at the next start */
    }
    return { ok: true, sessionId: m.sessionId, scope: m.scope };
  }

  /** Deletes one entry for good (refused while its session is loaded on the host). */
  purge(id: unknown, isActive: (sessionId: string) => boolean = () => false): TrashOpResult {
    if (typeof id !== 'string' || !ENTRY_ID.test(id)) return { ok: false, reason: 'invalid', error: 'Mã mục Thùng rác không hợp lệ.' };
    const dir = join(this.root, id);
    let st;
    try {
      st = lstatSync(dir);
    } catch {
      return { ok: false, reason: 'notFound', error: 'Mục này không còn trong Thùng rác.' };
    }
    if (st.isSymbolicLink()) return this.unlinkLink(dir);
    if (!st.isDirectory() || !this.inside(dir)) return { ok: false, reason: 'invalid', error: 'Mục không nằm trong thư mục Thùng rác.' };
    const m = this.readManifest(dir);
    if (m && isActive(m.sessionId)) return { ok: false, reason: 'inUse', error: 'Session đang được Muse CLI nạp.' };
    try {
      rmTree(dir);
    } catch (e) {
      return { ok: false, reason: 'failed', error: errText(e) };
    }
    if (m?.sessionId) {
      try {
        this.onPurged?.(m.sessionId);
      } catch {
        /* the chat is gone either way */
      }
    }
    return { ok: true };
  }

  /** Deletes every trashed entry whose session is not loaded; returns the removed ids and how many were kept. */
  empty(isActive: (sessionId: string) => boolean = () => false): { removed: string[]; skipped: number } {
    const removed: string[] = [];
    let skipped = 0;
    for (const e of this.list()) {
      if (this.purge(e.id, isActive).ok) removed.push(e.id);
      else skipped++;
    }
    return { removed, skipped };
  }

  /** Deletes trashed entries whose expiry has passed, except sessions the host has loaded. */
  purgeExpired(now: number = this.now(), isActive: (sessionId: string) => boolean = () => false): string[] {
    const removed: string[] = [];
    for (const e of this.list()) {
      const due = Date.parse(e.expiresAt);
      if (!Number.isFinite(due) || due > now || isActive(e.sessionId)) continue;
      if (this.purge(e.id, isActive).ok) removed.push(e.id);
    }
    return removed;
  }

  /**
   * Finishes what a restart interrupted. A `moving` entry whose session
   * directory never arrived is undone (the source is still in place); one whose
   * session directory arrived becomes `trashed`. A `restoring` entry is rolled
   * forward (every directory goes back), then removed.
   */
  recover(museHome?: string): { trashed: string[]; undone: string[]; restored: string[] } {
    const out = { trashed: [] as string[], undone: [] as string[], restored: [] as string[] };
    for (const id of this.entryIds()) {
      const dir = join(this.root, id);
      const m = this.readManifest(dir);
      if (!m || m.state === 'trashed' || !this.sane(m, museHome)) continue;
      try {
        if (m.state === 'moving') {
          const arrived = m.items.filter((it) => {
            const stored = join(dir, it.stored);
            if (exists(stored)) {
              // A final copy is complete; what is left at the source is a delete that did not finish.
              if (exists(it.original)) this.rm(it.original);
              return true;
            }
            rmTree(`${stored}.partial`);
            return false;
          });
          if (arrived.some((it) => it.role === 'session')) {
            this.writeManifest(dir, { ...m, items: arrived, state: 'trashed' });
            out.trashed.push(id);
          } else {
            for (const it of arrived) if (!exists(it.original)) this.moveBack(join(dir, it.stored), it.original);
            rmTree(dir);
            out.undone.push(id);
          }
        } else {
          for (const it of m.items) {
            const stored = join(dir, it.stored);
            if (exists(it.original)) continue;
            rmTree(`${it.original}.partial`);
            if (exists(stored)) {
              mkdirSync(dirname(it.original), { recursive: true });
              this.moveBack(stored, it.original);
            }
          }
          rmTree(dir);
          out.restored.push(id);
        }
      } catch {
        /* left as it is; the next start tries again */
      }
    }
    return out;
  }

  /** Runs `purgeExpired()` every `intervalMs` (timer does not keep the process alive). Returns a stop function. */
  startSchedule(isActive: (sessionId: string) => boolean, onPurged?: (ids: string[]) => void, intervalMs = PURGE_INTERVAL_MS): () => void {
    const timer = setInterval(() => {
      try {
        const ids = this.purgeExpired(this.now(), isActive);
        if (ids.length) onPurged?.(ids);
      } catch {
        /* next round */
      }
    }, intervalMs);
    timer.unref?.();
    return () => clearInterval(timer);
  }

  /** Same volume: rename. Across volumes: copy to `<dst>.partial`, verify, rename to `<dst>`, delete the source. */
  private move(src: string, dst: string): void {
    try {
      this.rename(src, dst);
      return;
    } catch (e) {
      if (code(e) !== 'EXDEV') throw e;
    }
    const part = `${dst}.partial`;
    rmTree(part);
    try {
      this.cp(src, part);
      if (!sameTree(src, part)) throw new Error('Bản sao không khớp với thư mục gốc (số file hoặc dung lượng khác).');
    } catch (e) {
      rmTree(part);
      throw e;
    }
    renameSync(part, dst);
    try {
      this.rm(src);
    } catch (e) {
      throw new SourceLeftError(src, e);
    }
  }

  /** `move()` for a way back: a complete copy at `dst` with a leftover source counts as moved (the entry goes anyway). */
  private moveBack(src: string, dst: string): void {
    try {
      this.move(src, dst);
    } catch (e) {
      if (!(e instanceof SourceLeftError)) throw e;
    }
  }

  /** Retries deleting what is left of a source whose copy is complete (files a fresh host or a re-read opened). */
  private async finishSourceDelete(src: string): Promise<boolean> {
    for (let attempt = 0; attempt < PROBE_ATTEMPTS; attempt++) {
      try {
        this.rm(src);
        if (!exists(src)) return true;
      } catch {
        /* still busy */
      }
      await this.sleep(PROBE_DELAY_MS);
    }
    return !exists(src);
  }

  private open(id: unknown, museHome?: string): { dir: string; m: TrashManifest } | { reason: 'invalid' | 'notFound'; error: string } {
    if (typeof id !== 'string' || !ENTRY_ID.test(id)) return { reason: 'invalid', error: 'Mã mục Thùng rác không hợp lệ.' };
    const dir = join(this.root, id);
    try {
      const st = lstatSync(dir);
      if (!st.isDirectory() || st.isSymbolicLink() || !this.inside(dir)) return { reason: 'invalid', error: 'Mục không nằm trong thư mục Thùng rác.' };
    } catch {
      return { reason: 'notFound', error: 'Mục này không còn trong Thùng rác.' };
    }
    const m = this.readManifest(dir);
    if (!m) return { reason: 'notFound', error: 'Mục này không còn trong Thùng rác.' };
    if (!this.sane(m, museHome)) return { reason: 'invalid', error: 'Manifest của mục Thùng rác không hợp lệ.' };
    return { dir, m };
  }

  /**
   * Original paths only ever point at a session folder or a view cache of that
   * session, inside the CLI's sessions root: `<museHome>\sessions` when the host
   * has reported it, else the `sessions` folder above the session item (which
   * every item must then share).
   */
  private sane(m: TrashManifest, museHome?: string): boolean {
    if (!UUID_RE.test(m.sessionId) || !Array.isArray(m.items)) return false;
    const id = m.sessionId.toLowerCase();
    let sessions = 0;
    for (const it of m.items) {
      if (!it || typeof it.original !== 'string' || !isAbsolute(it.original) || typeof it.stored !== 'string' || !STORED.test(it.stored)) return false;
      if (basename(it.original).toLowerCase() !== id) return false;
      if (it.role === 'session') sessions++;
      else if (it.role !== 'view-cache' || !basename(dirname(it.original)).startsWith('.msp-view-')) return false;
    }
    if (sessions !== 1) return false;
    const session = m.items.find((i) => i.role === 'session')!;
    const root = museHome ? resolve(museHome, 'sessions') : sessionsRootOf(resolve(session.original));
    if (!root) return false;
    for (const it of m.items) {
      const p = resolve(it.original);
      if (!under(root, p)) return false;
      const first = relative(root, p).split(/[\\/]/)[0];
      if (it.role === 'session' ? first.startsWith('.msp-view-') : pathKey(dirname(dirname(p))) !== pathKey(root)) return false;
    }
    return true;
  }

  private entryIds(): string[] {
    let names: string[] = [];
    try {
      names = readdirSync(this.root);
    } catch {
      return [];
    }
    return names.filter((n) => {
      if (!ENTRY_ID.test(n)) return false;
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

  private unlinkLink(p: string): TrashOpResult {
    try {
      unlinkSync(p);
    } catch {
      try {
        // A directory symlink/junction on Windows: rmdir removes the link, never the target.
        rmdirSync(p);
      } catch (e) {
        return { ok: false, reason: 'failed', error: errText(e) };
      }
    }
    return { ok: true };
  }

  private readManifest(dir: string): TrashManifest | null {
    try {
      const m = JSON.parse(readFileSync(join(dir, MANIFEST), 'utf8')) as TrashManifest;
      if (m?.schema_version !== 1 || m.id !== basename(dir) || typeof m.sessionId !== 'string' || typeof m.expiresAt !== 'string' || typeof m.deletedAt !== 'string') return null;
      if (m.state !== 'moving' && m.state !== 'trashed' && m.state !== 'restoring') return null;
      if (!m.scope || (m.scope.kind !== 'general' && typeof (m.scope as { path?: unknown }).path !== 'string')) return null;
      if (typeof m.title !== 'string') m.title = '';
      return m;
    } catch {
      return null;
    }
  }

  private writeManifest(dir: string, m: TrashManifest): void {
    const part = join(dir, `${MANIFEST}.part`);
    writeFileSync(part, JSON.stringify(m, null, 2), 'utf8');
    renameSync(part, join(dir, MANIFEST));
  }
}
