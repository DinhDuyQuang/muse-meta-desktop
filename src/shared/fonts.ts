/**
 * Pure per-area typography config, Vietnamese-safe presets, and CSS variable
 * generator (UI-02). No Node built-ins (imported by renderer, main, and tests).
 */

export type FontArea = 'chat' | 'code' | 'composer' | 'sidebar' | 'panel' | 'heading';

export const FONT_AREAS: ReadonlyArray<{ id: FontArea; label: string }> = [
  { id: 'chat', label: 'Nội dung Chat' },
  { id: 'code', label: 'Code & Diff' },
  { id: 'composer', label: 'Khung soạn' },
  { id: 'sidebar', label: 'Sidebar' },
  { id: 'panel', label: 'Panel & Cài đặt' },
  { id: 'heading', label: 'Tiêu đề' },
];

export interface AreaFontConfig {
  family: string;
  sizePx: number;
  weight: number;
  lineHeight: number;
}

export interface FontPrefs {
  preset: string;
  areas: Record<FontArea, AreaFontConfig>;
}

export const FONT_FAMILY_CHOICES: ReadonlyArray<{ id: string; label: string; css: string }> = [
  { id: 'system', label: 'Mặc định hệ thống', css: "'Segoe UI Variable Text', 'Segoe UI', system-ui, -apple-system, sans-serif" },
  { id: 'Be Vietnam Pro', label: 'Be Vietnam Pro (Tiếng Việt)', css: "'Be Vietnam Pro', 'Segoe UI', system-ui, sans-serif" },
  { id: 'Inter', label: 'Inter', css: "'Inter', 'Segoe UI', system-ui, sans-serif" },
  { id: 'JetBrains Mono', label: 'JetBrains Mono', css: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace" },
  { id: 'Cascadia Code', label: 'Cascadia Code', css: "'Cascadia Code', 'JetBrains Mono', Consolas, monospace" },
  { id: 'Segoe UI', label: 'Segoe UI', css: "'Segoe UI', system-ui, sans-serif" },
  { id: 'Georgia', label: 'Georgia (Serif)', css: "Georgia, 'Times New Roman', serif" },
];

const DEFAULT_AREAS: Record<FontArea, AreaFontConfig> = {
  chat: { family: 'system', sizePx: 14, weight: 400, lineHeight: 1.55 },
  code: { family: 'JetBrains Mono', sizePx: 13, weight: 400, lineHeight: 1.5 },
  composer: { family: 'system', sizePx: 14, weight: 400, lineHeight: 1.45 },
  sidebar: { family: 'system', sizePx: 13, weight: 400, lineHeight: 1.4 },
  panel: { family: 'system', sizePx: 13, weight: 400, lineHeight: 1.45 },
  heading: { family: 'system', sizePx: 18, weight: 600, lineHeight: 1.3 },
};

export const FONT_PRESETS: ReadonlyArray<{ id: string; label: string; areas: Record<FontArea, AreaFontConfig> }> = [
  { id: 'default', label: 'Mặc định', areas: DEFAULT_AREAS },
  {
    id: 'vietnamese-clean',
    label: 'Tiếng Việt rõ nét (Be Vietnam Pro)',
    areas: {
      chat: { family: 'Be Vietnam Pro', sizePx: 14, weight: 400, lineHeight: 1.6 },
      code: { family: 'JetBrains Mono', sizePx: 13, weight: 400, lineHeight: 1.5 },
      composer: { family: 'Be Vietnam Pro', sizePx: 14, weight: 400, lineHeight: 1.5 },
      sidebar: { family: 'Be Vietnam Pro', sizePx: 13, weight: 400, lineHeight: 1.4 },
      panel: { family: 'Be Vietnam Pro', sizePx: 13, weight: 400, lineHeight: 1.45 },
      heading: { family: 'Be Vietnam Pro', sizePx: 18, weight: 600, lineHeight: 1.3 },
    },
  },
  {
    id: 'editorial',
    label: 'Đọc sâu (Inter + JetBrains Mono)',
    areas: {
      chat: { family: 'Inter', sizePx: 15, weight: 400, lineHeight: 1.65 },
      code: { family: 'JetBrains Mono', sizePx: 13, weight: 400, lineHeight: 1.55 },
      composer: { family: 'Inter', sizePx: 14, weight: 400, lineHeight: 1.5 },
      sidebar: { family: 'Inter', sizePx: 13, weight: 400, lineHeight: 1.4 },
      panel: { family: 'Inter', sizePx: 13, weight: 400, lineHeight: 1.45 },
      heading: { family: 'Inter', sizePx: 19, weight: 600, lineHeight: 1.3 },
    },
  },
  {
    id: 'compact-dev',
    label: 'Lập trình gọn (Cascadia Code)',
    areas: {
      chat: { family: 'system', sizePx: 13, weight: 400, lineHeight: 1.5 },
      code: { family: 'Cascadia Code', sizePx: 12, weight: 400, lineHeight: 1.45 },
      composer: { family: 'system', sizePx: 13, weight: 400, lineHeight: 1.4 },
      sidebar: { family: 'system', sizePx: 12, weight: 400, lineHeight: 1.35 },
      panel: { family: 'system', sizePx: 12, weight: 400, lineHeight: 1.4 },
      heading: { family: 'system', sizePx: 17, weight: 600, lineHeight: 1.25 },
    },
  },
];

export const DEFAULT_FONT_PREFS: FontPrefs = {
  preset: 'default',
  areas: JSON.parse(JSON.stringify(DEFAULT_AREAS)) as Record<FontArea, AreaFontConfig>,
};

const VALID_FAMILIES = new Set(FONT_FAMILY_CHOICES.map((f) => f.id));

export function sanitizeAreaFont(raw: unknown, fallback: AreaFontConfig): AreaFontConfig {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const r = raw as Record<string, unknown>;
  const family = typeof r.family === 'string' && VALID_FAMILIES.has(r.family) ? r.family : fallback.family;
  const sizePx = typeof r.sizePx === 'number' && Number.isFinite(r.sizePx) ? Math.min(28, Math.max(10, Math.round(r.sizePx))) : fallback.sizePx;
  const weight = typeof r.weight === 'number' && Number.isFinite(r.weight) ? Math.min(800, Math.max(300, Math.round(r.weight / 100) * 100)) : fallback.weight;
  const lineHeight = typeof r.lineHeight === 'number' && Number.isFinite(r.lineHeight) ? Math.min(2.2, Math.max(1.1, Math.round(r.lineHeight * 20) / 20)) : fallback.lineHeight;
  return { family, sizePx, weight, lineHeight };
}

export function sanitizeFontPrefs(raw: unknown): FontPrefs {
  if (!raw || typeof raw !== 'object') return JSON.parse(JSON.stringify(DEFAULT_FONT_PREFS)) as FontPrefs;
  const r = raw as Record<string, unknown>;
  const preset = typeof r.preset === 'string' && FONT_PRESETS.some((p) => p.id === r.preset) ? r.preset : 'custom';
  const rawAreas = (r.areas && typeof r.areas === 'object' ? r.areas : {}) as Record<string, unknown>;
  const areas = {} as Record<FontArea, AreaFontConfig>;
  for (const a of FONT_AREAS) {
    areas[a.id] = sanitizeAreaFont(rawAreas[a.id], DEFAULT_AREAS[a.id]);
  }
  return { preset, areas };
}

export function resolveFontFamilyCss(familyId: string): string {
  return FONT_FAMILY_CHOICES.find((f) => f.id === familyId)?.css ?? FONT_FAMILY_CHOICES[0].css;
}

export function fontCssVars(prefs: FontPrefs): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const a of FONT_AREAS) {
    const cfg = prefs.areas[a.id];
    vars[`--font-${a.id}-family`] = resolveFontFamilyCss(cfg.family);
    vars[`--font-${a.id}-size`] = `${cfg.sizePx}px`;
    vars[`--font-${a.id}-weight`] = String(cfg.weight);
    vars[`--font-${a.id}-lh`] = String(cfg.lineHeight);
  }
  return vars;
}
