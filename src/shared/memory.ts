/**
 * Shared types and normalization for scoped long-term Memory (MEM-02, Task 31).
 * No `electron` import so unit tests run in Node.
 */

export type MemoryScope = 'global' | 'project' | 'general';

export interface MemoryItem {
  id: string;
  scope: MemoryScope;
  projectPath: string | null;
  title: string;
  content: string;
  source: string;
  pinned: boolean;
  enabled: boolean;
  excluded: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MemoryFilter {
  scope?: MemoryScope | 'all';
  projectPath?: string;
  q?: string;
}

export interface MemoryCreateInput {
  scope: MemoryScope;
  projectPath?: string | null;
  title: string;
  content: string;
  source?: string;
  pinned?: boolean;
}

export interface MemoryUpdatePatch {
  title?: string;
  content?: string;
  pinned?: boolean;
  enabled?: boolean;
  excluded?: boolean;
}

export interface MemorySelectRequest {
  scope: 'project' | 'general';
  projectPath?: string | null;
  query?: string;
  budgetTokens: number;
}

export function normProjectKey(p: string | null | undefined): string | null {
  if (!p || typeof p !== 'string') return null;
  const trimmed = p.trim().replace(/^\\\\\?\\/, '').replace(/\\/g, '/').replace(/\/+$/, '');
  return trimmed ? trimmed.toLowerCase() : null;
}

/** Builds a safe FTS5 MATCH expression from free-form user query text. */
export function buildFtsQuery(raw: string): string {
  const tokens = raw
    .trim()
    .split(/[^\p{L}\p{N}_]+/u)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)
    .slice(0, 8);
  if (!tokens.length) return '';
  return tokens.map((t) => `"${t}"*`).join(' OR ');
}
