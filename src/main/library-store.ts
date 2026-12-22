import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { DatabaseSync } from 'node:sqlite';
import type {
  LibraryAddOne,
  LibraryAddResult,
  LibraryFilter,
  LibraryItem,
  LibraryKind,
  LibraryRefs,
  LibraryReplaceResult,
  LibrarySize,
  LibrarySnapshot,
  LibrarySource,
  OpResult,
  TempOwner,
} from '../shared/ipc';

/**
 * Muse Desktop's Library (LIB-01): files kept outside every project, in
 * `<data>/library` (src/main/app-paths.ts `dataPath('library')`).
 *
 *   blobs/<sha256[0..2]>/<sha256>   content-addressed, one file per distinct content
 *   thumbs/<sha256>.png             256 px wide PNG of images (Electron nativeImage)
 *
 * Metadata lives in the app database (migration v3: `library_items`, one row
 * per blob, `sha256` UNIQUE; `attachment_refs` = which chat turn sent it).
 * Every import is written into a `library-import` temp task first (hashed
 * while streaming), then renamed into place, so a half-written blob never
 * appears under `blobs/`. Same content again returns the existing item: no
 * new blob and no new row, whatever the file name. A file a chat references
 * cannot be deleted.
 *
 * No `electron` import (thumbnails are injected), so the unit tests run it in plain Node.
 */

export const MAX_LIBRARY_BYTES = 200 * 1024 * 1024;
export const MAX_NAME = 200;
export const MAX_TAGS = 20;
export const MAX_TAG = 32;
export const LIST_LIMIT = 500;
export const MAX_PATHS = 50;
const MB = 1024 * 1024;
const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA_RE = /^[0-9a-f]{64}$/;
const MIME_RE = /^[a-z0-9.+-]{1,40}\/[a-z0-9.+-]{1,60}$/i;
const KINDS: readonly LibraryKind[] = ['image', 'video', 'audio', 'document', 'other'];
const SOURCES: readonly LibrarySource[] = ['import', 'drop', 'paste', 'attach'];
const SIZES: readonly LibrarySize[] = ['small', 'medium', 'large'];

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.heic': 'image/heic',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.csv': 'text/csv',
  '.json': 'application/json',
  '.html': 'text/html',
  '.htm': 'text/html',
  '.xml': 'application/xml',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.rtf': 'application/rtf',
  '.odt': 'application/vnd.oasis.opendocument.text',
  '.zip': 'application/zip',
};

const DOCUMENT_MIMES = new Set([
  'application/pdf',
  'application/json',
  'application/xml',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/rtf',
  'application/vnd.oasis.opendocument.text',
]);

/** MIME type from the file name (`application/octet-stream` when unknown). */
export function mimeOf(name: string): string {
  return MIME_BY_EXT[extname(String(name ?? '')).toLowerCase()] ?? 'application/octet-stream';
}

/** Kind shown in the Library, from the MIME type. */
export function kindOf(mime: string): LibraryKind {
  const m = String(mime ?? '').toLowerCase();
  if (m.startsWith('image/')) return 'image';
  if (m.startsWith('video/')) return 'video';
  if (m.startsWith('audio/')) return 'audio';
  if (m.startsWith('text/') || DOCUMENT_MIMES.has(m)) return 'document';
  return 'other';
}

