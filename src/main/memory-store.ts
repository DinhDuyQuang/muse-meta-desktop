import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { estimateTokens } from '../shared/context-composer';
import {
  buildFtsQuery,
  normProjectKey,
  type MemoryCreateInput,
  type MemoryFilter,
  type MemoryItem,
  type MemoryScope,
  type MemorySelectRequest,
  type MemoryUpdatePatch,
} from '../shared/memory';

/**
 * Scoped long-term Memory store in AppData SQLite (MEM-02, migration v7).
 * Never writes into any project folder and strictly isolates Project A from
 * Project B and General Chat. No `electron` import.
 */

interface RawMemoryRow {
  id: string;
  scope: MemoryScope;
  project_path: string | null;
  title: string;
  content: string;
  source: string;
  pinned: number;
  enabled: number;
  excluded: number;
  created_at: string;
  updated_at: string;
}

function toItem(r: RawMemoryRow): MemoryItem {
  return {
    id: r.id,
    scope: r.scope,
    projectPath: r.project_path,
    title: r.title,
    content: r.content,
    source: r.source,
    pinned: r.pinned === 1,
    enabled: r.enabled === 1,
    excluded: r.excluded === 1,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export class MemoryStore {
  constructor(private readonly getDb: () => DatabaseSync | null) {}

  list(filter: MemoryFilter = {}): MemoryItem[] {
    const db = this.getDb();
    if (!db) return [];
    try {
      const where: string[] = [];
      const args: Array<string | number> = [];

      if (filter.scope && filter.scope !== 'all') {
        where.push('m.scope = ?');
        args.push(filter.scope);
      }
      if (filter.projectPath) {
        const key = normProjectKey(filter.projectPath);
        if (key) {
          where.push('m.project_path = ?');
          args.push(key);
        }
      }

      const fts = filter.q ? buildFtsQuery(filter.q) : '';
      if (fts) {
        where.push('m.id IN (SELECT id FROM memories_fts WHERE memories_fts MATCH ?)');
        args.push(fts);
      } else if (filter.q?.trim()) {
        where.push('(m.title LIKE ? OR m.content LIKE ?)');
        const pat = `%${filter.q.trim()}%`;
        args.push(pat, pat);
      }

      const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const rows = db
        .prepare(`SELECT m.* FROM memories m ${clause} ORDER BY m.pinned DESC, m.updated_at DESC LIMIT 500`)
        .all(...args) as unknown as RawMemoryRow[];
      return rows.map(toItem);
    } catch {
      return [];
    }
  }

  create(input: MemoryCreateInput, now = new Date().toISOString()): { ok: boolean; item?: MemoryItem; error?: string } {
    const db = this.getDb();
    if (!db) return { ok: false, error: 'Cơ sở dữ liệu chưa sẵn sàng.' };
    const title = (input.title || '').trim().slice(0, 200);
    const content = (input.content || '').trim().slice(0, 8000);
    if (!title) return { ok: false, error: 'Tiêu đề Memory không được trống.' };
    if (!content) return { ok: false, error: 'Nội dung Memory không được trống.' };

    const scope: MemoryScope = input.scope === 'project' || input.scope === 'general' ? input.scope : 'global';
    const projectPath = scope === 'project' ? normProjectKey(input.projectPath) : null;
    if (scope === 'project' && !projectPath) {
      return { ok: false, error: 'Memory theo dự án phải gắn một thư mục dự án.' };
    }

    const id = randomUUID();
    const source = (input.source || 'user').trim().slice(0, 64) || 'user';
    const pinned = input.pinned ? 1 : 0;

    try {
      db.prepare(
        'INSERT INTO memories (id, scope, project_path, title, content, source, pinned, enabled, excluded, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)',
      ).run(id, scope, projectPath, title, content, source, pinned, now, now);
      db.prepare('INSERT INTO memories_fts (id, title, content) VALUES (?, ?, ?)').run(id, title, content);
      const row = db.prepare('SELECT * FROM memories WHERE id = ?').get(id) as unknown as RawMemoryRow;
      return { ok: true, item: toItem(row) };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }

  update(id: string, patch: MemoryUpdatePatch, now = new Date().toISOString()): { ok: boolean; item?: MemoryItem; error?: string } {
    const db = this.getDb();
    if (!db) return { ok: false, error: 'Cơ sở dữ liệu chưa sẵn sàng.' };
    try {
      const existing = db.prepare('SELECT * FROM memories WHERE id = ?').get(id) as unknown as RawMemoryRow | undefined;
      if (!existing) return { ok: false, error: 'Không tìm thấy Memory.' };

      const title = patch.title !== undefined ? patch.title.trim().slice(0, 200) : existing.title;
      const content = patch.content !== undefined ? patch.content.trim().slice(0, 8000) : existing.content;
      if (!title || !content) return { ok: false, error: 'Tiêu đề và nội dung không được trống.' };

      const pinned = patch.pinned !== undefined ? (patch.pinned ? 1 : 0) : existing.pinned;
      const enabled = patch.enabled !== undefined ? (patch.enabled ? 1 : 0) : existing.enabled;
      const excluded = patch.excluded !== undefined ? (patch.excluded ? 1 : 0) : existing.excluded;

      db.prepare('UPDATE memories SET title = ?, content = ?, pinned = ?, enabled = ?, excluded = ?, updated_at = ? WHERE id = ?').run(
        title,
        content,
        pinned,
        enabled,
        excluded,
        now,
        id,
      );
      if (patch.title !== undefined || patch.content !== undefined) {
        db.prepare('DELETE FROM memories_fts WHERE id = ?').run(id);
        db.prepare('INSERT INTO memories_fts (id, title, content) VALUES (?, ?, ?)').run(id, title, content);
      }
      const updated = db.prepare('SELECT * FROM memories WHERE id = ?').get(id) as unknown as RawMemoryRow;
      return { ok: true, item: toItem(updated) };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }

  remove(id: string): { ok: boolean; error?: string } {
    const db = this.getDb();
    if (!db) return { ok: false, error: 'Cơ sở dữ liệu chưa sẵn sàng.' };
    try {
      db.prepare('DELETE FROM memories_fts WHERE id = ?').run(id);
      db.prepare('DELETE FROM memories WHERE id = ?').run(id);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }

  /**
   * Selects active, non-excluded memories for `ContextComposer` within
   * `budgetTokens`, strictly isolated by scope (Project A never leaks into
   * Project B or General Chat).
   */
  selectForContext(req: MemorySelectRequest): MemoryItem[] {
    const db = this.getDb();
    if (!db || req.budgetTokens <= 0) return [];
    try {
      const projKey = req.scope === 'project' ? normProjectKey(req.projectPath) : null;
      const scopeSql =
        req.scope === 'project' && projKey
          ? "(m.scope = 'global' OR (m.scope = 'project' AND m.project_path = ?))"
          : "(m.scope = 'global' OR m.scope = 'general')";
      const scopeArgs = req.scope === 'project' && projKey ? [projKey] : [];

      const fts = req.query ? buildFtsQuery(req.query) : '';
      let rows: RawMemoryRow[];
      if (fts) {
        rows = db
          .prepare(
            `SELECT m.*, CASE WHEN f.id IS NOT NULL THEN 1 ELSE 0 END AS fts_hit ` +
              `FROM memories m LEFT JOIN (SELECT id FROM memories_fts WHERE memories_fts MATCH ?) f ON f.id = m.id ` +
              `WHERE m.enabled = 1 AND m.excluded = 0 AND ${scopeSql} ` +
              `ORDER BY m.pinned DESC, fts_hit DESC, m.updated_at DESC LIMIT 50`,
          )
          .all(fts, ...scopeArgs) as unknown as RawMemoryRow[];
      } else {
        rows = db
          .prepare(
            `SELECT m.* FROM memories m WHERE m.enabled = 1 AND m.excluded = 0 AND ${scopeSql} ORDER BY m.pinned DESC, m.updated_at DESC LIMIT 50`,
          )
          .all(...scopeArgs) as unknown as RawMemoryRow[];
      }

      const out: MemoryItem[] = [];
      let used = 0;
      for (const r of rows) {
        const item = toItem(r);
        const tokens = estimateTokens(`${item.title}: ${item.content}`);
        if (used + tokens > req.budgetTokens) continue;
        used += tokens;
        out.push(item);
      }
      return out;
    } catch {
      return [];
    }
  }
}
