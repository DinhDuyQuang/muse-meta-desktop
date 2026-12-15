/**
 * "Tự động" model mode: the input kinds Desktop tells apart before a turn and
 * the shipped model/effort per kind. Shared by main (prefs sanitize) and the
 * renderer (Settings ▸ Model, "Khôi phục mặc định").
 */

export type AutoKind = 'text' | 'code' | 'image' | 'video' | 'voice';

export const AUTO_KINDS: AutoKind[] = ['text', 'code', 'image', 'video', 'voice'];

export interface AutoRule {
  model: string;
  effort: string;
}

export interface AutoModelPrefs {
  enabled: boolean;
  rules: Record<AutoKind, AutoRule>;
}

/** Reasoning tiers MSP accepts (`ReasoningEffort`). */
export const REASONING_EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'];

/**
 * Quality first, from what the catalog serves (muse 1.4.28: wonder-1.0 is the
 * newest model, spark-1.3 the user's everyday default, item 15).
 */
export const DEFAULT_AUTO_RULES: Record<AutoKind, AutoRule> = {
  text: { model: 'muse-spark-1.3', effort: 'medium' },
  code: { model: 'muse-wonder-1.0', effort: 'high' },
  image: { model: 'muse-wonder-1.0', effort: 'medium' },
  video: { model: 'muse-wonder-1.0', effort: 'medium' },
  voice: { model: 'muse-spark-1.3', effort: 'medium' },
};

export function defaultAutoModel(): AutoModelPrefs {
  const rules = {} as Record<AutoKind, AutoRule>;
  for (const k of AUTO_KINDS) rules[k] = { ...DEFAULT_AUTO_RULES[k] };
  return { enabled: false, rules };
}

/** Coerces a loaded value: unknown kinds dropped, missing or invalid ones filled from the defaults. */
export function sanitizeAutoModel(v: unknown): AutoModelPrefs {
  const out = defaultAutoModel();
  if (!v || typeof v !== 'object') return out;
  const o = v as Record<string, unknown>;
  if (typeof o.enabled === 'boolean') out.enabled = o.enabled;
  const rules = o.rules && typeof o.rules === 'object' ? (o.rules as Record<string, unknown>) : {};
  for (const k of AUTO_KINDS) {
    const r = rules[k];
    if (!r || typeof r !== 'object') continue;
    const { model, effort } = r as Record<string, unknown>;
    if (typeof model === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:@/-]{0,120}$/.test(model)) out.rules[k].model = model;
    if (typeof effort === 'string' && REASONING_EFFORTS.includes(effort)) out.rules[k].effort = effort;
  }
  return out;
}
