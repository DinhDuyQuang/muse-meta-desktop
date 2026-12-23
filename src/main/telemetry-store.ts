import type { DatabaseSync } from 'node:sqlite';
import { aggregateTelemetry, type TelemetrySnapshot, type TurnTelemetryRow } from '../shared/telemetry';

/**
 * Local per-turn token & latency telemetry in AppData SQLite (TOK-01,
 * migration v6 `turn_telemetry`). No `electron` import so unit tests run in Node.
 */

interface RawRow {
  id: string;
  session_id: string;
  turn_id: string;
  model_id: string | null;
  prompt_tokens: number;
  output_tokens: number;
  cached_tokens: number;
  reasoning_tokens: number;
  calls: number;
  retries: number;
  duration_ms: number | null;
  ttft_ms: number | null;
  terminal: string | null;
  created_at: string;
  updated_at: string;
}

function toRow(r: RawRow): TurnTelemetryRow {
  return {
    id: r.id,
    sessionId: r.session_id,
    turnId: r.turn_id,
    modelId: r.model_id,
    promptTokens: r.prompt_tokens,
    outputTokens: r.output_tokens,
    cachedTokens: r.cached_tokens,
    reasoningTokens: r.reasoning_tokens,
    calls: r.calls,
    retries: r.retries,
    durationMs: r.duration_ms,
    ttftMs: r.ttft_ms,
    terminal: r.terminal,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

const numOrZero = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);

export class TelemetryStore {
  constructor(private readonly getDb: () => DatabaseSync | null) {}

  recordStart(sessionId: string, turnId: string, now = new Date().toISOString()): void {
    const db = this.getDb();
    if (!db || !sessionId || !turnId) return;
    try {
      db.prepare(
        'INSERT OR IGNORE INTO turn_telemetry (id, session_id, turn_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      ).run(`${sessionId}:${turnId}`, sessionId, turnId, now, now);
    } catch {
      /* telemetry must never crash the host loop */
    }
  }

  recordTokenUsage(
    params: {
      sessionId?: unknown;
      turnId?: unknown;
      modelId?: unknown;
      reportedModelId?: unknown;
      promptTokens?: unknown;
      usage?: {
        inputTokens?: unknown;
        outputTokens?: unknown;
        cachedTokens?: unknown;
        reasoningTokens?: unknown;
        cacheReadTokens?: unknown;
      };
    },
    now = new Date().toISOString(),
  ): void {
    const db = this.getDb();
    if (!db || typeof params.sessionId !== 'string' || typeof params.turnId !== 'string') return;
    const sessionId = params.sessionId;
    const turnId = params.turnId;
    const id = `${sessionId}:${turnId}`;
    const model =
      typeof params.reportedModelId === 'string' && params.reportedModelId
        ? params.reportedModelId
        : typeof params.modelId === 'string' && params.modelId
          ? params.modelId
          : null;
    const u = params.usage ?? {};
    const pt = params.promptTokens !== undefined ? numOrZero(params.promptTokens) : numOrZero(u.inputTokens);
    const ot = numOrZero(u.outputTokens);
    const ct = u.cachedTokens !== undefined ? numOrZero(u.cachedTokens) : numOrZero(u.cacheReadTokens);
    const rt = numOrZero(u.reasoningTokens);

    try {
      db.prepare(
        'INSERT INTO turn_telemetry (id, session_id, turn_id, model_id, prompt_tokens, output_tokens, cached_tokens, reasoning_tokens, calls, created_at, updated_at) ' +
          'VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?) ' +
          'ON CONFLICT(id) DO UPDATE SET ' +
          'model_id = COALESCE(excluded.model_id, turn_telemetry.model_id), ' +
          'prompt_tokens = turn_telemetry.prompt_tokens + excluded.prompt_tokens, ' +
          'output_tokens = turn_telemetry.output_tokens + excluded.output_tokens, ' +
          'cached_tokens = turn_telemetry.cached_tokens + excluded.cached_tokens, ' +
          'reasoning_tokens = turn_telemetry.reasoning_tokens + excluded.reasoning_tokens, ' +
          'calls = turn_telemetry.calls + 1, ' +
          'updated_at = excluded.updated_at',
      ).run(id, sessionId, turnId, model, pt, ot, ct, rt, now, now);
    } catch {
      /* never throw */
    }
  }

  recordCompleted(
    params: {
      sessionId?: unknown;
      turnId?: unknown;
      durationMs?: unknown;
      timeToFirstTokenMs?: unknown;
      terminal?: unknown;
      retries?: unknown;
    },
    now = new Date().toISOString(),
  ): void {
    const db = this.getDb();
    if (!db || typeof params.sessionId !== 'string' || typeof params.turnId !== 'string') return;
    const sessionId = params.sessionId;
    const turnId = params.turnId;
    const id = `${sessionId}:${turnId}`;
    const dur = typeof params.durationMs === 'number' && Number.isFinite(params.durationMs) ? Math.round(params.durationMs) : null;
    const ttft = typeof params.timeToFirstTokenMs === 'number' && Number.isFinite(params.timeToFirstTokenMs) ? Math.round(params.timeToFirstTokenMs) : null;
    const terminal = typeof params.terminal === 'string' ? params.terminal : null;
    const retries = numOrZero(params.retries);

    try {
      db.prepare(
        'INSERT INTO turn_telemetry (id, session_id, turn_id, duration_ms, ttft_ms, terminal, retries, created_at, updated_at) ' +
          'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ' +
          'ON CONFLICT(id) DO UPDATE SET ' +
          'duration_ms = COALESCE(excluded.duration_ms, turn_telemetry.duration_ms), ' +
          'ttft_ms = COALESCE(excluded.ttft_ms, turn_telemetry.ttft_ms), ' +
          'terminal = COALESCE(excluded.terminal, turn_telemetry.terminal), ' +
          'retries = turn_telemetry.retries + excluded.retries, ' +
          'updated_at = excluded.updated_at',
      ).run(id, sessionId, turnId, dur, ttft, terminal, retries, now, now);
    } catch {
      /* never throw */
    }
  }

  onNotification(method: string, params: unknown): void {
    if (!params || typeof params !== 'object') return;
    const p = params as Record<string, unknown>;
    if (method === 'turn/started') {
      if (typeof p.sessionId === 'string' && typeof p.turnId === 'string') {
        this.recordStart(p.sessionId, p.turnId);
      }
      return;
    }
    if (method === 'session/tokenUsage') {
      this.recordTokenUsage(p as Parameters<TelemetryStore['recordTokenUsage']>[0]);
      return;
    }
    if (method === 'turn/completed') {
      this.recordCompleted(p as Parameters<TelemetryStore['recordCompleted']>[0]);
    }
  }

  snapshot(limit = 50): TelemetrySnapshot {
    const db = this.getDb();
    if (!db) {
      return { summary: aggregateTelemetry([]), recent: [] };
    }
    try {
      const cap = Math.max(1, Math.min(500, Math.round(limit)));
      const allRows = (db.prepare('SELECT * FROM turn_telemetry ORDER BY created_at DESC').all() as unknown as RawRow[]).map(toRow);
      return {
        summary: aggregateTelemetry(allRows),
        recent: allRows.slice(0, cap),
      };
    } catch {
      return { summary: aggregateTelemetry([]), recent: [] };
    }
  }

  clear(): { ok: boolean } {
    const db = this.getDb();
    if (!db) return { ok: false };
    try {
      db.exec('DELETE FROM turn_telemetry');
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }
}
