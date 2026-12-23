import { describe, expect, it } from 'vitest';
import {
  CURSOR_PACKS,
  CURSOR_ROLES,
  cursorCssValue,
  cursorCssVars,
  DEFAULT_CURSOR_PREFS,
  validateCustomCursor,
} from '../../src/shared/cursors';

describe('custom cursor packs (UI-03)', () => {
  it('defaults to disabled and provides 5 packs covering all 6 roles', () => {
    expect(DEFAULT_CURSOR_PREFS.enabled).toBe(false);
    expect(CURSOR_PACKS).toHaveLength(5);
    for (const pack of CURSOR_PACKS) {
      for (const role of CURSOR_ROLES) {
        expect(pack.roles[role.id].dataUrl).toContain('data:image/svg+xml');
      }
    }
  });

  it('validates size <= 128 KB and dimensions <= 128px', () => {
    expect(validateCustomCursor(1024, 32, 32).ok).toBe(true);
    expect(validateCustomCursor(129 * 1024, 32, 32).ok).toBe(false);
    expect(validateCustomCursor(1024, 256, 32).ok).toBe(false);
  });

  it('generates CSS cursor values with clamped hotspots and fallback', () => {
    const val = cursorCssValue('data:image/svg+xml;utf8,abc', 12, 12, 'pointer');
    expect(val).toBe('url("data:image/svg+xml;utf8,abc") 12 12, pointer');
    expect(cursorCssVars(DEFAULT_CURSOR_PREFS)).toEqual({});
    const enabled = cursorCssVars({ enabled: true, packId: 'neon-ring' });
    expect(enabled['--cursor-default']).toContain('default');
    expect(enabled['--cursor-pointer']).toContain('pointer');
  });
});
