import { createServer, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SecretStore, type SecretCipher } from '../../src/main/secret-store';
import { VercelService } from '../../src/main/vercel-service';

const temps: string[] = [];
const servers: Server[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await new Promise<void>((r) => s.close(() => r()));
  while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

const cipher: SecretCipher = {
  available: () => true,
  encrypt: (p) => Buffer.from(p, 'utf8').toString('base64'),
  decrypt: (e) => Buffer.from(e, 'base64').toString('utf8'),
};

async function startMockVercel() {
  let token = 'vc_tok_1';
  let revoked = false;
  let redeployed = false;

  const server = createServer((req, res) => {
    const u = new URL(req.url || '/', 'http://127.0.0.1');
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      if (u.pathname === '/login/oauth/token') {
        const body = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
        if (body.get('grant_type') === 'refresh_token') {
          token = 'vc_tok_2';
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ access_token: token, refresh_token: 'vc_ref_2' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ access_token: token, refresh_token: 'vc_ref_1' }));
        return;
      }
      if (u.pathname === '/login/oauth/token/revoke') {
        revoked = true;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
        return;
      }
      if (req.headers.authorization !== `Bearer ${token}`) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'unauthorized' }));
        return;
      }
      if (u.pathname === '/v2/user') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ user: { username: 'quang', email: 'q@example.com' } }));
        return;
      }
      if (u.pathname === '/v9/projects') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ projects: [{ id: 'prj_1', name: 'muse-web', framework: 'nextjs', updatedAt: 1 }] }));
        return;
      }
      if (u.pathname === '/v9/projects/prj_1/env') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ envs: [{ id: 'e1', key: 'DB_SECRET', value: 'SUPER_PLAINTEXT_SECRET', target: ['production'], type: 'encrypted' }] }));
        return;
      }
      if (u.pathname === '/v13/deployments' && req.method === 'POST') {
        redeployed = true;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ uid: 'dpl_2' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({}));
    });
  });

  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  servers.push(server);
  const port = (server.address() as { port: number }).port;
  return {
    base: `http://127.0.0.1:${port}`,
    expireAccess: () => {
      token = 'vc_tok_2';
    },
    isRevoked: () => revoked,
    isRedeployed: () => redeployed,
  };
}

describe('VercelService', () => {
  it('connects with PKCE S256 (no client secret), rotates refresh token, masks env vars, and revokes on disconnect', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'muse-vc-'));
    temps.push(dir);
    const secrets = new SecretStore({ filePath: join(dir, 'secrets.json'), cipher, deviceId: 'd1' });
    secrets.set({ name: 'vercel.clientId', value: 'vc_cid', kind: 'oauth-client' });

    const mock = await startMockVercel();
    const vc = new VercelService({
      secrets,
      apiBase: mock.base,
      oauthBase: mock.base,
      audit: () => undefined,
      openExternal: async (url) => {
        const u = new URL(url);
        expect(u.searchParams.get('code_challenge_method')).toBe('S256');
        const cb = u.searchParams.get('redirect_uri')!;
        const state = u.searchParams.get('state')!;
        await fetch(`${cb}?code=vc_code&state=${state}`);
      },
    });

    expect((await vc.connect()).ok).toBe(true);
    const st = await vc.status();
    expect(st.connected).toBe(true);
    expect(st.restApiOk).toBe(true);
    expect(st.username).toBe('quang');

    // Env vars NEVER return plaintext
    const envs = await vc.listEnvVars('prj_1');
    expect(envs.ok).toBe(true);
    expect(envs.envs[0].key).toBe('DB_SECRET');
    expect(envs.envs[0].maskedValue).toBe('••••••••');
    expect(JSON.stringify(envs)).not.toContain('SUPER_PLAINTEXT_SECRET');

    // Simulate expired access token -> refresh token rotates automatically
    mock.expireAccess();
    const projects = await vc.listProjects();
    expect(projects.ok).toBe(true);
    expect(projects.projects[0].name).toBe('muse-web');
    expect(secrets.get('vercel.refreshToken').value).toBe('vc_ref_2');

    expect((await vc.redeploy('dpl_1', 'muse-web')).ok).toBe(true);
    expect(mock.isRedeployed()).toBe(true);

    await vc.disconnect();
    expect(mock.isRevoked()).toBe(true);
    expect(secrets.get('vercel.token').ok).toBe(false);
  });
});
