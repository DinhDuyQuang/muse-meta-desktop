import type { DatabaseSync } from 'node:sqlite';
import { estimateTokens } from '../shared/context-composer';
import { buildFtsQuery } from '../shared/memory';
import { chunkText, type RagHit, type RagIndexRequest, type RagSearchRequest, type RagSessionRow, type RagStats } from '../shared/rag';

/**
 * Local FTS5 RAG store over chat history (MEM-03, migration v8). Zero model
 * calls, strict namespace isolation, source traceability on every hit.
 * No `electron` import so unit tests run in Node.
 */

export class RagStore {
  constructor(private readonly getDb: () => DatabaseSync | null) {}

  indexSession(req: RagIndexRequest, now = new Date().toISOString()): { ok: boolean; chunks: number } {
    const db = this.getDb();
    if (!db || !req.sessionId || !req.namespace) return { ok: false, chunks: 0 };

    try {
      const prev = db
        .prepare('SELECT excluded FROM rag_chunks WHERE session_id = ? LIMIT 1')
        .get(req.sessionId) as { excluded?: number } | undefined;
      const excluded = prev?.excluded === 1 ? 1 : 0;

      db.prepare('DELETE FROM rag_chunks_fts WHERE id IN (SELECT id FROM rag_chunks WHERE session_id = ?)').run(req.sessionId);
      db.prepare('DELETE FROM rag_chunks WHERE session_id = ?').run(req.sessionId);

      let count = 0;
      const insChunk = db.prepare(
        'INSERT INTO rag_chunks (id, namespace, session_id, turn_id, role, session_title, content, excluded, created_at, indexed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      );
      const insFts = db.prepare('INSERT INTO rag_chunks_fts (id, content) VALUES (?, ?)');
      const title = (req.title || 'Cuộc trò chuyện').trim().slice(0, 200);

      for (let m = 0; m < req.messages.length; m++) {
        const msg = req.messages[m];
        const parts = chunkText(msg.text);
        const createdAt = msg.createdAt || now;
        for (let c = 0; c < parts.length; c++) {
          const id = `${req.sessionId}:${m}:${c}`;
          insChunk.run(id, req.namespace, req.sessionId, msg.turnId ?? null, msg.role, title, parts[c], excluded, createdAt, now);
          insFts.run(id, parts[c]);
          count++;
        }
      }
      return { ok: true, chunks: count };
    } catch {
      return { ok: false, chunks: 0 };
    }
  }

  search(req: RagSearchRequest): RagHit[] {
    const db = this.getDb();
    const fts = req.query ? buildFtsQuery(req.query) : '';
    if (!db || !req.namespace || !fts) return [];

    const topK = Math.max(1, Math.min(20, req.topK ?? 5));
    const budget = Math.max(50, req.budgetTokens ?? 500);

    try {
      const excl = req.excludeSessionId || '';
      const rows = db
        .prepare(
          'SELECT c.id, c.session_id, c.session_title, c.turn_id, c.role, c.content, c.created_at ' +
            'FROM rag_chunks_fts f ' +
            'JOIN rag_chunks c ON c.id = f.id ' +
            'WHERE rag_chunks_fts MATCH ? AND c.namespace = ? AND c.excluded = 0 AND c.session_id != ? ' +
            'ORDER BY bm25(rag_chunks_fts) ASC, c.created_at DESC ' +
            'LIMIT ?',
        )
        .all(fts, req.namespace, excl, topK * 3) as Array<{
        id: string;
        session_id: string;
        session_title: string | null;
        turn_id: string | null;
        role: string;
        content: string;
        created_at: string;
      }>;

      const out: RagHit[] = [];
      let used = 0;
      for (const r of rows) {
        if (out.length >= topK) break;
        const snippet = r.content.slice(0, 600);
        const tokens = estimateTokens(snippet);
        if (used + tokens > budget) continue;
        used += tokens;
        out.push({
          chunkId: r.id,
          sessionId: r.session_id,
          sessionTitle: r.session_title || 'Cuộc trò chuyện',
          turnId: r.turn_id,
          role: r.role,
          snippet,
          createdAt: r.created_at,
        });
      }
      return out;
    } catch {
      return [];
    }
  }

  listSessions(): RagSessionRow[] {
    const db = this.getDb();
    if (!db) return [];
    try {
      const rows = db
        .prepare(
          'SELECT session_id, namespace, MAX(session_title) AS session_title, COUNT(*) AS chunks, MAX(excluded) AS excluded, MAX(indexed_at) AS indexed_at ' +
            'FROM rag_chunks GROUP BY session_id ORDER BY indexed_at DESC LIMIT 200',
        )
        .all() as Array<{
        session_id: string;
        namespace: string;
        session_title: string | null;
        chunks: number;
        excluded: number;
        indexed_at: string;
      }>;
      return rows.map((r) => ({
        sessionId: r.session_id,
        namespace: r.namespace,
        sessionTitle: r.session_title || 'Cuộc trò chuyện',
        chunks: r.chunks,
        excluded: r.excluded === 1,
        indexedAt: r.indexed_at,
      }));
    } catch {
      return [];
    }
  }

  setExcluded(sessionId: string, excluded: boolean): { ok: boolean } {
    const db = this.getDb();
    if (!db || !sessionId) return { ok: false };
    try {
      db.prepare('UPDATE rag_chunks SET excluded = ? WHERE session_id = ?').run(excluded ? 1 : 0, sessionId);
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }

  deleteSession(sessionId: string): { ok: boolean } {
    const db = this.getDb();
    if (!db || !sessionId) return { ok: false };
    try {
      db.prepare('DELETE FROM rag_chunks_fts WHERE id IN (SELECT id FROM rag_chunks WHERE session_id = ?)').run(sessionId);
      db.prepare('DELETE FROM rag_chunks WHERE session_id = ?').run(sessionId);
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }

  clearAll(): { ok: boolean } {
    const db = this.getDb();
    if (!db) return { ok: false };
    try {
      db.exec('DELETE FROM rag_chunks_fts');
      db.exec('DELETE FROM rag_chunks');
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }

  stats(): RagStats {
    const db = this.getDb();
    if (!db) return { sessions: 0, chunks: 0, excludedSessions: 0 };
    try {
      const row = db
        .prepare(
          'SELECT COUNT(DISTINCT session_id) AS sessions, COUNT(*) AS chunks, ' +
            'COUNT(DISTINCT CASE WHEN excluded = 1 THEN session_id END) AS excluded_sessions FROM rag_chunks',
        )
        .get() as { sessions: number; chunks: number; excluded_sessions: number };
      return {
        sessions: row.sessions || 0,
        chunks: row.chunks || 0,
        excludedSessions: row.excluded_sessions || 0,
      };
    } catch {
      return { sessions: 0, chunks: 0, excludedSessions: 0 };
    }
  }
}
