/**
 * Shared types for scoped project & general-chat cache summaries (CACHE-01).
 * No `node:*` or `electron` import.
 */

export interface ProjectSummary {
  scopeId: string;
  root: string;
  label: string;
  inputHash: string;
  generatedAt: string;
  kind: 'deterministic';
  tree: string[];
  manifest: Record<string, unknown> | null;
  readmeExcerpt: string;
}

export interface CacheScopeRow {
  scopeId: string;
  label: string;
  root: string;
  bytes: number;
  files: number;
  summary: ProjectSummary | null;
  stale: boolean;
}
