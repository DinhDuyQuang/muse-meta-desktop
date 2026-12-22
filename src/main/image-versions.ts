import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { ImageVersion, ImageVersionStatus, OpResult } from '../shared/ipc';
import { IMAGE_LIMIT_BYTES } from '../shared/attachments';
import { editableImageType, editTurnText, MAX_EDIT_PROMPT, nextVersionName, versionChain } from '../shared/image-edit';

/**
 * Edits of session images (CHAT-03), in the app database (migration v5
 * `image_versions`). "Chỉnh sửa" adds a `running` version for an image inside
 * the session's workspace and keeps a copy of the image as it is then under
 * `<data>/image-versions/<sha256><ext>` (so "back to the original" always
 * shows the original bytes, whatever the turn does). The edit itself is one
 * chat turn with the image attached, driven by the renderer after the user
 * confirmed (it uses the model). When the turn completes, the first new image
 * file it names (or the suggested `<stem>-v<n>` name) becomes the result;
 * none makes the version `noResult` (the CLI or the model did not edit, which
 * the viewer says instead of faking success). Desktop never writes into the
 * workspace. No `electron` import, so the unit tests run it in plain Node.
 */

export const MAX_ERROR = 500;
export const MAX_ROWS = 500;
/** A result file must be written after the edit started (clock slack for coarse file times). */
export const MTIME_SLACK_MS = 2000;
const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES: readonly ImageVersionStatus[] = ['running', 'done', 'noResult', 'failed'];
const NOT_READY = 'Cơ sở dữ liệu chưa sẵn sàng.';
const NO_RUN = 'Không còn lượt sửa ảnh nào đang chạy với mã này.';

/** A file the session may show (src/main/media.ts `checkMedia`): inside the workspace, real path. */
export type ResolveMedia = (sessionId: string, candidate: string) => Promise<{ path: string; mime: string; kind: 'image' | 'video' | 'model'; size: number; root: string } | null>;

interface Row {
  id: string;
  session_id: string;
  source_path: string;
  source_sha256: string;
  source_copy: string;
  suggested_path: string | null;
  prompt: string;
  status: string;
  result_path: string | null;
  result_sha256: string | null;
  turn_id: string | null;
  model_id: string | null;
  cli_version: string | null;
  created_at: string;
  completed_at: string | null;
  error: string | null;
  source_changed: number;
}

const clip = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.replace(/\u0000/g, '').slice(0, max) : null);
const validId = (v: unknown): v is string => typeof v === 'string' && ID_RE.test(v);
const sha256 = (file: string): string => createHash('sha256').update(readFileSync(file)).digest('hex');
const same = (a: string, b: string): boolean => a.replace(/\\/g, '/').toLowerCase() === b.replace(/\\/g, '/').toLowerCase();

function toVersion(r: Row): ImageVersion {
  return {
    id: r.id,
    sessionId: r.session_id,
    sourcePath: r.source_path,
    sourceSha256: r.source_sha256,
    prompt: r.prompt,
    status: (STATUSES as readonly string[]).includes(r.status) ? (r.status as ImageVersionStatus) : 'failed',
    resultPath: r.result_path,
    turnId: r.turn_id,
    modelId: r.model_id,
    cliVersion: r.cli_version,
    createdAt: r.created_at,
    completedAt: r.completed_at,
    error: r.error,
    sourceChanged: !!r.source_changed,
  };
}

export type BeginResult = { ok: true; version: ImageVersion; base64: string; mime: string; text: string } | { ok: false; error: string };

export interface ImageVersionsOptions {
  now?: () => Date;
}

export class ImageVersions {
  readonly dir: string;
  private readonly db: () => DatabaseSync | null;
  private readonly resolve: ResolveMedia;
  private readonly now: () => Date;

  constructor(dir: string, db: () => DatabaseSync | null, resolve: ResolveMedia, opts: ImageVersionsOptions = {}) {
    this.dir = dir;
    this.db = db;
    this.resolve = resolve;
    this.now = opts.now ?? (() => new Date());
  }