/** Display name: last path segment, no control characters, at most 200 characters. */
export function cleanName(name: unknown): string {
  const s = basename(String(name ?? '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\\/g, '/'))
    .trim()
    .slice(0, MAX_NAME);
  return s || 'file';
}

/** Tags: trimmed, 1–32 characters, no duplicates (case ignored), at most 20. */
export function cleanTags(tags: unknown): string[] | null {
  if (!Array.isArray(tags)) return null;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const t of tags) {
    if (typeof t !== 'string') continue;
    const v = t.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_TAG);
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

/** Lower case without Vietnamese diacritics, for name search. */
function fold(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const tooBig = (max: number) => `File lớn hơn ${Math.round(max / MB)} MB, Thư viện không nhận.`;

interface TempTaskLike {
  id: string;
  file(name: string, sub?: 'input' | 'working' | 'output'): string;
  release(): void;
}

/** The parts of TempFileManager the store uses. */
export interface TempLike {
  createTask(owner: TempOwner): TempTaskLike;
  remove(id: string): unknown;
}

export interface LibraryStoreOptions {
  /** PNG bytes of a thumbnail (≤ 256 px wide) for an image blob, or null (src/main/thumbnail.ts). */
  thumbnail?: (blobPath: string, mime: string) => Buffer | null;
  now?: () => Date;
  maxBytes?: number;
}

interface Row {
  id: string;
  sha256: string;
  name: string;
  mime: string;
  kind: string;
  size: number;
  tags: string;
  source: string;
  source_path: string | null;
  created_at: string;
  updated_at: string;
  thumb: string | null;
  refs?: number;
}

export type { LibraryAddOne };

/** A blob to serve or send: absolute path inside `<library>/blobs`. */
export interface LibraryBlob {
  path: string;
  mime: string;
  kind: LibraryKind;
  size: number;
  sha256: string;
  name: string;
}

function parseTags(s: string): string[] {
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.filter((t): t is string => typeof t === 'string') : [];
  } catch {
    return [];
  }
}

function toItem(r: Row): LibraryItem {
  return {
    id: r.id,
    name: r.name,
    mime: r.mime,
    kind: (KINDS as readonly string[]).includes(r.kind) ? (r.kind as LibraryKind) : 'other',
    size: Number(r.size),
    sha256: r.sha256,
    tags: parseTags(r.tags),
    source: (SOURCES as readonly string[]).includes(r.source) ? (r.source as LibrarySource) : 'import',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    hasThumb: !!r.thumb,
    refs: Number(r.refs ?? 0),
  };
}

const SELECT = 'SELECT i.*, (SELECT COUNT(*) FROM attachment_refs r WHERE r.attachment_id = i.id) AS refs FROM library_items i';

export class LibraryStore {
  readonly root: string;
  private readonly db: () => DatabaseSync | null;
  private readonly temp: TempLike;
  private readonly thumbnail?: LibraryStoreOptions['thumbnail'];
  private readonly now: () => Date;
  readonly maxBytes: number;

  constructor(root: string, db: () => DatabaseSync | null, temp: TempLike, opts: LibraryStoreOptions = {}) {
    this.root = root;
    this.db = db;
    this.temp = temp;
    this.thumbnail = opts.thumbnail;
    this.now = opts.now ?? (() => new Date());
    this.maxBytes = opts.maxBytes ?? MAX_LIBRARY_BYTES;
  }

  blobPath(sha256: string): string {
    return join(this.root, 'blobs', sha256.slice(0, 2), sha256);
  }

  thumbPath(sha256: string): string {
    return join(this.root, 'thumbs', `${sha256}.png`);
  }

  /** Copies a file into the Library (hashed while streaming); same content returns the existing item. */
  async addFile(path: unknown, source: LibrarySource = 'import'): Promise<LibraryAddOne> {
    if (typeof path !== 'string' || !path || path.length > 4096 || path.includes('\0') || !isAbsolute(path)) return { ok: false, error: 'Đường dẫn file không hợp lệ.' };
    let size: number;
    try {
      const st = statSync(path);
      if (!st.isFile()) return { ok: false, error: `${basename(path)}: không phải file.` };
      size = st.size;
    } catch {
      return { ok: false, error: `${basename(path)}: không đọc được file.` };
    }
    const name = cleanName(path);
    if (size <= 0) return { ok: false, error: `${name}: file rỗng.` };
    if (size > this.maxBytes) return { ok: false, error: `${name}: ${tooBig(this.maxBytes)}` };
    return this.ingest(name, mimeOf(name), source, path, (dst) => copyHashed(path, dst, this.maxBytes));
  }

  /**
   * "Thay file…" (LIB-03): the item keeps its id, name, tags and chat
   * references but gets the content of `path`, so its sha256 changes and
   * older analyses become stale. The old blob and thumbnail go (sha256 is
   * UNIQUE, so no other item uses them). Refused when another item already
   * has this content. The same content is a no-op (`unchanged`).
   */
  async replaceContent(id: unknown, path: unknown): Promise<LibraryReplaceResult> {
    const db = this.db();
    if (!db) return { ok: false, error: 'Cơ sở dữ liệu chưa sẵn sàng.' };
    const old = this.row(id);
    if (!old) return { ok: false, error: 'File này không còn trong Thư viện.' };
    if (typeof path !== 'string' || !path || path.length > 4096 || path.includes('\0') || !isAbsolute(path)) return { ok: false, error: 'Đường dẫn file không hợp lệ.' };
    const name = cleanName(path);
    try {
      const st = statSync(path);
      if (!st.isFile()) return { ok: false, error: `${name}: không phải file.` };
      if (st.size <= 0) return { ok: false, error: `${name}: file rỗng.` };
      if (st.size > this.maxBytes) return { ok: false, error: `${name}: ${tooBig(this.maxBytes)}` };
    } catch {
      return { ok: false, error: `${name}: không đọc được file.` };
    }
    let task: TempTaskLike | null = null;
    try {
      task = this.temp.createTask({ kind: 'library-import', label: name });
      const tmp = task.file('blob', 'working');
      const { sha256, size } = await copyHashed(path, tmp, this.maxBytes);
      if (sha256 === old.sha256) return { ok: true, item: toItem(old), unchanged: true };
      const other = this.rowBySha(db, sha256);
      if (other) return { ok: false, error: `Nội dung này đã có trong Thư viện ("${other.name}").` };
      const blob = this.blobPath(sha256);
      if (!existsSync(blob)) {
        mkdirSync(dirname(blob), { recursive: true });
        place(tmp, blob);
      }
      const mime = mimeOf(name) === 'application/octet-stream' ? old.mime : mimeOf(name);
      const kind = kindOf(mime);
      const thumb = kind === 'image' ? this.writeThumb(sha256, blob, mime) : null;
      db.prepare('UPDATE library_items SET sha256 = ?, mime = ?, kind = ?, size = ?, source_path = ?, updated_at = ?, thumb = ? WHERE id = ?').run(
        sha256,
        mime,
        kind,
        size,
        path,
        this.now().toISOString(),
        thumb,
        old.id,
      );
      for (const p of [this.blobPath(old.sha256), this.thumbPath(old.sha256)]) {
        try {
          rmSync(p, { force: true });
        } catch {
          /* an orphan file only takes space */
        }
      }
      return { ok: true, item: toItem(this.row(old.id)!), unchanged: false };
    } catch (e) {
      return { ok: false, error: `${name}: ${errText(e)}` };
    } finally {
      if (task) {
        task.release();
        this.temp.remove(task.id);
      }
    }
  }

  /** Adds pasted bytes (base64); same content returns the existing item. */
  async addBytes(name: unknown, mime: unknown, base64: unknown, source: LibrarySource = 'paste'): Promise<LibraryAddOne> {
    if (typeof base64 !== 'string' || !base64) return { ok: false, error: 'Không có dữ liệu file.' };
    if (Math.floor((base64.length * 3) / 4) > this.maxBytes + 3) return { ok: false, error: tooBig(this.maxBytes) };
    const clean = cleanName(name);
    const type = typeof mime === 'string' && MIME_RE.test(mime) ? mime.toLowerCase() : mimeOf(clean);
    const bytes = Buffer.from(base64, 'base64');
    if (!bytes.length) return { ok: false, error: `${clean}: file rỗng.` };
    if (bytes.length > this.maxBytes) return { ok: false, error: tooBig(this.maxBytes) };
    return this.ingest(clean, type, source, null, async (dst) => {
      writeFileSync(dst, bytes, { flag: 'wx' });
      return { sha256: createHash('sha256').update(bytes).digest('hex'), size: bytes.length };
    });
  }

  /** Several absolute paths (dropped files or the dialog's picks), at most 50. */
  async addPaths(paths: unknown, source: LibrarySource): Promise<LibraryAddResult> {
    const out: LibraryAddResult = { ok: true, items: [], added: 0, existing: 0, errors: [] };
    if (!Array.isArray(paths) || !paths.length) return { ...out, ok: false, errors: ['Không có file nào.'] };
    if (paths.length > MAX_PATHS) return { ...out, ok: false, errors: [`Mỗi lần thêm tối đa ${MAX_PATHS} file.`] };
    for (const p of paths) {
      const r = await this.addFile(p, source);
      if (!r.ok) {
        out.errors.push(r.error);
        continue;
      }
      out.items.push(r.item);
      if (r.existed) out.existing++;
      else out.added++;
    }
    out.ok = out.errors.length === 0;
    return out;
  }

  list(filter: LibraryFilter = {}): LibrarySnapshot {
    const db = this.db();
    if (!db) return { items: [], tags: [], error: 'Cơ sở dữ liệu chưa sẵn sàng.' };
    const f = (filter && typeof filter === 'object' ? filter : {}) as Record<string, unknown>;
    const where: string[] = [];
    const args: Array<string | number> = [];
    if (typeof f.kind === 'string' && (KINDS as readonly string[]).includes(f.kind)) {
      where.push('i.kind = ?');
      args.push(f.kind);
    }
    if (typeof f.since === 'string' && Number.isFinite(Date.parse(f.since))) {
      where.push('i.created_at >= ?');
      args.push(new Date(Date.parse(f.since)).toISOString());
    }
    if (typeof f.tag === 'string' && f.tag.trim()) {
      where.push('EXISTS (SELECT 1 FROM json_each(i.tags) t WHERE t.value = ?)');
      args.push(f.tag.trim());
    }
    if (typeof f.size === 'string' && (SIZES as readonly string[]).includes(f.size)) {
      if (f.size === 'small') where.push(`i.size < ${MB}`);
      else if (f.size === 'medium') where.push(`i.size >= ${MB} AND i.size <= ${10 * MB}`);
      else where.push(`i.size > ${10 * MB}`);
    }
    const q = typeof f.q === 'string' ? fold(f.q.trim()).slice(0, 200) : '';
    const sql = `${SELECT}${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY i.created_at DESC, i.id LIMIT ${q ? 10_000 : LIST_LIMIT}`;
    let rows = db.prepare(sql).all(...args) as unknown as Row[];
    if (q) rows = rows.filter((r) => fold(r.name).includes(q)).slice(0, LIST_LIMIT);
    const tags = (db.prepare('SELECT DISTINCT t.value AS tag FROM library_items i, json_each(i.tags) t ORDER BY t.value').all() as Array<{ tag: unknown }>)
      .map((r) => r.tag)
      .filter((t): t is string => typeof t === 'string');
    return { items: rows.map(toItem), tags };
  }

  get(id: unknown): LibraryItem | null {
    const r = this.row(id);
    return r ? toItem(r) : null;
  }

  rename(id: unknown, name: unknown): OpResult {
    const db = this.db();
    if (!db) return { ok: false, error: 'Cơ sở dữ liệu chưa sẵn sàng.' };
    if (typeof id !== 'string' || !ID_RE.test(id)) return { ok: false, error: 'Mã file không hợp lệ.' };
    if (typeof name !== 'string' || !name.trim()) return { ok: false, error: 'Tên không được để trống.' };
    const r = db.prepare('UPDATE library_items SET name = ?, updated_at = ? WHERE id = ?').run(cleanName(name), this.now().toISOString(), id);
    return Number(r.changes) ? { ok: true } : { ok: false, error: 'File này không còn trong Thư viện.' };
  }

  setTags(id: unknown, tags: unknown): OpResult {
    const db = this.db();
    if (!db) return { ok: false, error: 'Cơ sở dữ liệu chưa sẵn sàng.' };
    if (typeof id !== 'string' || !ID_RE.test(id)) return { ok: false, error: 'Mã file không hợp lệ.' };
    const clean = cleanTags(tags);
    if (!clean) return { ok: false, error: 'Danh sách tag không hợp lệ.' };
    const r = db.prepare('UPDATE library_items SET tags = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(clean), this.now().toISOString(), id);
    return Number(r.changes) ? { ok: true } : { ok: false, error: 'File này không còn trong Thư viện.' };
  }

  refCount(id: unknown): number {
    const db = this.db();
    if (!db || typeof id !== 'string' || !ID_RE.test(id)) return 0;
    const r = db.prepare('SELECT COUNT(*) AS n FROM attachment_refs WHERE attachment_id = ?').get(id) as { n: number } | undefined;
    return Number(r?.n ?? 0);
  }

  refs(id: unknown): LibraryRefs {
    const db = this.db();
    if (!db || typeof id !== 'string' || !ID_RE.test(id)) return { count: 0, refs: [] };
    const rows = db.prepare('SELECT session_id, turn_id, created_at FROM attachment_refs WHERE attachment_id = ? ORDER BY created_at DESC').all(id) as Array<{
      session_id: string;
      turn_id: string;
      created_at: string;
    }>;
    return { count: rows.length, refs: rows.map((r) => ({ sessionId: r.session_id, turnId: r.turn_id, createdAt: r.created_at })) };
  }

  /** Deletes the item, its blob and thumbnail; refused while a chat references it. */
  remove(id: unknown): OpResult & { refs?: number } {
    const db = this.db();
    if (!db) return { ok: false, error: 'Cơ sở dữ liệu chưa sẵn sàng.' };
    const r = this.row(id);
    if (!r) return { ok: false, error: 'File này không còn trong Thư viện.' };
    const n = this.refCount(r.id);
    if (n > 0) return { ok: false, refs: n, error: `File đang được ${n} lượt chat dùng nên không xoá được.` };
    db.prepare('DELETE FROM library_items WHERE id = ?').run(r.id);
    // Its analyses (LIB-03) describe a file that is gone.
    db.prepare('DELETE FROM analysis WHERE attachment_id = ?').run(r.id);
    // sha256 is UNIQUE, so no other item shares the blob.
    for (const p of [this.blobPath(r.sha256), this.thumbPath(r.sha256)]) {
      try {
        rmSync(p, { force: true });
      } catch {
        /* an orphan file only takes space; the next add of the same content reuses it */
      }
    }
    return { ok: true };
  }

  /** The blob of an item (for muse-media://library and payloads), or null when it is gone. */
  blob(id: unknown): LibraryBlob | null {
    const r = this.row(id);
    if (!r || !SHA_RE.test(r.sha256)) return null;
    const path = this.blobPath(r.sha256);
    try {
      const st = statSync(path);
      if (!st.isFile()) return null;
      return { path, mime: r.mime, kind: toItem(r).kind, size: st.size, sha256: r.sha256, name: r.name };
    } catch {
      return null;
    }
  }

  /** The blob of an item after re-hashing it (send time, LIB-02): null with the reason when it is gone or changed. */
  async verify(id: unknown): Promise<{ ok: true; blob: LibraryBlob } | { ok: false; error: string }> {
    const item = this.get(id);
    if (!item) return { ok: false, error: 'File không còn trong Thư viện.' };
    const b = this.blob(id);
    if (!b) return { ok: false, error: `${item.name}: không còn file trong thư mục Thư viện.` };
    try {
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(b.path)) hash.update(chunk as Buffer);
      if (hash.digest('hex') !== b.sha256) return { ok: false, error: `${item.name}: file trong Thư viện đã bị thay đổi hoặc hỏng.` };
    } catch (e) {
      return { ok: false, error: `${item.name}: ${errText(e)}` };
    }
    return { ok: true, blob: b };
  }

  /** Records that a chat turn sent these items (once per item, session and turn). Unknown ids are skipped. */
  addRefs(ids: unknown, sessionId: unknown, turnId: unknown): OpResult & { added?: number } {
    const db = this.db();
    if (!db) return { ok: false, error: 'Cơ sở dữ liệu chưa sẵn sàng.' };
    if (!Array.isArray(ids) || typeof sessionId !== 'string' || !ID_RE.test(sessionId) || typeof turnId !== 'string' || !turnId || turnId.length > 200) {
      return { ok: false, error: 'Tham chiếu không hợp lệ.' };
    }
    const at = this.now().toISOString();
    const ins = db.prepare('INSERT OR IGNORE INTO attachment_refs (attachment_id, session_id, turn_id, created_at) VALUES (?, ?, ?, ?)');
    let added = 0;
    for (const id of new Set(ids)) {
      if (!this.row(id)) continue;
      added += Number(ins.run(id as string, sessionId, turnId, at).changes);
    }
    return { ok: true, added };
  }

  /** A chat is gone for good (Trash purge): its references go; every blob stays in the Library. */
  dropRefs(sessionId: unknown): number {
    const db = this.db();
    if (!db || typeof sessionId !== 'string' || !ID_RE.test(sessionId)) return 0;
    return Number(db.prepare('DELETE FROM attachment_refs WHERE session_id = ?').run(sessionId).changes);
  }

  /** The PNG thumbnail of an item, or null. */
  thumbFile(id: unknown): string | null {
    const r = this.row(id);
    if (!r?.thumb || !SHA_RE.test(r.sha256)) return null;
    const p = this.thumbPath(r.sha256);
    return existsSync(p) ? p : null;
  }

  private row(id: unknown): Row | null {
    const db = this.db();
    if (!db || typeof id !== 'string' || !ID_RE.test(id)) return null;
    return (db.prepare(`${SELECT} WHERE i.id = ?`).get(id) as unknown as Row | undefined) ?? null;
  }

  private rowBySha(db: DatabaseSync, sha256: string): Row | null {
    return (db.prepare(`${SELECT} WHERE i.sha256 = ?`).get(sha256) as unknown as Row | undefined) ?? null;
  }

  private async ingest(
    name: string,
    mime: string,
    source: LibrarySource,
    sourcePath: string | null,
    write: (dst: string) => Promise<{ sha256: string; size: number }>,
  ): Promise<LibraryAddOne> {
    const db = this.db();
    if (!db) return { ok: false, error: 'Cơ sở dữ liệu chưa sẵn sàng.' };
    const src = (SOURCES as readonly string[]).includes(source) ? source : 'import';
    let task: TempTaskLike | null = null;
    try {
      task = this.temp.createTask({ kind: 'library-import', label: name });
      const tmp = task.file('blob', 'working');
      const { sha256, size } = await write(tmp);
      if (size <= 0) return { ok: false, error: `${name}: file rỗng.` };
      const blob = this.blobPath(sha256);
      if (!existsSync(blob)) {
        mkdirSync(dirname(blob), { recursive: true });
        place(tmp, blob);
      }
      const existing = this.rowBySha(db, sha256);
      if (existing) {
        if (!existing.thumb) this.addThumb(db, existing, blob);
        return { ok: true, item: toItem(this.rowBySha(db, sha256) ?? existing), existed: true };
      }
      const kind = kindOf(mime);
      const thumb = kind === 'image' ? this.writeThumb(sha256, blob, mime) : null;
      const at = this.now().toISOString();
      const id = randomUUID();
      try {
        db.prepare(
          'INSERT INTO library_items (id, sha256, name, mime, kind, size, tags, source, source_path, created_at, updated_at, thumb) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ).run(id, sha256, name, mime, kind, size, '[]', src, sourcePath, at, at, thumb);
      } catch (e) {
        // The same content was added at the same moment: that row wins.
        const again = this.rowBySha(db, sha256);
        if (again) return { ok: true, item: toItem(again), existed: true };
        throw e;
      }
      return { ok: true, item: toItem(this.rowBySha(db, sha256)!), existed: false };
    } catch (e) {
      return { ok: false, error: `${name}: ${errText(e)}` };
    } finally {
      if (task) {
        task.release();
        this.temp.remove(task.id);
      }
    }
  }

  private addThumb(db: DatabaseSync, r: Row, blob: string): void {
    if (kindOf(r.mime) !== 'image') return;
    const thumb = this.writeThumb(r.sha256, blob, r.mime);
    if (thumb) db.prepare('UPDATE library_items SET thumb = ? WHERE id = ?').run(thumb, r.id);
  }

  private writeThumb(sha256: string, blob: string, mime: string): string | null {
    if (!this.thumbnail) return null;
    try {
      const png = this.thumbnail(blob, mime);
      if (!png?.length) return null;
      const p = this.thumbPath(sha256);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, png);
      return basename(p);
    } catch {
      return null;
    }
  }
}

/** Streams `src` into the new file `dst`, hashing it; fails past `max` bytes. */
async function copyHashed(src: string, dst: string, max: number): Promise<{ sha256: string; size: number }> {
  const hash = createHash('sha256');
  let n = 0;
  const tap = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      n += chunk.length;
      if (n > max) return cb(new Error(tooBig(max)));
      hash.update(chunk);
      cb(null, chunk);
    },
  });
  await pipeline(createReadStream(src), tap, createWriteStream(dst, { flags: 'wx' }));
  return { sha256: hash.digest('hex'), size: n };
}

/** Atomic move into `blobs/`; another drive (EXDEV) falls back to copy + delete. */
function place(from: string, to: string): void {
  try {
    renameSync(from, to);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EXDEV') {
      if (existsSync(to)) return;
      throw e;
    }
    const part = `${to}.partial`;
    copyFileSync(from, part);
    renameSync(part, to);
    try {
      unlinkSync(from);
    } catch {
      /* the temp task is removed afterwards */
    }
  }
}
