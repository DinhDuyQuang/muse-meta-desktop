import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { generatePkce, generateState, startLoopbackCallback } from '../../src/main/oauth-loopback';

describe('oauth-loopback', () => {
  it('generates valid S256 PKCE verifier/challenge and state', () => {
    const { verifier, challenge } = generatePkce();
    const expected = createHash('sha256').update(verifier).digest('base64url');
    expect(challenge).toBe(expected);
    expect(generateState().length).toBeGreaterThanOrEqual(32);
  });

  it('receives code with matching state on 127.0.0.1 and rejects mismatched state', async () => {
    const state = generateState();
    const cb = await startLoopbackCallback({ timeoutMs: 5000 });
    const waiter = cb.waitForCode(state);

    const res = await fetch(`${cb.redirectUri}?code=abc123&state=${state}`);
    expect(res.status).toBe(200);
    await expect(waiter).resolves.toEqual({ code: 'abc123' });

    // Mismatched state rejects
    const cb2 = await startLoopbackCallback({ timeoutMs: 5000 });
    const waiter2 = cb2.waitForCode('expected-state');
    const [res2] = await Promise.all([
      fetch(`${cb2.redirectUri}?code=abc123&state=wrong-state`),
      expect(waiter2).rejects.toThrow(/state/i),
    ]);
    expect(res2.status).toBe(400);
  });
});
