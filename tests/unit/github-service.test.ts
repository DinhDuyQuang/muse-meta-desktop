import { createServer, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { GitHubService } from '../../src/main/github-service';
import { SecretStore, type SecretCipher } from '../../src/main/secret-store';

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

async function startMockGitHub() {
  let tokenValid = true;
  let merged = false;
  let closed = false;

  const server = createServer((req, res) => {
    const u = new URL(req.url || '/', 'http://127.0.0.1');
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      if (u.pathname === '/login/oauth/access_token') {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, string>;
        if (body.grant_type === 'urn:ietf:params:oauth:grant-type:device_code') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ access_token: 'gho_device_tok' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ access_token: 'gho_web_tok' }));
        return;
      }
      if (u.pathname === '/login/device/code') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ device_code: 'dev-1', user_code: 'ABCD-1234', verification_uri: 'https://github.com/login/device', interval: 0.2 }));
        return;
      }
      if (!tokenValid) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: 'Bad credentials' }));
        return;
      }
      if (u.pathname === '/user') {
        res.writeHead(200, { 'Content-Type': 'application/json', 'x-oauth-scopes': 'read:user, repo' });
        res.end(JSON.stringify({ login: 'octocat', name: 'The Octocat' }));
        return;
      }
      if (u.pathname === '/user/repos') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify([{ id: 1, full_name: 'octocat/hello', owner: { login: 'octocat' }, name: 'hello', private: false, default_branch: 'main', clone_url: 'https://github.com/octocat/hello.git', html_url: 'https://github.com/octocat/hello', updated_at: '2026-12-23T00:00:00Z' }]));
        return;
      }
      if (u.pathname === '/repos/octocat/hello/pulls') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify([{ number: 7, title: 'Fix bug', state: 'open', user: { login: 'dev' }, head: { ref: 'fix', sha: 'abc' }, base: { ref: 'main' }, html_url: 'https://github.com/octocat/hello/pull/7', updated_at: '2026-12-23T00:00:00Z' }]));
        return;
      }
      if (u.pathname === '/repos/octocat/hello/pulls/7/merge' && req.method === 'PUT') {
        merged = true;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ merged: true }));
        return;
      }
      if (u.pathname === '/repos/octocat/hello/issues/3' && req.method === 'PATCH') {
        closed = true;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ state: 'closed' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify([]));
    });
  });

  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  servers.push(server);
  const port = (server.address() as { port: number }).port;
  return {
    base: `http://127.0.0.1:${port}`,
    setTokenValid: (v: boolean) => {
      tokenValid = v;
    },
    getMerged: () => merged,
    getClosed: () => closed,
  };
}

describe('GitHubService', () => {
  it('connects via OAuth Web Flow, manages repos/PRs/issues, detects 401 expiry, and disconnects', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'muse-gh-'));
    temps.push(dir);
    const secrets = new SecretStore({ filePath: join(dir, 'secrets.json'), cipher, deviceId: 'd1' });
    secrets.set({ name: 'github.clientId', value: 'cid', kind: 'oauth-client' });
    secrets.set({ name: 'github.clientSecret', value: 'csec', kind: 'oauth-client' });

    const mock = await startMockGitHub();
    const audits: string[] = [];
    const gh = new GitHubService({
      secrets,
      apiBase: mock.base,
      oauthBase: mock.base,
      copyText: () => undefined,
      audit: (f, ok) => audits.push(`${f.action}:${ok}`),
      openExternal: async (url) => {
        const u = new URL(url);
        const cb = u.searchParams.get('redirect_uri')!;
        const state = u.searchParams.get('state')!;
        await fetch(`${cb}?code=code-99&state=${state}`);
      },
    });

    const c = await gh.connect();
    expect(c).toEqual({ ok: true, mode: 'web' });

    const st = await gh.status();
    expect(st.connected).toBe(true);
    expect(st.login).toBe('octocat');
    expect(st.readOnly).toBe(false);

    const repos = await gh.listRepos();
    expect(repos.repos[0].fullName).toBe('octocat/hello');

    const pulls = await gh.listPulls('octocat', 'hello');
    expect(pulls.pulls[0].number).toBe(7);

    expect((await gh.mergePull('octocat', 'hello', 7)).ok).toBe(true);
    expect(mock.getMerged()).toBe(true);
    expect((await gh.closeIssue('octocat', 'hello', 3)).ok).toBe(true);
    expect(mock.getClosed()).toBe(true);

    mock.setTokenValid(false);
    const expired = await gh.status();
    expect(expired.connected).toBe(false);
    expect(expired.expired).toBe(true);

    expect(gh.disconnect().ok).toBe(true);
    expect(audits.some((a) => a.includes('github: merge PR:true'))).toBe(true);
  });

  it('connects via Device Flow when clientSecret is absent and copies user_code', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'muse-gh-dev-'));
    temps.push(dir);
    const secrets = new SecretStore({ filePath: join(dir, 'secrets.json'), cipher, deviceId: 'd1' });
    secrets.set({ name: 'github.clientId', value: 'cid', kind: 'oauth-client' });

    const mock = await startMockGitHub();
    let copied = '';
    const gh = new GitHubService({
      secrets,
      apiBase: mock.base,
      oauthBase: mock.base,
      copyText: (t) => {
        copied = t;
      },
      audit: () => undefined,
      openExternal: async () => undefined,
    });

    const c = await gh.connect();
    expect(c.ok).toBe(true);
    expect(c.mode).toBe('device');
    expect(copied).toBe('ABCD-1234');
  });
});
