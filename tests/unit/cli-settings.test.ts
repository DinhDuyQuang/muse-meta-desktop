import { describe, expect, it } from 'vitest';
import { withProvider } from '../../src/shared/cli-settings';

// settings/writeMany: `model` needs `provider` (muse 1.4.28).
describe('withProvider', () => {
  it('adds provider before model', () => {
    const a = withProvider(
      [
        { keyPath: 'model', value: 'muse-spark-1.3' },
        { keyPath: 'reasoning_effort', value: 'medium' },
      ],
      'meta',
    );
    expect(a).toHaveLength(3);
    expect(a[0]).toMatchObject({ keyPath: 'provider', value: 'meta' });
  });

  it('leaves edits without model alone', () => {
    expect(withProvider([{ keyPath: 'reasoning_effort', value: 'low' }], 'meta')).toHaveLength(1);
  });

  it('keeps an explicit provider', () => {
    expect(
      withProvider(
        [
          { keyPath: 'provider', value: 'x' },
          { keyPath: 'model', value: 'm' },
        ],
        'meta',
      ),
    ).toHaveLength(2);
  });

  it('falls back to meta', () => {
    expect(withProvider([{ keyPath: 'model', value: 'm' }], null)[0].value).toBe('meta');
  });
});
