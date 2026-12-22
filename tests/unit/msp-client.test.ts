import { afterEach, describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { MspClient, RpcError, TransportError } from '../../src/main/msp-client';

const SERVER = resolve(__dirname, '../fixtures/fake-msp-server.mjs');

let client: MspClient | null = null;

function startClient(): MspClient {
  const c = new MspClient();
  c.start({ command: process.execPath, args: [SERVER], cwd: process.cwd(), env: { ...process.env } });
  client = c;
  return c;
}

function exited(c: MspClient): Promise<number | null> {
  return new Promise((r) => c.once('exit', (code: number | null) => r(code)));
}

afterEach(async () => {
  await client?.stop(500);
  client = null;
});

describe('MspClient correlation', () => {
  it('settles each request with its own answer when answers come out of order', async () => {
    const c = startClient();
    const slow = c.request<{ value: string }>('echo', { value: 'slow', delayMs: 150 });
    const fast = c.request<{ value: string }>('echo', { value: 'fast', delayMs: 0 });
    const mid = c.request<{ value: string }>('echo', { value: 'mid', delayMs: 60 });
    expect(c.pendingCount).toBe(3);
    await expect(fast).resolves.toEqual({ value: 'fast' });
    await expect(mid).resolves.toEqual({ value: 'mid' });
    await expect(slow).resolves.toEqual({ value: 'slow' });
    expect(c.pendingCount).toBe(0);
  });

  it('ignores an answer for an id it never sent', async () => {
    const c = startClient();
    await expect(c.request('ghost')).resolves.toEqual({ real: true });
  });

  it('turns JSON-RPC errors into RpcError with the server shape', async () => {
    const c = startClient();
    const e = await c.request('fail').catch((x) => x);
    expect(e).toBeInstanceOf(RpcError);
    expect((e as RpcError).shape).toMatchObject({ code: -32601, data: { kind: 'methodNotFound' } });
  });

  it('routes notifications and server requests apart from responses', async () => {
    const c = startClient();
    const notes: string[] = [];
    const requests: Array<[string, unknown]> = [];
    c.on('notification', (m: string) => notes.push(m));
    c.on('serverRequest', (m: string, _p: unknown, id: unknown) => requests.push([m, id]));
    await c.request('events');
    expect(notes).toEqual(['session/statusChanged']);
    expect(requests).toEqual([['approval/request', 'srv-1']]);
  });

  it('a timed-out request fails as `timeout`, and its late answer settles nothing else', async () => {
    const c = startClient();
    const e = await c.request('late', { delayMs: 300 }, 50).catch((x) => x);
    expect(e).toBeInstanceOf(TransportError);
    expect((e as TransportError).phase).toBe('timeout');
    expect((e as TransportError).timeoutMs).toBe(50);
    expect(c.pendingCount).toBe(0);
    // The late answer for the old id arrives while this one is pending.
    const next = c.request<{ value: string }>('echo', { value: 'next', delayMs: 400 });
    await expect(next).resolves.toEqual({ value: 'next' });
  });
});

describe('MspClient connection loss', () => {
  it('fails every pending request as `lost` when the host exits, and refuses new ones as `notSent`', async () => {
    const c = startClient();
    const waiting = c.request('silent');
    const dying = c.request('die', { code: 7 });
    const gone = exited(c);
    const [a, b] = await Promise.all([waiting.catch((x) => x), dying.catch((x) => x)]);
    for (const e of [a, b]) {
      expect(e).toBeInstanceOf(TransportError);
      expect((e as TransportError).phase).toBe('lost');
    }
    expect(await gone).toBe(7);
    expect(c.alive).toBe(false);
    const after = await c.request('echo', { value: 'x' }).catch((x) => x);
    expect(after).toBeInstanceOf(TransportError);
    expect((after as TransportError).phase).toBe('notSent');
  });

  it('kill() ends a host that stopped answering', async () => {
    const c = startClient();
    const hung = c.request('silent', {}, 0).catch((x) => x);
    const gone = exited(c);
    c.kill();
    await gone;
    expect(((await hung) as TransportError).phase).toBe('lost');
  });

  it('tracks activity for the idle heartbeat', async () => {
    const c = startClient();
    const before = c.lastActivityAt;
    await new Promise((r) => setTimeout(r, 20));
    await c.request('echo', { value: 1 });
    expect(c.lastActivityAt).toBeGreaterThan(before);
  });
});

describe('MspClient stderr', () => {
  it('keeps only redacted stderr lines', async () => {
    const c = startClient();
    const seen: string[] = [];
    c.on('stderr', (l: string) => seen.push(l));
    await c.request('stderr', { text: 'auth failed: Authorization: Bearer abcdef0123456789 (url https://x.test/?token=zzz)' });
    await new Promise((r) => setTimeout(r, 50));
    const line = c.stderr.find((l) => l.startsWith('auth failed'));
    expect(line).toBe('auth failed: Authorization: Bearer [redacted] (url https://x.test/?token=[redacted])');
    expect(seen).toContain(line);
    expect(c.stderr.join('\n')).not.toContain('abcdef0123456789');
  });
});
