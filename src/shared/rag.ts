import { splitContextBlock } from './context-composer';
import { normProjectKey } from './memory';

/**
 * Pure namespace & deterministic chunking helpers for local FTS5 RAG
 * (MEM-03, Task 32). No `electron` import so unit tests run in Node.
 */

export interface RagMessageInput {
  turnId?: string | null;
  role: 'user' | 'assistant';
  text: string;
  createdAt?: string;
}

export interface RagIndexRequest {
  sessionId: string;
  namespace: string;
  title: string;
  messages: RagMessageInput[];
}

export interface RagSearchRequest {
  namespace: string;
  query: string;
  topK?: number;
  budgetTokens?: number;
  excludeSessionId?: string | null;
}

export interface RagHit {
  chunkId: string;
  sessionId: string;
  sessionTitle: string;
  turnId: string | null;
  role: string;
  snippet: string;
  createdAt: string;
}

export interface RagSessionRow {
  sessionId: string;
  namespace: string;
  sessionTitle: string;
  chunks: number;
  excluded: boolean;
  indexedAt: string;
}

export interface RagStats {
  sessions: number;
  chunks: number;
  excludedSessions: number;
}

export function ragNamespace(workspaceRoot: string | null | undefined, generalDir: string): string {
  const key = normProjectKey(workspaceRoot);
  const gen = normProjectKey(generalDir);
  if (!key || (gen && key === gen)) return 'global';
  return `project:${key}`;
}

/** Deterministic sliding chunker; strips `<muse-desktop-context>` so injected context is never re-indexed. */
export function chunkText(raw: string, maxChars = 800, overlap = 120): string[] {
  const { body } = splitContextBlock(raw || '');
  const clean = body.trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const chunks: string[] = [];
  const step = Math.max(100, maxChars - Math.min(overlap, Math.floor(maxChars / 2)));
  let pos = 0;
  while (pos < clean.length) {
    const slice = clean.slice(pos, pos + maxChars).trim();
    if (slice) chunks.push(slice);
    if (pos + maxChars >= clean.length) break;
    pos += step;
  }
  return chunks;
}
