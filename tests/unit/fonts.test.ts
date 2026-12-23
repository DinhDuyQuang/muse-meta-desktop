import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FONT_PREFS,
  FONT_AREAS,
  FONT_PRESETS,
  fontCssVars,
  sanitizeFontPrefs,
} from '../../src/shared/fonts';

describe('per-area fonts & presets (UI-02)', () => {
  it('generates CSS custom properties for all 6 areas', () => {
    const vars = fontCssVars(DEFAULT_FONT_PREFS);
    for (const a of FONT_AREAS) {
      expect(vars[`--font-${a.id}-family`]).toBeTruthy();
      expect(vars[`--font-${a.id}-size`]).toMatch(/px$/);
      expect(vars[`--font-${a.id}-weight`]).toBeTruthy();
      expect(vars[`--font-${a.id}-lh`]).toBeTruthy();
    }
  });

  it('clamps out-of-range size, weight, and line-height and falls back on unknown families', () => {
    const s = sanitizeFontPrefs({
      preset: 'unknown',
      areas: {
        code: { family: 'MaliciousFont', sizePx: 99, weight: 999, lineHeight: 0.5 },
      },
    });
    expect(s.preset).toBe('custom');
    expect(s.areas.code.family).toBe('JetBrains Mono');
    expect(s.areas.code.sizePx).toBe(28);
    expect(s.areas.code.weight).toBe(800);
    expect(s.areas.code.lineHeight).toBe(1.1);
  });

  it('includes Vietnamese-friendly Be Vietnam Pro preset', () => {
    const vn = FONT_PRESETS.find((p) => p.id === 'vietnamese-clean');
    expect(vn).toBeTruthy();
    expect(vn!.areas.chat.family).toBe('Be Vietnam Pro');
  });
});
