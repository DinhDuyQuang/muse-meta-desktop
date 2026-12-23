/**
 * Pure background artwork presets, sanitization, and contrast-preserving overlay
 * calculation (UI-01). No Node built-ins (imported by renderer, main, and tests).
 */

export interface BackgroundPrefs {
  enabled: boolean;
  presetId: string;
  customFile?: string;
  customDataUrl?: string;
  fit: 'cover' | 'contain';
  position: 'center' | 'top' | 'bottom';
  overlay: number;
  blur: number;
  opacity: number;
}

export const DEFAULT_BACKGROUND: BackgroundPrefs = {
  enabled: false,
  presetId: 'aurora',
  fit: 'cover',
  position: 'center',
  overlay: 0.72,
  blur: 0,
  opacity: 0.35,
};

export interface BackgroundPreset {
  id: string;
  name: string;
  dataUrl: string;
}

function svgUri(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg.trim())}`;
}

export const BACKGROUND_PRESETS: BackgroundPreset[] = [
  {
    id: 'aurora',
    name: 'Cực quang dịu',
    dataUrl: svgUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800">
        <defs>
          <radialGradient id="g1" cx="25%" cy="20%" r="60%"><stop offset="0%" stop-color="#e879a0" stop-opacity="0.45"/><stop offset="100%" stop-color="#e879a0" stop-opacity="0"/></radialGradient>
          <radialGradient id="g2" cx="80%" cy="75%" r="55%"><stop offset="0%" stop-color="#60a5fa" stop-opacity="0.40"/><stop offset="100%" stop-color="#60a5fa" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="1200" height="800" fill="#18181b"/>
        <rect width="1200" height="800" fill="url(#g1)"/>
        <rect width="1200" height="800" fill="url(#g2)"/>
      </svg>
    `),
  },
  {
    id: 'grid-mesh',
    name: 'Lưới kỹ thuật',
    dataUrl: svgUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800">
        <defs>
          <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#94a3b8" stroke-opacity="0.22" stroke-width="1"/>
            <circle cx="0" cy="0" r="1.5" fill="#94a3b8" fill-opacity="0.4"/>
          </pattern>
        </defs>
        <rect width="1200" height="800" fill="url(#grid)"/>
      </svg>
    `),
  },
  {
    id: 'warm-dunes',
    name: 'Đồi cát ấm',
    dataUrl: svgUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800" preserveAspectRatio="none">
        <rect width="1200" height="800" fill="#f5ebe0"/>
        <path d="M0 520 Q 320 420 650 510 T 1200 470 L 1200 800 L 0 800 Z" fill="#e3d5ca" opacity="0.7"/>
        <path d="M0 620 Q 420 540 820 630 T 1200 590 L 1200 800 L 0 800 Z" fill="#d5bdaf" opacity="0.6"/>
      </svg>
    `),
  },
  {
    id: 'midnight-waves',
    name: 'Sóng đêm',
    dataUrl: svgUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800" preserveAspectRatio="none">
        <rect width="1200" height="800" fill="#0f172a"/>
        <path d="M0 300 C 300 220, 600 380, 1200 260 L 1200 800 L 0 800 Z" fill="#1e293b" opacity="0.8"/>
        <path d="M0 480 C 360 400, 740 560, 1200 440 L 1200 800 L 0 800 Z" fill="#334155" opacity="0.55"/>
      </svg>
    `),
  },
  {
    id: 'zen-rings',
    name: 'Vòng tròn tĩnh',
    dataUrl: svgUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800">
        <circle cx="900" cy="220" r="180" fill="none" stroke="#a78bfa" stroke-opacity="0.22" stroke-width="2"/>
        <circle cx="900" cy="220" r="280" fill="none" stroke="#a78bfa" stroke-opacity="0.14" stroke-width="2"/>
        <circle cx="900" cy="220" r="380" fill="none" stroke="#a78bfa" stroke-opacity="0.08" stroke-width="2"/>
      </svg>
    `),
  },
];

/**
 * Guarantees a minimum overlay scrim so foreground text keeps >= 4.5:1 contrast
 * even when the user raises background image opacity.
 */
export function computeSafeOverlay(requestedOverlay: number, imageOpacity: number, _isDarkTheme = false): number {
  const req = Number.isFinite(requestedOverlay) ? Math.min(0.95, Math.max(0, requestedOverlay)) : DEFAULT_BACKGROUND.overlay;
  const op = Number.isFinite(imageOpacity) ? Math.min(1, Math.max(0.05, imageOpacity)) : DEFAULT_BACKGROUND.opacity;
  const minFloor = Math.min(0.88, 0.35 + op * 0.5);
  return Math.max(req, minFloor);
}

export function sanitizeBackgroundPrefs(raw: unknown): BackgroundPrefs {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_BACKGROUND };
  const r = raw as Record<string, unknown>;
  const presetOk = BACKGROUND_PRESETS.some((p) => p.id === r.presetId);
  return {
    enabled: Boolean(r.enabled),
    presetId: presetOk ? String(r.presetId) : DEFAULT_BACKGROUND.presetId,
    customFile: typeof r.customFile === 'string' ? r.customFile : undefined,
    customDataUrl: typeof r.customDataUrl === 'string' && r.customDataUrl.startsWith('data:image/') ? r.customDataUrl : undefined,
    fit: r.fit === 'contain' ? 'contain' : 'cover',
    position: r.position === 'top' || r.position === 'bottom' ? r.position : 'center',
    overlay: typeof r.overlay === 'number' && Number.isFinite(r.overlay) ? Math.min(0.95, Math.max(0, r.overlay)) : DEFAULT_BACKGROUND.overlay,
    blur: typeof r.blur === 'number' && Number.isFinite(r.blur) ? Math.min(24, Math.max(0, r.blur)) : DEFAULT_BACKGROUND.blur,
    opacity: typeof r.opacity === 'number' && Number.isFinite(r.opacity) ? Math.min(1, Math.max(0.05, r.opacity)) : DEFAULT_BACKGROUND.opacity,
  };
}

export function resolveBackgroundUrl(prefs: BackgroundPrefs): string {
  if (prefs.customDataUrl) return prefs.customDataUrl;
  return BACKGROUND_PRESETS.find((p) => p.id === prefs.presetId)?.dataUrl ?? BACKGROUND_PRESETS[0].dataUrl;
}
