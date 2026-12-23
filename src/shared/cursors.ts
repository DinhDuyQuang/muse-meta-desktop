/**
 * Pure SVG cursor packs, custom cursor validation, and CSS cursor helpers (UI-03).
 * No Node built-ins (imported by renderer, main, and tests).
 */

export type CursorRole = 'default' | 'pointer' | 'text' | 'wait' | 'grab' | 'resize';

export const CURSOR_ROLES: ReadonlyArray<{ id: CursorRole; label: string; fallback: string }> = [
  { id: 'default', label: 'Mặc định', fallback: 'default' },
  { id: 'pointer', label: 'Trỏ (nút/link)', fallback: 'pointer' },
  { id: 'text', label: 'Nhập chữ', fallback: 'text' },
  { id: 'wait', label: 'Đang chờ', fallback: 'wait' },
  { id: 'grab', label: 'Kéo thả', fallback: 'grab' },
  { id: 'resize', label: 'Đổi kích thước', fallback: 'ew-resize' },
];

export interface CursorAsset {
  dataUrl: string;
  hotX: number;
  hotY: number;
}

export interface CursorPrefs {
  enabled: boolean;
  packId: string;
  custom?: Partial<Record<CursorRole, CursorAsset>>;
}

export const DEFAULT_CURSOR_PREFS: CursorPrefs = {
  enabled: false,
  packId: 'none',
};

export interface CursorPack {
  id: string;
  name: string;
  roles: Record<CursorRole, CursorAsset>;
}

function svgCursor(svg: string, hotX = 4, hotY = 4): CursorAsset {
  return {
    dataUrl: `data:image/svg+xml;utf8,${encodeURIComponent(svg.trim())}`,
    hotX,
    hotY,
  };
}

function makePack(id: string, name: string, fill: string, stroke: string): CursorPack {
  return {
    id,
    name,
    roles: {
      default: svgCursor(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M4 3l14 10-6 1.5-3 6.5z" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/></svg>`, 4, 3),
      pointer: svgCursor(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="7" fill="${fill}" fill-opacity="0.85" stroke="${stroke}" stroke-width="2"/></svg>`, 12, 12),
      text: svgCursor(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M9 4h6M12 4v16M9 20h6" stroke="${fill}" stroke-width="2.2" stroke-linecap="round"/></svg>`, 12, 12),
      wait: svgCursor(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="${stroke}" stroke-width="2" stroke-dasharray="18 8"/></svg>`, 12, 12),
      grab: svgCursor(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/></svg>`, 12, 12),
      resize: svgCursor(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4" fill="none" stroke="${fill}" stroke-width="2" stroke-linecap="round"/></svg>`, 12, 12),
    },
  };
}

export const CURSOR_PACKS: CursorPack[] = [
  makePack('minimal-arrow', 'Tối giản (Đen/Trắng)', '#18181b', '#ffffff'),
  makePack('neon-ring', 'Neon Xanh', '#38bdf8', '#0f172a'),
  makePack('pixel-retro', 'Hồng Muse', '#e11d48', '#fff1f2'),
  makePack('precision-cross', 'Kỹ thuật Vàng', '#f59e0b', '#1c1917'),
  makePack('soft-dot', 'Tím Mềm', '#8b5cf6', '#faf5ff'),
];

export function cursorCssValue(dataUrl: string, hotX: number, hotY: number, fallback: string): string {
  const x = Math.max(0, Math.min(127, Math.round(hotX)));
  const y = Math.max(0, Math.min(127, Math.round(hotY)));
  return `url("${dataUrl}") ${x} ${y}, ${fallback}`;
}

export function validateCustomCursor(sizeBytes: number, width: number, height: number): { ok: boolean; error?: string } {
  if (sizeBytes <= 0 || sizeBytes > 128 * 1024) {
    return { ok: false, error: 'File con trỏ phải ≤ 128 KB.' };
  }
  if (width > 128 || height > 128 || width <= 0 || height <= 0) {
    return { ok: false, error: 'Kích thước con trỏ phải ≤ 128×128 px.' };
  }
  return { ok: true };
}

const VALID_PACK_IDS = new Set(CURSOR_PACKS.map((p) => p.id));
const VALID_ROLES = new Set<CursorRole>(CURSOR_ROLES.map((r) => r.id));

export function sanitizeCursorPrefs(raw: unknown): CursorPrefs {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...DEFAULT_CURSOR_PREFS };
  const r = raw as Record<string, unknown>;
  const packId = typeof r.packId === 'string' && (r.packId === 'none' || VALID_PACK_IDS.has(r.packId)) ? r.packId : 'none';
  const enabled = typeof r.enabled === 'boolean' ? r.enabled && packId !== 'none' : packId !== 'none';
  let custom: Partial<Record<CursorRole, CursorAsset>> | undefined;
  if (r.custom && typeof r.custom === 'object' && !Array.isArray(r.custom)) {
    const out: Partial<Record<CursorRole, CursorAsset>> = {};
    for (const [k, v] of Object.entries(r.custom as Record<string, unknown>)) {
      if (!VALID_ROLES.has(k as CursorRole) || !v || typeof v !== 'object' || Array.isArray(v)) continue;
      const a = v as Record<string, unknown>;
      if (typeof a.dataUrl !== 'string' || !a.dataUrl.startsWith('data:image/')) continue;
      const hotX = typeof a.hotX === 'number' && Number.isFinite(a.hotX) ? Math.max(0, Math.min(127, Math.round(a.hotX))) : 4;
      const hotY = typeof a.hotY === 'number' && Number.isFinite(a.hotY) ? Math.max(0, Math.min(127, Math.round(a.hotY))) : 4;
      out[k as CursorRole] = { dataUrl: a.dataUrl, hotX, hotY };
    }
    if (Object.keys(out).length > 0) custom = out;
  }
  return custom ? { enabled, packId, custom } : { enabled, packId };
}

export function cursorCssVars(prefs: CursorPrefs): Record<string, string> {
  if (!prefs.enabled || prefs.packId === 'none') return {};
  const pack = CURSOR_PACKS.find((p) => p.id === prefs.packId) ?? CURSOR_PACKS[0];
  const out: Record<string, string> = {};
  for (const role of CURSOR_ROLES) {
    const asset = prefs.custom?.[role.id] ?? pack.roles[role.id];
    out[`--cursor-${role.id}`] = cursorCssValue(asset.dataUrl, asset.hotX, asset.hotY, role.fallback);
  }
  return out;
}
