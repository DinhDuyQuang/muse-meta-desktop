import type { DatabaseSync } from 'node:sqlite';
import type { SessionPreview } from '../shared/ipc';

/**
 * Preview cache of the sidebar (table `session_previews`, migration v2). A
 * `session/list` row without `name`/`title`/`firstUserPrompt` gets its text
 * from here, else the renderer reads the session once (`session/read` with
 * `excludeItems: true`, docs/cli-compat.md §1) and stores what it found.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_IDS = 200;
export const MAX_TEXT = 300;

const clip = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, MAX_TEXT) : null);

/** Cached previews of `ids` (non-UUID entries ignored, at most 200). Keyed by session id. */
export function getPreviews(db: DatabaseSync | null, ids: unknown): Record<string, SessionPreview> {
  if (!db || !Array.isArray(ids)) return {};
  const wanted = [...new Set(ids.filter((x): x is string => typeof x === 'string' && UUID.test(x)))].slice(0, MAX_IDS);
  if (!wanted.length) return {};
  const rows = db
    .prepare(`SELECT session_id, title, first_prompt FROM session_previews WHERE session_id IN (${wanted.map(() => '?').join(',')})`)
    .all(...wanted) as Array<{ session_id: string; title: string | null; first_prompt: string | null }>;
  const out: Record<string, SessionPreview> = {};
  for (const r of rows) out[r.session_id] = { title: r.title, firstPrompt: r.first_prompt };
  return out;
}

/** Stores the preview of one session (strings cut to 300 characters). */
export function putPreview(db: DatabaseSync | null, id: unknown, p: unknown, now: Date = new Date()): { ok: boolean; error?: string } {
  if (!db) return { ok: false, error: 'Cơ sở dữ liệu chưa sẵn sàng.' };
  if (typeof id !== 'string' || !UUID.test(id)) return { ok: false, error: 'Mã session không hợp lệ.' };
  const v = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
  const title = clip(v.title);
  const firstPrompt = clip(v.firstPrompt);
  db.prepare(
    'INSERT INTO session_previews (session_id, title, first_prompt, updated_at) VALUES (?, ?, ?, ?) ' +
      'ON CONFLICT(session_id) DO UPDATE SET title = excluded.title, first_prompt = excluded.first_prompt, updated_at = excluded.updated_at',
  ).run(id, title, firstPrompt, now.toISOString());
  return { ok: true };
}
