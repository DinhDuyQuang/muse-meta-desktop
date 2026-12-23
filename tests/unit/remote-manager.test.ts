import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GatewayServer, initGateway } from '../../packages/muse-host/src/gateway';
import { RemoteManager } from '../../src/main/remote-manager';
import { SecretStore } from '../../src/main/secret-store';

let mockPrefs: any = { remote: { activeHostId: '', hosts: [] } };
vi.mock('../../src/main/prefs', () => ({
  getPrefs: () => mockPrefs,
  setPrefs: async (patch: any) => {
    mockPrefs = { ...mockPrefs, ...patch };
    return mockPrefs;
  },
}));

describe('RemoteManager (Task 48)', () => {
  let dir = '';
  let gw: GatewayServer;
  let port = 0;
  let fp = '';

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'muse-rm-'));
    mockPrefs = { remote: { activeHostId: '', hosts: [] } };
    initGateway(dir, { host: '127.0.0.1', port: 0, allowedRoots: [dir] });
    gw = new GatewayServer(dir);
    const info = await gw.start(0);
    port = info.port;
    fp = info.fingerprint256;
  });

  afterEach(async () => {
    await gw.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  it('probes latency & fingerprint, pairs into SecretStore, rejects wrong fingerprint, and revokes', async () => {
    const secrets = new SecretStore({
      filePath: join(dir, 'desktop-secrets.json'),
      cipher: {
        available: () => true,
        encrypt: (v) => Buffer.from(v, 'utf8').toString('base64'),
        decrypt: (v) => Buffer.from(v, 'base64').toString('utf8'),
      },
    });
    const rm = new RemoteManager(secrets);

    const probed = await rm.probe('127.0.0.1', port);
    expect(probed.ok).toBe(true);
    expect(probed.fingerprint256).toBe(fp);
    expect(probed.latencyMs).toBeGreaterThanOrEqual(0);

    // Wrong fingerprint must fail
    const badPair = await rm.pair({ name: 'Bad', host: '127.0.0.1', port, fingerprint256: '00:11:22', code: '123456' });
    expect(badPair.ok).toBe(false);
    expect(badPair.error).toContain('CERTIFICATE_FINGERPRINT_MISMATCH');

    // Valid pair
    const code = gw.createPairingCode(60_000).code;
    const paired = await rm.pair({ name: 'UbuntuSrv', host: '127.0.0.1', port, fingerprint256: fp, code });
    expect(paired.ok).toBe(true);
    const hostId = paired.host!.id;
    expect(secrets.get(`remote.${hostId}.accessToken`).ok).toBe(true);

    // Allowed fsList over pinned TLS
    const fsRes = await rm.fsList(hostId, dir);
    expect(fsRes.ok).toBe(true);

    // Revoke removes host and clears secrets
    const rev = await rm.remove(hostId);
    expect(rev.ok).toBe(true);
    expect(rm.list().hosts).toHaveLength(0);
    expect(secrets.get(`remote.${hostId}.accessToken`).ok).toBe(false);
  });
});
