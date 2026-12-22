import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { AnalysisBegin, AnalysisHistory, AnalysisRun, AnalysisStatus, AnalysisVersion, OpResult } from '../shared/ipc';

/**
 * Versioned analyses of Library files (LIB-03), in the app database
 * (migration v4 `analysis`). Each "Phân tích" / "Phân tích lại" adds the next
 * version as `running`; the model's answer makes it `done`, a broken run makes
 * it `failed`. Older versions are never overwritten. The current analysis is
 * the newest `done` one, so a running or failed version never replaces it.
 * A version is `stale` once the file's content (sha256) differs from the one
 * it described ("Thay file…" in the Thư viện).
 *
 * The run itself (hidden session in `<data>/analysis`, `turn/start`) is driven
 * by the renderer after the user confirmed; this store only keeps the record.
 * No `electron` import, so the unit tests run it in plain Node.
 */

export const MAX_PROMPT = 4000;
export const MAX_CONTENT = 100_000;
export const MAX_ERROR = 500;
export const MAX_VERSIONS = 50;
const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES: readonly AnalysisStatus[] = ['running', 'done', 'failed'];
const NOT_READY = 'Cơ sở dữ liệu chưa sẵn sàng.';

interface Row {
  id: string;
  attachment_id: string;
  sha256: string;
  version: number;
  status: string;
  content: string | null;
  model_id: string | null;
  cli_version: string | null;
  prompt: string;
  session_id: string | null;
  turn_id: string | null;
  source: string;
  created_at: string;
  completed_at: string | null;
  error: string | null;
}

const clip = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.replace(/\u0000/g, '').slice(0, max) : null);
const validId = (v: unknown): v is string => typeof v === 'string' && ID_RE.test(v);

function toVersion(r: Row, itemSha: string | null): AnalysisVersion {
  return {
    id: r.id,
    attachmentId: r.attachment_id,
    sha256: r.sha256,
    version: Number(r.version),
    status: (STATUSES as readonly string[]).includes(r.status) ? (r.status as AnalysisStatus) : 'failed',
    content: r.content,
    modelId: r.model_id,
    cliVersion: r.cli_version,
    prompt: r.prompt,
    sessionId: r.session_id,
    turnId: r.turn_id,
    source: r.source,
    createdAt: r.created_at,
    completedAt: r.completed_at,
    error: r.error,
    stale: itemSha !== null && r.sha256 !== itemSha,
  };
}

export interface AnalysisStoreOptions {
  now?: () => Date;
}

export class AnalysisStore {
  private readonly db: () => DatabaseSync | null;
  private readonly now: () => Date;

  constructor(db: () => DatabaseSync | null, opts: AnalysisStoreOptions = {}) {
    this.db = db;
    this.now = opts.now ?? (() => new Date());
  }

  /** Adds the next version of `itemId` as `running`, for the file's current content. Refused while one runs. */
  begin(itemId: unknown, prompt: unknown, source = 'user'): AnalysisBegin {
    const db = this.db();
    if (!db) return { ok: false, error: NOT_READY };
    if (!validId(itemId)) return { ok: false, error: 'Mã file không hợp lệ.' };
    const text = clip(prompt, MAX_PROMPT);
    if (!text) return { ok: false, error: 'Thiếu yêu cầu phân tích.' };
    const sha = this.itemSha(db, itemId);
    if (!sha) return { ok: false, error: 'File này không còn trong Thư viện.' };
    if (db.prepare("SELECT 1 FROM analysis WHERE attachment_id = ? AND status = 'running'").get(itemId)) return { ok: false, error: 'File này đang được phân tích.' };
    const max = db.prepare('SELECT MAX(version) AS v FROM analysis WHERE attachment_id = ?').get(itemId) as { v: number | null } | undefined;
    const version = Number(max?.v ?? 0) + 1;
    const id = randomUUID();
    db.prepare('INSERT INTO analysis (id, attachment_id, sha256, version, status, prompt, source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
      id,
      itemId,
      sha,
      version,
      'running',
      text,
      clip(source, 40) ?? 'user',
      this.now().toISOString(),
    );
    return { ok: true, analysis: toVersion(this.row(db, id)!, sha) };
  }

