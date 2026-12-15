/**
 * "Tự động" model mode (item 18): before each turn Desktop classifies the
 * input and picks model + effort from the user's rules. Pure (unit-checked).
 */
import type { AutoKind, AutoRule } from '../shared/auto-model';

export interface AutoInput {
  text: string;
  images: number;
  videos: number;
  mentions: number;
  fromVoice: boolean;
}

export const KIND_LABEL: Record<AutoKind, string> = {
  text: 'Tin nhắn',
  code: 'Code',
  image: 'Ảnh',
  video: 'Video',
  voice: 'Giọng nói',
};

const CODE_WORDS = /\b(bug|bugs|implement|refactor|test|tests|build|deploy|function|class|error|exception|compile|debug|script|stack ?trace|regex|sql|api)\b/i;
// "xin lỗi" (sorry) is not a bug report.
const CODE_WORDS_VI = /(sửa lỗi|gỡ lỗi|(?<!xin )lỗi|viết code|viết mã|lập trình|mã nguồn)/i;
const FILE_NAME = /\b[\w.-]+\.(ts|tsx|js|jsx|mjs|cjs|py|rs|go|java|kt|cs|cpp|cc|c|h|hpp|rb|php|swift|json|ya?ml|toml|css|scss|html|sql|sh|ps1|bat|cmd)\b/i;
const STACK = /(^\s+at\s+\S+.*\(.*:\d+:\d+\)|Traceback \(most recent call last\)|\b\w+(Error|Exception): )/m;

/** Video > image > voice > code > text. */
export function classify(i: AutoInput): AutoKind {
  if (i.videos > 0) return 'video';
  if (i.images > 0) return 'image';
  if (i.fromVoice) return 'voice';
  const t = i.text || '';
  if (i.mentions > 0 || t.includes('```') || STACK.test(t) || CODE_WORDS.test(t) || CODE_WORDS_VI.test(t) || FILE_NAME.test(t) || t.length > 400) return 'code';
  return 'text';
}

interface CatalogLike {
  models: Array<{ modelId: string; variants?: unknown }>;
}

export interface AutoPick {
  kind: AutoKind;
  /** null: no usable model in the catalog, keep the session's model. */
  modelId: string | null;
  effort: string;
  /** The rule's model was not in model/list; the Desktop default was used. */
  fallback: boolean;
}

/**
 * The rule for `kind`; when the catalog does not serve its model, the
 * Desktop default model (or none). Effort is kept within the model's variants.
 */
export function pick(kind: AutoKind, rules: Record<AutoKind, AutoRule>, catalog: CatalogLike | null | undefined, fallback: AutoRule): AutoPick {
  const rule = rules[kind] || fallback;
  const models = catalog?.models;
  const has = (id: string) => !models || models.some((m) => m.modelId === id);
  let modelId: string | null = rule.model;
  let effort = rule.effort || fallback.effort;
  let usedFallback = false;
  if (!has(rule.model)) {
    usedFallback = true;
    modelId = has(fallback.model) ? fallback.model : null;
    effort = fallback.effort;
  }
  const row = modelId ? models?.find((m) => m.modelId === modelId) : undefined;
  // `variants` is an array, or an "unknown capability" object on some catalogs.
  if (row && Array.isArray(row.variants) && row.variants.length && !row.variants.includes(effort)) {
    effort = row.variants.includes('medium') ? 'medium' : String(row.variants[0]);
  }
  return { kind, modelId, effort, fallback: usedFallback };
}
