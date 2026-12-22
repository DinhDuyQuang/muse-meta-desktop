import { existsSync, lstatSync, readdirSync, rmdirSync, rmSync, unlinkSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { backup, type DatabaseSync } from 'node:sqlite';
import type { OpResult, StorageClearResult, StorageGroup, StoragePlan, StoragePlanItem, StorageRow } from '../shared/ipc';

/**
 * Settings ▸ Lưu trữ (STORE-02): how much each group of Muse Desktop's own
 * data takes, and cleanup per group. Every group is a folder of the data root
 * (or the temp root); nothing here reaches into a project or the CLI's folders.
 *
 * - `rebuildable` groups (RAG, Cache, Temp) and the Trash can be cleared;
 *   `original` data (Library, Memory, DB) never is: Library files are removed
 *   one by one in the Thư viện, Memory has no cleanup in Phase 1, and the DB
 *   only has backup/export/integrity tools.
 * - `plan(group)` lists exactly what `clear(group, ids)` would delete; `clear`
 *   deletes only the listed ids that are still in the plan (a file added
 *   after the confirmation stays), never follows a link out of the folder,
 *   and leaves Trash entries of a loaded session and Temp tasks in use alone.
 *
 * No `electron` import, so the unit tests run it in plain Node.
 */

export const STORAGE_GROUPS: readonly StorageGroup[] = ['library', 'memory', 'rag', 'cache', 'trash', 'temp', 'db'];

export const STORAGE_KIND: Record<StorageGroup, StorageRow['kind']> = {
  library: 'original',
  memory: 'original',
  rag: 'rebuildable',
  cache: 'rebuildable',
  trash: 'original',
  temp: 'rebuildable',
  db: 'original',
};

const CLEARABLE: ReadonlySet<StorageGroup> = new Set(['rag', 'cache', 'trash', 'temp']);

const REFUSED: Partial<Record<StorageGroup, string>> = {
  library: 'Thư viện là dữ liệu gốc: xoá từng file trong Thư viện.',
  memory: 'Memory là dữ liệu gốc và chưa có thao tác dọn.',
  db: 'Cơ sở dữ liệu không dọn được; dùng Sao lưu hoặc Kiểm tra toàn vẹn.',
};

/** At most this many ids per clear (the confirmation lists the first 50, the rest as a count). */
export const MAX_CLEAR_IDS = 10_000;

/** The parts of AppTrash the page uses. */
export interface TrashLike {
  readonly root: string;
  list(): Array<{ id: string; title: string; sessionId: string; bytes: number }>;
  purge(id: string, isActive?: (sessionId: string) => boolean): { ok: boolean; error?: string };
}

/** The parts of TempFileManager the page uses. */
export interface TempLike {
  readonly root: string;
  list(): Array<{ id: string; owner: { kind: string; label?: string }; bytes: number; inUse: boolean }>;
  remove(id: string): { ok: boolean; error?: string };
}

export interface StorageDeps {
  /** Folders of the data root, by group (temp and trash come from their managers). */
  dirs: { library: string; memory: string; rag: string; cache: string; db: string };
  trash: TrashLike;
  temp: TempLike;
  /** A session the CLI host has loaded (its Trash entry is kept). */
  isActive?: (sessionId: string) => boolean;
}

interface Tally {
  bytes: number;
  files: number;
}

/** Size and file count of a folder; links are counted as entries but never followed. */
export function measure(path: string): Tally {
  const out: Tally = { bytes: 0, files: 0 };
  const walk = (p: string) => {
    let st;
    try {
      st = lstatSync(p);
    } catch {
      return;
    }
    if (st.isSymbolicLink()) return;
    if (st.isDirectory()) {
      let names: string[] = [];
      try {
        names = readdirSync(p);
      } catch {
        return;
      }
      for (const n of names) walk(join(p, n));
      return;
    }
    out.bytes += st.size;
    out.files += 1;
  };
  walk(path);
  return out;
}

const isGroup = (g: unknown): g is StorageGroup => typeof g === 'string' && (STORAGE_GROUPS as readonly string[]).includes(g);
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** A plain entry name (no separator, not `.`/`..`). */
const plainName = (n: unknown): n is string => typeof n === 'string' && !!n && n.length <= 255 && n !== '.' && n !== '..' && !/[\\/\0]/.test(n);

/** Removes one entry of a folder: a link is unlinked (never followed), a folder removed with its content. */
function removeEntry(root: string, name: string): void {
  const p = join(root, name);
  const rel = relative(resolve(root), resolve(p));
  if (!rel || rel.startsWith('..') || isAbsolute(rel) || rel.includes(sep)) throw new Error('Mục nằm ngoài thư mục của nhóm.');
  const st = lstatSync(p);
  if (st.isSymbolicLink()) {
    try {
      unlinkSync(p);
    } catch {
      rmdirSync(p);
    }
    return;
  }
  rmSync(p, { recursive: true, force: true, maxRetries: 2 });
}

export class StorageManager {
  private readonly deps: StorageDeps;

  constructor(deps: StorageDeps) {
    this.deps = deps;
  }

  /** Folder of a group. */
  path(group: StorageGroup): string {
    if (group === 'trash') return this.deps.trash.root;
    if (group === 'temp') return this.deps.temp.root;
    return this.deps.dirs[group];
  }

  /** One row per group, in page order. */
  summary(): StorageRow[] {
    return STORAGE_GROUPS.map((group) => {
      const path = this.path(group);
      const t = measure(path);
      return { group, path, bytes: t.bytes, files: t.files, kind: STORAGE_KIND[group], clearable: CLEARABLE.has(group), exists: existsSync(path) };
    });
  }

  /** Exactly what `clear(group)` would delete now. */
  plan(group: unknown): StoragePlan {
    if (!isGroup(group)) return { group: 'cache', ok: false, items: [], bytes: 0, error: 'Nhóm dữ liệu không hợp lệ.' };
    if (!CLEARABLE.has(group)) return { group, ok: false, items: [], bytes: 0, error: REFUSED[group] };
    let items: StoragePlanItem[];
    try {
      items = this.items(group);
    } catch (e) {
      return { group, ok: false, items: [], bytes: 0, error: errText(e) };
    }
    return { group, ok: true, items, bytes: items.reduce((n, i) => n + i.bytes, 0) };
  }

  /**
   * Deletes the items of `group` whose id is in `ids` (the ones the user
   * confirmed) and still in the plan. Without `ids`, nothing is deleted.
   */
  clear(group: unknown, ids: unknown): StorageClearResult {
    const empty: StorageClearResult = { ok: false, removed: [], failed: [], bytes: 0 };
    if (!isGroup(group)) return { ...empty, error: 'Nhóm dữ liệu không hợp lệ.' };
    if (!CLEARABLE.has(group)) return { ...empty, error: REFUSED[group] };
    if (!Array.isArray(ids) || ids.length > MAX_CLEAR_IDS) return { ...empty, error: 'Danh sách mục cần dọn không hợp lệ.' };
    const wanted = new Set(ids.filter((x): x is string => typeof x === 'string'));
    const plan = this.plan(group);
    if (!plan.ok) return { ...empty, error: plan.error };
    const out: StorageClearResult = { ok: true, removed: [], failed: [], bytes: 0 };
    for (const item of plan.items) {
      if (!wanted.has(item.id)) continue;
      const r = this.removeItem(group, item.id);
      if (r.ok) {
        out.removed.push(item);
        out.bytes += item.bytes;
      } else out.failed.push({ ...item, error: r.error || 'Không xoá được.' });
    }
    out.ok = out.failed.length === 0;
    return out;
  }

  private items(group: StorageGroup): StoragePlanItem[] {
    if (group === 'trash') return this.deps.trash.list().map((e) => ({ id: e.id, name: e.title || e.sessionId, bytes: e.bytes }));
    if (group === 'temp')
      return this.deps.temp
        .list()
        .filter((t) => !t.inUse)
        .map((t) => ({ id: t.id, name: `${t.owner.label || t.owner.kind} (${t.id})`, bytes: t.bytes }));
    const root = this.path(group);
    if (!existsSync(root)) return [];
    return readdirSync(root)
      .filter(plainName)
      .sort((a, b) => a.localeCompare(b))
      .map((name) => {
        const p = join(root, name);
        let dir = false;
        let link = false;
        try {
          const st = lstatSync(p);
          dir = st.isDirectory();
          link = st.isSymbolicLink();
        } catch {
          /* gone meanwhile: listed with 0 bytes */
        }
        return { id: name, name: `${basename(root)}/${name}${dir ? '/' : ''}${link ? ' (liên kết)' : ''}`, bytes: link ? 0 : measure(p).bytes };
      });
  }

  private removeItem(group: StorageGroup, id: string): { ok: boolean; error?: string } {
    if (group === 'trash') return this.deps.trash.purge(id, this.deps.isActive);
    if (group === 'temp') return this.deps.temp.remove(id);
    if (!plainName(id)) return { ok: false, error: 'Tên mục không hợp lệ.' };
    try {
      removeEntry(this.path(group), id);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: errText(e) };
    }
  }
}

/**
 * "Xuất bản sao lưu…": a consistent copy of the open database (SQLite online
 * backup) at `target`, a `.db` path the save dialog in main returned.
 */
export async function exportDb(db: DatabaseSync | null, target: unknown): Promise<OpResult> {
  if (!db) return { ok: false, error: 'Cơ sở dữ liệu đang lỗi, không xuất được.' };
  if (typeof target !== 'string' || !isAbsolute(target) || target.includes('\0') || extname(target).toLowerCase() !== '.db') return { ok: false, error: 'Đường dẫn lưu không hợp lệ (cần file .db).' };
  if (!existsSync(dirname(target))) return { ok: false, error: 'Thư mục lưu không tồn tại.' };
  try {
    if (existsSync(target)) rmSync(target, { force: true });
    await backup(db, target);
    return { ok: true, details: [target] };
  } catch (e) {
    return { ok: false, error: `Không xuất được bản sao lưu: ${errText(e)}` };
  }
}