  /** Records the hidden session/turn, model and CLI version of a running version. */
  setRun(id: unknown, run: unknown): OpResult {
    const db = this.db();
    if (!db) return { ok: false, error: NOT_READY };
    const r = (run && typeof run === 'object' ? run : {}) as Partial<AnalysisRun>;
    if (!validId(id) || !validId(r.sessionId)) return { ok: false, error: 'Thông tin lượt phân tích không hợp lệ.' };
    const res = db
      .prepare("UPDATE analysis SET session_id = ?, turn_id = COALESCE(?, turn_id), model_id = COALESCE(?, model_id), cli_version = COALESCE(?, cli_version) WHERE id = ? AND status = 'running'")
      .run(r.sessionId, clip(r.turnId, 200), clip(r.modelId, 200), clip(r.cliVersion, 100), id);
    return Number(res.changes) ? { ok: true } : { ok: false, error: 'Không còn lượt phân tích nào đang chạy với mã này.' };
  }

  /** The model's answer: `running` → `done`. */
  complete(id: unknown, content: unknown): OpResult {
    const db = this.db();
    if (!db) return { ok: false, error: NOT_READY };
    if (!validId(id)) return { ok: false, error: 'Mã phân tích không hợp lệ.' };
    const text = clip(content, MAX_CONTENT);
    if (!text) return this.fail(id, 'Model không trả lời gì.');
    const res = db.prepare("UPDATE analysis SET status = 'done', content = ?, completed_at = ?, error = NULL WHERE id = ? AND status = 'running'").run(text, this.now().toISOString(), id);
    return Number(res.changes) ? { ok: true } : { ok: false, error: 'Không còn lượt phân tích nào đang chạy với mã này.' };
  }

  /** The run broke: `running` → `failed`. The current `done` version stays current. */
  fail(id: unknown, error: unknown): OpResult {
    const db = this.db();
    if (!db) return { ok: false, error: NOT_READY };
    if (!validId(id)) return { ok: false, error: 'Mã phân tích không hợp lệ.' };
    const res = db
      .prepare("UPDATE analysis SET status = 'failed', error = ?, completed_at = ? WHERE id = ? AND status = 'running'")
      .run(clip(error, MAX_ERROR) ?? 'Lỗi không rõ.', this.now().toISOString(), id);
    return Number(res.changes) ? { ok: true } : { ok: false, error: 'Không còn lượt phân tích nào đang chạy với mã này.' };
  }

  /** Every version of `itemId`, newest first (at most 50), with the current and the running one. */
  history(itemId: unknown): AnalysisHistory {
    const db = this.db();
    if (!db) return { current: null, running: null, versions: [], error: NOT_READY };
    if (!validId(itemId)) return { current: null, running: null, versions: [] };
    const sha = this.itemSha(db, itemId);
    const rows = db.prepare(`SELECT * FROM analysis WHERE attachment_id = ? ORDER BY version DESC LIMIT ${MAX_VERSIONS}`).all(itemId) as unknown as Row[];
    const versions = rows.map((r) => toVersion(r, sha));
    return {
      current: versions.find((v) => v.status === 'done') ?? null,
      running: versions.find((v) => v.status === 'running') ?? null,
      versions,
    };
  }

  /** Newest `done` version of `itemId`, or null. */
  current(itemId: unknown): AnalysisVersion | null {
    const db = this.db();
    if (!db || !validId(itemId)) return null;
    const r = db.prepare("SELECT * FROM analysis WHERE attachment_id = ? AND status = 'done' ORDER BY version DESC LIMIT 1").get(itemId) as unknown as Row | undefined;
    return r ? toVersion(r, this.itemSha(db, itemId)) : null;
  }

  /** Startup: a version still `running` belongs to a run of an earlier process, which can no longer finish it. */
  recover(): number {
    const db = this.db();
    if (!db) return 0;
    const res = db
      .prepare("UPDATE analysis SET status = 'failed', error = ?, completed_at = ? WHERE status = 'running'")
      .run('Bị gián đoạn: Muse Desktop đã đóng trước khi có kết quả.', this.now().toISOString());
    return Number(res.changes);
  }

  private itemSha(db: DatabaseSync, itemId: string): string | null {
    const r = db.prepare('SELECT sha256 FROM library_items WHERE id = ?').get(itemId) as { sha256: string } | undefined;
    return r?.sha256 ?? null;
  }

  private row(db: DatabaseSync, id: string): Row | null {
    return (db.prepare('SELECT * FROM analysis WHERE id = ?').get(id) as unknown as Row | undefined) ?? null;
  }
}
