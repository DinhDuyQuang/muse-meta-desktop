import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SecretStore, type SecretCipher } from '../../src/main/secret-store';

const temps: string[] = [];
afterEach(() => {
  while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

const mockCipher: SecretCipher = {
  available: () => true,
  encrypt: (p) => `ENC:${Buffer.from(p, 'utf8').toString('base64')}`,
  decrypt: (e) => {
    if (!e.startsWith('ENC:')) throw new Error('bad cipher');
    return Buffer.from(e.slice(4), 'base64').toString('utf8');
  },
};

describe('SecretStore', () => {
  it('encrypts, masks in list(), exposes to main get() and mcpEnvSecrets()', () => {
    const dir = mkdtempSync(join(tmpdir(), 'muse-sec-'));
    temps.push(dir);
    const filePath = join(dir, 'secrets.json');
    const store = new SecretStore({ filePath, cipher: mockCipher, deviceId: 'dev-1' });

    expect(store.set({ name: 'github.clientId', value: 'cid-123', kind: 'oauth-client' }).ok).toBe(true);
    expect(store.set({ name: 'mcp.env.MY_API_KEY', value: 'secret-val', kind: 'mcp-env' }).ok).toBe(true);
    expect(store.set({ name: 'telegram.botToken', value: '123:ABC', kind: 'bot-token' }).ok).toBe(true);

    const list = store.list();
    expect(list).toHaveLength(3);
    expect(list.every((s) => s.masked === '••••••••')).toBe(true);
    expect(JSON.stringify(list)).not.toContain('secret-val');
    expect(JSON.stringify(list)).not.toContain('cid-123');
    expect(list.find((s) => s.name === 'github.clientId')?.usedBy).toEqual(['GitHub']);

    expect(store.get('mcp.env.MY_API_KEY')).toEqual({ ok: true, value: 'secret-val', status: 'ok' });
    expect(store.mcpEnvSecrets()).toEqual({ MY_API_KEY: 'secret-val', TELEGRAM_BOT_TOKEN: '123:ABC' });
    expect(store.test('github.clientId').ok).toBe(true);

    const disk = readFileSync(filePath, 'utf8');
    expect(disk).not.toContain('secret-val');
  });

  it('auto-encrypts plaintext "value" entries on load and removes plaintext', () => {
    const dir = mkdtempSync(join(tmpdir(), 'muse-sec-auto-'));
    temps.push(dir);
    const filePath = join(dir, 'secrets.json');
    writeFileSync(
      filePath,
      JSON.stringify({
        schema_version: 1,
        deviceId: 'dev-1',
        secrets: {
          'vercel.clientId': { kind: 'oauth-client', value: 'plain-vc-id', createdAt: '2026-12-23T00:00:00Z' },
        },
      }),
      'utf8',
    );

    const store = new SecretStore({ filePath, cipher: mockCipher, deviceId: 'dev-1' });
    expect(store.get('vercel.clientId')).toEqual({ ok: true, value: 'plain-vc-id', status: 'ok' });
    const disk = readFileSync(filePath, 'utf8');
    expect(disk).not.toContain('plain-vc-id');
    expect(disk).toContain('"enc": "v1:');
  });

  it('refuses secrets from a different deviceId', () => {
    const dir = mkdtempSync(join(tmpdir(), 'muse-sec-dev-'));
    temps.push(dir);
    const filePath = join(dir, 'secrets.json');
    const s1 = new SecretStore({ filePath, cipher: mockCipher, deviceId: 'device-A' });
    s1.set({ name: 'github.token', value: 'gho_xxx', kind: 'oauth-token' });

    const s2 = new SecretStore({ filePath, cipher: mockCipher, deviceId: 'device-B' });
    expect(s2.get('github.token').status).toBe('wrong-device');
    expect(s2.list()[0].status).toBe('wrong-device');
    expect(s2.test('github.token').ok).toBe(false);
  });
});
