import { describe, expect, it } from 'vitest';
import {
  BACKGROUND_PRESETS,
  computeSafeOverlay,
  DEFAULT_BACKGROUND,
  resolveBackgroundUrl,
  sanitizeBackgroundPrefs,
} from '../../src/shared/background';

describe('background artwork & contrast (UI-01)', () => {
  it('provides 5 SVG presets and defaults to disabled', () => {
    expect(DEFAULT_BACKGROUND.enabled).toBe(false);
    expect(BACKGROUND_PRESETS).toHaveLength(5);
    for (const p of BACKGROUND_PRESETS) {
      expect(p.dataUrl.startsWith('data:image/svg+xml;utf8,')).toBe(true);
    }
  });

  it('auto-boosts overlay floor when image opacity is high to preserve contrast', () => {
    const lowOpacity = computeSafeOverlay(0.2, 0.2, false);
    const highOpacity = computeSafeOverlay(0.2, 1.0, false);
    expect(highOpacity).toBeGreaterThan(lowOpacity);
    expect(highOpacity).toBeGreaterThanOrEqual(0.8);
    expect(computeSafeOverlay(0.92, 0.3, true)).toBe(0.92);
  });

  it('sanitizes out-of-range values and unknown presets', () => {
    const s = sanitizeBackgroundPrefs({ enabled: true, presetId: 'nope', blur: 99, overlay: -1, opacity: 2, fit: 'contain' });
    expect(s.enabled).toBe(true);
    expect(s.presetId).toBe(DEFAULT_BACKGROUND.presetId);
    expect(s.blur).toBe(24);
    expect(s.overlay).toBe(0);
    expect(s.opacity).toBe(1);
    expect(s.fit).toBe('contain');
    expect(resolveBackgroundUrl(s)).toContain('data:image/svg+xml');
  });
});
