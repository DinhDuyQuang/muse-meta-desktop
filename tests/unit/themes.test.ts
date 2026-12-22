import { describe, expect, it } from 'vitest';
import { ACCENTS, MUSE_FAMILIES, MUSE_THEME_IDS, THEME_PAIRS, THEMES, TUI_THEME_IDS, resolveTheme, type Palette } from '../../src/shared/themes';

// WCAG 2.x contrast ratio between two #rrggbb colours.
const lum = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const PAIRS: [keyof Palette, keyof Palette][] = [
  ['fg', 'bg'],
  ['fg', 'surface'],
  ['muted', 'bg'],
  ['muted', 'surface'],
  ['accentFg', 'accent'],
  ['accent', 'bg'],
  ['accent', 'surface'],
  ['green', 'surface'],
  ['yellow', 'surface'],
  ['red', 'surface'],
  ['blue', 'surface'],
];

describe('Muse themes keep WCAG contrast >= 4.5:1', () => {
  const cases = MUSE_THEME_IDS.flatMap((id) => PAIRS.map(([a, b]) => [id, a, b] as const));
  it.each(cases)('%s: %s/%s', (id, a, b) => {
    const p = THEMES[id];
    expect(contrast(String(p[a]), String(p[b]))).toBeGreaterThanOrEqual(4.5);
  });
});

describe('accents keep WCAG contrast >= 4.5:1 on the Muse light and dark base', () => {
  const baseL = THEMES['muse-light'];
  const baseD = THEMES['muse-dark'];
  const cases = ACCENTS.flatMap((a) => [
    [a.id, 'light accentFg/accent', a.light.accentFg, a.light.accent],
    [a.id, 'light accent/bg', a.light.accent, baseL.bg],
    [a.id, 'light accent/surface', a.light.accent, baseL.surface],
    [a.id, 'dark accentFg/accent', a.dark.accentFg, a.dark.accent],
    [a.id, 'dark accent/bg', a.dark.accent, baseD.bg],
    [a.id, 'dark accent/surface', a.dark.accent, baseD.surface],
  ]);
  it.each(cases)('%s: %s', (_id, _label, x, y) => {
    expect(contrast(x, y)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('resolveTheme', () => {
  it('paired theme follows colorMode', () => {
    expect(resolveTheme({ theme: 'muse-light', colorMode: 'dark' }).id).toBe('muse-dark');
    expect(resolveTheme({ theme: 'muse-dark', colorMode: 'light' }).id).toBe('muse-light');
  });

  it('system + dark OS picks the dark variant', () => {
    expect(resolveTheme({ theme: 'muse-sea-light', colorMode: 'system', systemDark: true }).id).toBe('muse-sea-dark');
  });

  it('unpaired theme ignores colorMode', () => {
    expect(resolveTheme({ theme: 'dracula', colorMode: 'light' }).id).toBe('dracula');
  });

  it('cli follows tui.theme and ignores colorMode', () => {
    expect(resolveTheme({ theme: 'cli', colorMode: 'light', tuiTheme: 'tokyo-night' }).id).toBe('tokyo-night');
    expect(resolveTheme({ theme: 'cli', tuiTheme: 'nope' }).id).toBe('muse-light');
  });

  it('applies accent overrides', () => {
    const emerald = ACCENTS.find((a) => a.id === 'emerald')!;
    const sky = ACCENTS.find((a) => a.id === 'sky')!;
    expect(resolveTheme({ theme: 'muse-light', colorMode: 'light', accent: 'emerald' }).palette.accent).toBe(emerald.light.accent);
    expect(resolveTheme({ theme: 'muse-light', colorMode: 'dark', accent: 'sky' }).palette.accent).toBe(sky.dark.accent);
  });

  it('pairs every Muse family', () => {
    expect(MUSE_FAMILIES).toHaveLength(7);
    for (const f of MUSE_FAMILIES) {
      expect(THEME_PAIRS[f.lightId]).toBe(f.darkId);
      expect(THEME_PAIRS[f.darkId]).toBe(f.lightId);
    }
  });

  it('ships 24 TUI themes', () => {
    expect(TUI_THEME_IDS).toHaveLength(24);
  });
});
