/**
 * Pure ContextComposer and Personalization profile helpers (MEM-01, Task 30).
 * No `electron` import so unit tests run in Node.
 */

export interface PersonalizationPrefs {
  enabled: boolean;
  instructions: string;
  tokenBudget: number;
}

export const MIN_CONTEXT_BUDGET = 200;
export const MAX_CONTEXT_BUDGET = 4000;
export const DEFAULT_CONTEXT_BUDGET = 1200;
export const MAX_INSTRUCTIONS_CHARS = 12_000;

export function defaultPersonalization(): PersonalizationPrefs {
  return {
    enabled: false,
    instructions: '',
    tokenBudget: DEFAULT_CONTEXT_BUDGET,
  };
}

export function sanitizePersonalization(raw: unknown): PersonalizationPrefs {
  const def = defaultPersonalization();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;
  const r = raw as Record<string, unknown>;
  const enabled = typeof r.enabled === 'boolean' ? r.enabled : def.enabled;
  const instructions = typeof r.instructions === 'string' ? r.instructions.slice(0, MAX_INSTRUCTIONS_CHARS) : def.instructions;
  const rawBudget = typeof r.tokenBudget === 'number' && Number.isFinite(r.tokenBudget) ? Math.round(r.tokenBudget) : def.tokenBudget;
  const tokenBudget = Math.max(MIN_CONTEXT_BUDGET, Math.min(MAX_CONTEXT_BUDGET, rawBudget));
  return { enabled, instructions, tokenBudget };
}

export type ContextKind = 'profile' | 'memory' | 'rag' | 'analysis';

export interface ContextBlockInput {
  kind: ContextKind;
  label: string;
  text: string;
  priority: number;
}

export interface ComposedContext {
  block: string;
  included: Array<{ kind: ContextKind; label: string; tokens: number; truncated: boolean }>;
  dropped: Array<{ kind: ContextKind; label: string; reason: 'empty' | 'duplicate' | 'budget' }>;
  totalTokens: number;
  budget: number;
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

const CONTEXT_OPEN = '<muse-desktop-context>';
const CONTEXT_CLOSE = '</muse-desktop-context>';

function escapeContextTags(s: string): string {
  return s.replace(/<\/muse-desktop-context/gi, '<\\/muse-desktop-context');
}

function normText(s: string): string {
  return s.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function composeContext(blocks: readonly ContextBlockInput[], budget: number): ComposedContext {
  const safeBudget = Math.max(MIN_CONTEXT_BUDGET, Math.min(MAX_CONTEXT_BUDGET, Math.round(budget || DEFAULT_CONTEXT_BUDGET)));
  const sorted = [...blocks].sort((a, b) => b.priority - a.priority);

  const included: ComposedContext['included'] = [];
  const dropped: ComposedContext['dropped'] = [];
  const sections: string[] = [];
  const seen = new Set<string>();
  let usedTokens = 0;

  for (const b of sorted) {
    const clean = escapeContextTags(b.text.trim());
    if (!clean) {
      dropped.push({ kind: b.kind, label: b.label, reason: 'empty' });
      continue;
    }
    const key = normText(clean);
    if (seen.has(key)) {
      dropped.push({ kind: b.kind, label: b.label, reason: 'duplicate' });
      continue;
    }

    const header = `## ${b.label}`;
    const section = `${header}\n${clean}`;
    const tokens = estimateTokens(section);
    const remaining = safeBudget - usedTokens;

    if (tokens <= remaining) {
      seen.add(key);
      sections.push(section);
      included.push({ kind: b.kind, label: b.label, tokens, truncated: false });
      usedTokens += tokens;
    } else if (remaining >= 40) {
      const maxChars = Math.max(20, (remaining - estimateTokens(header) - 4) * 4);
      const cut = clean.slice(0, maxChars).trimEnd() + '…';
      const truncatedSection = `${header}\n${cut}`;
      const actualTokens = estimateTokens(truncatedSection);
      seen.add(key);
      sections.push(truncatedSection);
      included.push({ kind: b.kind, label: b.label, tokens: actualTokens, truncated: true });
      usedTokens += actualTokens;
    } else {
      dropped.push({ kind: b.kind, label: b.label, reason: 'budget' });
    }
  }

  const block = sections.length ? `${CONTEXT_OPEN}\n${sections.join('\n\n')}\n${CONTEXT_CLOSE}` : '';
  return { block, included, dropped, totalTokens: usedTokens, budget: safeBudget };
}

export function injectContext(promptText: string, composed: ComposedContext): string {
  if (!composed.block) return promptText;
  return promptText ? `${composed.block}\n\n${promptText}` : composed.block;
}

/** Splits a leading `<muse-desktop-context>...</muse-desktop-context>` block from user message text. */
export function splitContextBlock(text: string): { context: string | null; body: string } {
  if (!text || !text.startsWith(CONTEXT_OPEN)) return { context: null, body: text };
  const end = text.indexOf(CONTEXT_CLOSE, CONTEXT_OPEN.length);
  if (end < 0) return { context: null, body: text };
  const inner = text.slice(CONTEXT_OPEN.length, end).trim();
  const body = text.slice(end + CONTEXT_CLOSE.length).replace(/^\s+/, '');
  return { context: inner || null, body };
}