  /**
   * After the user confirmed "Sửa ảnh": the image must be a PNG/JPEG/GIF/WebP
   * (≤ 8 MB) inside the session's workspace, with no edit of it running. Keeps
   * a copy, adds the version as `running` and returns the turn's image bytes
   * and text (the request wrapped in Desktop's fixed instructions).
   */
  async begin(sessionId: unknown, path: unknown, prompt: unknown): Promise<BeginResult> {
    const db = this.db();
    if (!db) return { ok: false, error: NOT_READY };
    if (!validId(sessionId)) return { ok: false, error: 'Session không hợp lệ.' };
    const request = clip(prompt, MAX_EDIT_PROMPT);
    if (!request) return { ok: false, error: 'Hãy nhập yêu cầu sửa ảnh.' };
    const f = typeof path === 'string' ? await this.resolve(sessionId, path) : null;
    if (!f || f.kind !== 'image') return { ok: false, error: 'Ảnh không nằm trong thư mục làm việc của cuộc trò chuyện này.' };
    const mime = editableImageType(f.path);
    if (!mime) return { ok: false, error: 'Chỉ sửa được ảnh PNG, JPEG, GIF hoặc WebP.' };
    if (f.size <= 0 || f.size > IMAGE_LIMIT_BYTES) return { ok: false, error: `Ảnh lớn hơn ${IMAGE_LIMIT_BYTES / 1048576} MB, Muse CLI không nhận trong một lượt chat.` };
    const running = (db.prepare("SELECT source_path FROM image_versions WHERE session_id = ? AND status = 'running'").all(sessionId) as unknown as Array<{ source_path: string }>).some((r) =>
      same(r.source_path, f.path),
    );
    if (running) return { ok: false, error: 'Ảnh này đang được sửa.' };
    let bytes: Buffer;
    try {
      bytes = readFileSync(f.path);
    } catch {
      return { ok: false, error: 'Không đọc được ảnh.' };
    }
    if (!bytes.length || bytes.length > IMAGE_LIMIT_BYTES) return { ok: false, error: 'Ảnh đã thay đổi, hãy mở lại.' };
    const sha = createHash('sha256').update(bytes).digest('hex');
    const copy = `${sha}${extname(f.path).toLowerCase()}`;
    try {
      this.keepCopy(copy, bytes);
    } catch (e) {
      return { ok: false, error: `Không giữ được bản sao ảnh gốc: ${e instanceof Error ? e.message : String(e)}` };
    }
    const suggested = nextVersionName(f.path, (p) => existsSync(p));
    const id = randomUUID();
    db.prepare(
      'INSERT INTO image_versions (id, session_id, source_path, source_sha256, source_copy, suggested_path, prompt, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(id, sessionId, f.path, sha, copy, suggested, request, 'running', this.now().toISOString());
    return {
      ok: true,
      version: toVersion(this.row(db, id)!),
      base64: bytes.toString('base64'),
      mime,
      text: editTurnText(relative(f.root, f.path), relative(f.root, suggested), request),
    };
  }

  /** Records the turn, model and CLI version of a running edit. */
  setRun(id: unknown, run: unknown): OpResult {
    const db = this.db();
    if (!db) return { ok: false, error: NOT_READY };
    const r = (run && typeof run === 'object' ? run : {}) as { turnId?: unknown; modelId?: unknown; cliVersion?: unknown };
    if (!validId(id)) return { ok: false, error: 'Mã phiên bản không hợp lệ.' };
    const res = db
      .prepare("UPDATE image_versions SET turn_id = COALESCE(?, turn_id), model_id = COALESCE(?, model_id), cli_version = COALESCE(?, cli_version) WHERE id = ? AND status = 'running'")
      .run(clip(r.turnId, 200), clip(r.modelId, 200), clip(r.cliVersion, 100), id);
    return Number(res.changes) ? { ok: true } : { ok: false, error: NO_RUN };
  }

  /**
   * The edit turn completed. The result is the first of `candidates` (paths
   * the turn named) and then the suggested name that is an image inside the
   * workspace, is not the source, and was written after the edit started.
   * None: `noResult`. Also notes when the source's content changed.
   */
  async complete(id: unknown, candidates: unknown): Promise<{ ok: boolean; version?: ImageVersion; error?: string }> {
    const db = this.db();
    if (!db) return { ok: false, error: NOT_READY };
    if (!validId(id)) return { ok: false, error: 'Mã phiên bản không hợp lệ.' };
    const row = this.row(db, id);
    if (!row || row.status !== 'running') return { ok: false, error: NO_RUN };
    const list = (Array.isArray(candidates) ? candidates : []).filter((c): c is string => typeof c === 'string' && !!c).slice(0, 20);
    if (row.suggested_path) list.push(row.suggested_path);
    const since = Date.parse(row.created_at) - MTIME_SLACK_MS;
    let result: { path: string; sha: string } | null = null;
    for (const c of list) {
      const f = await this.resolve(row.session_id, c);
      if (!f || f.kind !== 'image' || same(f.path, row.source_path)) continue;
      try {
        if (statSync(f.path).mtimeMs < since) continue;
        result = { path: f.path, sha: sha256(f.path) };
        break;
      } catch {
        /* gone meanwhile */
      }
    }
    let changed = true;
    try {
      changed = sha256(row.source_path) !== row.source_sha256;
    } catch {
      /* the source is gone: changed */
    }
    const at = this.now().toISOString();
    if (result)
      db.prepare("UPDATE image_versions SET status = 'done', result_path = ?, result_sha256 = ?, completed_at = ?, error = NULL, source_changed = ? WHERE id = ? AND status = 'running'").run(
        result.path,
        result.sha,
        at,
        changed ? 1 : 0,
        id,
      );
    else
      db.prepare("UPDATE image_versions SET status = 'noResult', completed_at = ?, error = ?, source_changed = ? WHERE id = ? AND status = 'running'").run(
        at,
        'Lượt sửa kết thúc nhưng không có file ảnh mới trong thư mục làm việc (Muse CLI hoặc model có thể chưa hỗ trợ sửa ảnh này).',
        changed ? 1 : 0,
        id,
      );
    return { ok: true, version: toVersion(this.row(db, id)!) };
  }

  /** The turn broke or was refused: `running` → `failed`. */
  fail(id: unknown, error: unknown): OpResult {
    const db = this.db();
    if (!db) return { ok: false, error: NOT_READY };
    if (!validId(id)) return { ok: false, error: 'Mã phiên bản không hợp lệ.' };
    const res = db
      .prepare("UPDATE image_versions SET status = 'failed', error = ?, completed_at = ? WHERE id = ? AND status = 'running'")
      .run(clip(error, MAX_ERROR) ?? 'Lỗi không rõ.', this.now().toISOString(), id);
    return Number(res.changes) ? { ok: true } : { ok: false, error: NO_RUN };
  }

  /** Every edit of a session, oldest first (at most 500). */
  list(sessionId: unknown): ImageVersion[] {
    const db = this.db();
    if (!db || !validId(sessionId)) return [];
    const rows = db.prepare(`SELECT * FROM image_versions WHERE session_id = ? ORDER BY created_at, id LIMIT ${MAX_ROWS}`).all(sessionId) as unknown as Row[];
    return rows.map(toVersion);
  }

  /** The chain around `path` in that session (src/shared/image-edit.ts `versionChain`). */
  chain(sessionId: unknown, path: unknown): { original: string; versions: ImageVersion[] } | null {
    if (typeof path !== 'string' || !path) return null;
    return versionChain(this.list(sessionId), path);
  }

  get(id: unknown): ImageVersion | null {
    const db = this.db();
    if (!db || !validId(id)) return null;
    const r = this.row(db, id);
    return r ? toVersion(r) : null;
  }

  /** Desktop's copy of the image version `id` edited, or null. */
  copy(id: unknown): { path: string; mime: string; size: number } | null {
    const db = this.db();
    if (!db || !validId(id)) return null;
    const r = this.row(db, id);
    const mime = r ? editableImageType(r.source_copy) : null;
    if (!r || !mime || !/^[0-9a-f]{64}\.[a-z]+$/.test(r.source_copy)) return null;
    const p = join(this.dir, r.source_copy);
    try {
      const st = statSync(p);
      return st.isFile() ? { path: p, mime, size: st.size } : null;
    } catch {
      return null;
    }
  }

  /** Startup: an edit still `running` belongs to an earlier process, which can no longer settle it. */
  recover(): number {
    const db = this.db();
    if (!db) return 0;
    const res = db
      .prepare("UPDATE image_versions SET status = 'failed', error = ?, completed_at = ? WHERE status = 'running'")
      .run('Bị gián đoạn: Muse Desktop đã đóng trước khi lượt sửa kết thúc.', this.now().toISOString());
    return Number(res.changes);
  }

  /** `<dir>/<sha><ext>` written once (via a partial file, then renamed). */
  private keepCopy(name: string, bytes: Buffer): void {
    const target = join(this.dir, name);
    if (existsSync(target)) return;
    mkdirSync(this.dir, { recursive: true });
    const part = `${target}.partial-${process.pid}`;
    try {
      writeFileSync(part, bytes);
      renameSync(part, target);
    } catch (e) {
      rmSync(part, { force: true });
      throw e;
    }
  }

  private row(db: DatabaseSync, id: string): Row | null {
    return (db.prepare('SELECT * FROM image_versions WHERE id = ?').get(id) as unknown as Row | undefined) ?? null;
  }
}
