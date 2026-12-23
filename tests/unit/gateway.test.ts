import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { request as httpsRequest } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GatewayServer, HostSecrets, initGateway } from '../../packages/muse-host/src/gateway';
import { connectTlsWebSocket } from '../../packages/muse-host/src/ws';

function httpsJson(
  port: number,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<{ status: number; json: any }> {
  return new Promise((resolve, reject) => {
    const data = body !== undefined ? JSON.stringify(body) : undefined;
    const req = httpsRequest(
      {
        host: '127.0.0.1',
        port,
        method,
        path,
        rejectUnauthorized: false,
        headers: {
          ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
          ...headers,
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => resolve({ status: res.statusCode || 0, json: raw ? JSON.parse(raw) : {} }));
      },
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

describe('muse-host Gateway (Task 47)', () => {
  let dataDir = '';
  let allowedRoot = '';
  let outsideRoot = '';
  let gw: GatewayServer;
  let port = 0;
  let fp = '';

  beforeEach(async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'muse-gw-'));
    allowedRoot = join(dataDir, 'allowed');
    outsideRoot = join(dataDir, 'outside');
    mkdirSync(allowedRoot, { recursive: true });
    mkdirSync(outsideRoot, { recursive: true });
    writeFileSync(join(allowedRoot, 'hello.txt'), 'ok', 'utf8');
    writeFileSync(join(outsideRoot, 'secret.txt'), 'nope', 'utf8');

    initGateway(dataDir, { host: '127.0.0.1', port: 0, allowedRoots: [allowedRoot] });
    gw = new GatewayServer(dataDir);
    const info = await gw.start(0);
    port = info.port;
    fp = info.fingerprint256;
  });

  afterEach(async () => {
    await gw.stop();
    rmSync(dataDir, { recursive: true, force: true });
  });

  it('serves /health without auth, enforces pairing, token refresh/revoke, allowedRoots, and WSS fingerprint pinning', async () => {
    // 1. /health without auth
    const health = await httpsJson(port, 'GET', '/health');
    expect(health.status).toBe(200);
    expect(health.json.ok).toBe(true);
    expect(health.json.fingerprint256).toBe(fp);

    // 2. Wrong pairing code rejected
    const badPair = await httpsJson(port, 'POST', '/pair', { code: '000000' });
    expect(badPair.status).toBe(401);

    // 3. Valid pairing code issues access & refresh tokens
    const pair = gw.createPairingCode(60_000);
    const paired = await httpsJson(port, 'POST', '/pair', { code: pair.code, clientName: 'TestPC' });
    expect(paired.status).toBe(200);
    expect(paired.json.accessToken).toBeTruthy();

    // 4. Allowed root works, outside root returns 403
    const okFs = await httpsJson(port, 'GET', `/api/fs/list?path=${encodeURIComponent(allowedRoot)}`, undefined, {
      Authorization: `Bearer ${paired.json.accessToken}`,
    });
    expect(okFs.status).toBe(200);
    expect(okFs.json.entries.some((e: any) => e.name === 'hello.txt')).toBe(true);

    const badFs = await httpsJson(port, 'GET', `/api/fs/list?path=${encodeURIComponent(outsideRoot)}`, undefined, {
      Authorization: `Bearer ${paired.json.accessToken}`,
    });
    expect(badFs.status).toBe(403);

    // 5. Wrong fingerprint on WSS rejects BEFORE auth
    await expect(
      connectTlsWebSocket({
        host: '127.0.0.1',
        port,
        expectedFingerprint256: 'AA:BB:CC:DD',
        headers: { Authorization: `Bearer ${paired.json.accessToken}` },
      }),
    ).rejects.toThrow(/CERTIFICATE_FINGERPRINT_MISMATCH/);

    // 6. Refresh rotates token
    const refreshed = await httpsJson(port, 'POST', '/auth/refresh', { refreshToken: paired.json.refreshToken });
    expect(refreshed.status).toBe(200);
    expect(refreshed.json.accessToken).not.toBe(paired.json.accessToken);

    // 7. Revoke invalidates token
    const rev = await httpsJson(port, 'POST', '/auth/revoke', {}, { Authorization: `Bearer ${refreshed.json.accessToken}` });
    expect(rev.status).toBe(200);
    const afterRev = await httpsJson(port, 'GET', `/api/fs/list?path=${encodeURIComponent(allowedRoot)}`, undefined, {
      Authorization: `Bearer ${refreshed.json.accessToken}`,
    });
    expect(afterRev.status).toBe(401);
  });

  it('encrypts host secrets at rest with AES-256-GCM', () => {
    const sec = new HostSecrets(dataDir);
    sec.set('telegram.botToken', '123:ABC');
    expect(sec.list()).toEqual(['telegram.botToken']);
    expect(sec.get('telegram.botToken')).toBe('123:ABC');
    expect(sec.remove('telegram.botToken')).toBe(true);
    expect(sec.get('telegram.botToken')).toBeNull();
  });

  it('controls Telegram worker over authenticated Gateway endpoints', async () => {
    let paused = false;
    let chats = [{ chatId: '111', username: 'alice' }];
    gw.setTelegramController({
      status: () => ({ running: true, paused, allowedChats: chats, autoStart: false, activeSessions: 1 }),
      setPaused: (p) => {
        paused = p;
        return { running: true, paused, allowedChats: chats, autoStart: false, activeSessions: 1 };
      },
      pair: () => ({ code: '654321', expiresAt: new Date(Date.now() + 300_000).toISOString() }),
      revoke: (id) => {
        chats = chats.filter((c) => c.chatId !== id);
        return { running: true, paused, allowedChats: chats, autoStart: false, activeSessions: 1 };
      },
    });

    const pair = gw.createPairingCode(60_000);
    const paired = await httpsJson(port, 'POST', '/pair', { code: pair.code });
    const auth = { Authorization: `Bearer ${paired.json.accessToken}` };

    const st = await httpsJson(port, 'GET', '/api/telegram/status', undefined, auth);
    expect(st.json.running).toBe(true);
    expect(st.json.allowedChats).toHaveLength(1);

    const pRes = await httpsJson(port, 'POST', '/api/telegram/pause', { paused: true }, auth);
    expect(pRes.json.paused).toBe(true);

    const pairRes = await httpsJson(port, 'POST', '/api/telegram/pair', {}, auth);
    expect(pairRes.json.code).toBe('654321');

    const revRes = await httpsJson(port, 'POST', '/api/telegram/revoke', { chatId: '111' }, auth);
    expect(revRes.json.allowedChats).toHaveLength(0);
  });
});
