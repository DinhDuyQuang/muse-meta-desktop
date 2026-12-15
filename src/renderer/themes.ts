/**
 * Theme data lives in src/shared/themes.ts (also used by the main process);
 * this module only applies a palette and the appearance options to the DOM.
 */
import type { DesktopPrefs } from '../shared/ipc';
import type { Palette } from '../shared/themes';

export * from '../shared/themes';

export type Appearance = Pick<DesktopPrefs, 'density' | 'radius' | 'chatWidth' | 'reduceMotion' | 'fontScale'>;

export function applyPalette(p: Palette, look: Appearance): void {
  const root = document.documentElement;
  const r = root.style;
  const map: Record<string, string> = {
    '--bg': p.bg,
    '--panel': p.panel,
    '--surface': p.surface,
    '--surface2': p.surface2,
    '--border': p.border,
    '--fg': p.fg,
    '--muted': p.muted,
    '--accent': p.accent,
    '--accent-fg': p.accentFg,
    '--green': p.green,
    '--yellow': p.yellow,
    '--red': p.red,
    '--blue': p.blue,
    '--purple': p.purple,
  };
  for (const [k, v] of Object.entries(map)) r.setProperty(k, v);
  r.setProperty('--font-scale', String(look.fontScale || 1));
  root.dataset.light = p.light ? '1' : '0';
  root.dataset.density = look.density;
  root.dataset.radius = look.radius;
  root.dataset.chatWidth = look.chatWidth;
  if (look.reduceMotion) root.dataset.motion = 'reduce';
  else delete root.dataset.motion;
}
