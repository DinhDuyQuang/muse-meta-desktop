import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { AuditFacts } from '../shared/audit';
import type {
  GitHubBranch,
  GitHubCheckRun,
  GitHubCommit,
  GitHubConnectResult,
  GitHubIssue,
  GitHubPull,
  GitHubRepo,
  GitHubStatus,
} from '../shared/github';
import { generatePkce, generateState, startLoopbackCallback } from './oauth-loopback';
import type { SecretStore } from './secret-store';

/**
 * GitHub OAuth Web Flow / Device Flow / PAT + read/write API client (INT-01).
 * Default scope is read-only (`read:user repo:status` / `public_repo` or `repo`
 * only when user elevates). No `electron` import so unit tests run in Node.
 */

export interface GitHubServiceDeps {
  secrets: SecretStore;
  openExternal: (url: string) => Promise<void>;
  copyText: (text: string) => void;
  audit: (facts: AuditFacts, ok: boolean, error?: string) => void;
  apiBase?: string;
  oauthBase?: string;
}

export class GitHubService {
  private readonly secrets: SecretStore;
  private readonly openExternal: (url: string) => Promise<void>;
  private readonly copyText: (text: string) => void;
  private readonly audit: (facts: AuditFacts, ok: boolean, error?: string) => void;
  private readonly apiBase: string;
  private readonly oauthBase: string;

  constructor(deps: GitHubServiceDeps) {
    this.secrets = deps.secrets;
    this.openExternal = deps.openExternal;
    this.copyText = deps.copyText;
    this.audit = deps.audit;
    this.apiBase = (deps.apiBase || 'https://api.github.com').replace(/\/+$/, '');
    this.oauthBase = (deps.oauthBase || 'https://github.com').replace(/\/+$/, '');
  }

  private token(): string | null {
    const t = this.secrets.get('github.token');
    return t.ok && t.value ? t.value : null;
  }

  private async api<T>(path: string, init: RequestInit = {}): Promise<{ ok: true; data: T; headers: Headers } | { ok: false; status: number; error: string }> {
    const tok = this.token();
    if (!tok) return { ok: false, status: 401, error: 'Chưa kết nối GitHub.' };
    try {
      const res = await fetch(`${this.apiBase}${path}`, {
        ...init,
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${tok}`,
          'User-Agent': 'Muse-Desktop',
          ...(init.headers || {}),
        },
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        return { ok: false, status: res.status, error: body || `HTTP ${res.status}` };
      }
      const data = (await res.json()) as T;
      return { ok: true, data, headers: res.headers };
    } catch (e) {
      return { ok: false, status: 0, error: e instanceof Error ? e.message : String(e) };
    }
  }

  async status(): Promise<GitHubStatus> {
    const tok = this.token();
    if (!tok) return { connected: false, scopes: [], readOnly: true };
    const r = await this.api<{ login: string; name?: string | null; avatar_url?: string }>('/user');
    if (!r.ok) {
      if (r.status === 401) {
        return { connected: false, scopes: [], readOnly: true, expired: true, error: 'Token GitHub đã hết hạn, hãy kết nối lại.' };
      }
      return { connected: false, scopes: [], readOnly: true, error: r.error };
    }
    const rawScopes = r.headers.get('x-oauth-scopes') || '';
    const scopes = rawScopes
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const hasWrite = scopes.some((s) => s === 'repo' || s === 'public_repo' || s === 'write:org');
    return {
      connected: true,
      login: r.data.login,
      name: r.data.name || undefined,
      avatarUrl: r.data.avatar_url,
      scopes,
      readOnly: !hasWrite,
    };
  }

  async connect(opts: { writeScope?: boolean } = {}): Promise<GitHubConnectResult> {
    const cid = this.secrets.get('github.clientId');
    if (!cid.ok || !cid.value) {
      return {
        ok: false,
        error: 'Chưa có github.clientId trong Cài đặt ▸ Bí mật. Hãy thêm github.clientId (và github.clientSecret nếu dùng Web flow) hoặc dán PAT.',
      };
    }
    const scope = opts.writeScope ? 'read:user repo' : 'read:user';
    const csec = this.secrets.get('github.clientSecret');

    if (csec.ok && csec.value) {
      // OAuth Web Flow (loopback 127.0.0.1 + PKCE + state)
      const { verifier, challenge } = generatePkce();
      const state = generateState();
      const cb = await startLoopbackCallback({ path: '/callback', timeoutMs: 120_000 });
      try {
        const authUrl = new URL(`${this.oauthBase}/login/oauth/authorize`);
        authUrl.searchParams.set('client_id', cid.value);
        authUrl.searchParams.set('redirect_uri', cb.redirectUri);
        authUrl.searchParams.set('scope', scope);
        authUrl.searchParams.set('state', state);
        authUrl.searchParams.set('code_challenge', challenge);
        authUrl.searchParams.set('code_challenge_method', 'S256');
        const codeWait = cb.waitForCode(state);
        await this.openExternal(authUrl.toString());

        const { code } = await codeWait;
        const tokenRes = await fetch(`${this.oauthBase}/login/oauth/access_token`, {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({
            client_id: cid.value,
            client_secret: csec.value,
            code,
            redirect_uri: cb.redirectUri,
            code_verifier: verifier,
          }),
        });
        const tokJson = (await tokenRes.json()) as { access_token?: string; error?: string; error_description?: string };
        if (!tokJson.access_token) {
          const msg = tokJson.error_description || tokJson.error || 'Không đổi được token GitHub.';
          this.audit({ action: 'github: kết nối OAuth', risk: 'read' }, false, msg);
          return { ok: false, error: msg };
        }
        this.secrets.set({ name: 'github.token', value: tokJson.access_token, kind: 'oauth-token' });
        this.audit({ action: 'github: kết nối OAuth', risk: 'read' }, true);
        return { ok: true, mode: 'web' };
      } catch (e) {
        cb.close();
        const msg = e instanceof Error ? e.message : String(e);
        this.audit({ action: 'github: kết nối OAuth', risk: 'read' }, false, msg);
        return { ok: false, error: msg };
      }
    }

    // Device Flow (no clientSecret needed)
    try {
      const devRes = await fetch(`${this.oauthBase}/login/device/code`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: cid.value, scope }),
      });
      const devJson = (await devRes.json()) as {
        device_code?: string;
        user_code?: string;
        verification_uri?: string;
        interval?: number;
        expires_in?: number;
        error?: string;
      };
      if (!devJson.device_code || !devJson.user_code || !devJson.verification_uri) {
        return { ok: false, error: devJson.error || 'Không khởi tạo được GitHub Device Flow.' };
      }
      this.copyText(devJson.user_code);
      await this.openExternal(devJson.verification_uri);

      const intervalMs = Math.max(200, (devJson.interval ?? 5) * 1000);
      const deadline = Date.now() + Math.min(120_000, (devJson.expires_in ?? 300) * 1000);
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, intervalMs));
        const pollRes = await fetch(`${this.oauthBase}/login/oauth/access_token`, {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({
            client_id: cid.value,
            device_code: devJson.device_code,
            grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
          }),
        });
        const pollJson = (await pollRes.json()) as { access_token?: string; error?: string };
        if (pollJson.access_token) {
          this.secrets.set({ name: 'github.token', value: pollJson.access_token, kind: 'oauth-token' });
          this.audit({ action: 'github: kết nối Device Flow', risk: 'read' }, true);
          return { ok: true, mode: 'device', userCode: devJson.user_code, verificationUri: devJson.verification_uri };
        }
        if (pollJson.error === 'authorization_pending' || pollJson.error === 'slow_down') continue;
        return { ok: false, error: pollJson.error || 'Device Flow bị từ chối.' };
      }
      return { ok: false, error: 'Hết thời gian chờ xác nhận GitHub Device Flow.' };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }

  async connectWithPat(token: string): Promise<GitHubConnectResult> {
    const clean = (token || '').trim();
    if (!clean) return { ok: false, error: 'Token không được trống.' };
    this.secrets.set({ name: 'github.token', value: clean, kind: 'oauth-token', note: 'PAT' });
    const st = await this.status();
    if (!st.connected) {
      this.secrets.remove('github.token');
      this.audit({ action: 'github: kết nối PAT', risk: 'read' }, false, st.error);
      return { ok: false, error: st.error || 'Token không hợp lệ.' };
    }
    this.audit({ action: 'github: kết nối PAT', risk: 'read', target: st.login }, true);
    return { ok: true, mode: 'pat' };
  }

  disconnect(): { ok: boolean } {
    const r = this.secrets.remove('github.token');
    this.audit({ action: 'github: ngắt kết nối', risk: 'write' }, r.ok, r.error);
    return { ok: r.ok };
  }

  async listRepos(): Promise<{ ok: boolean; repos: GitHubRepo[]; error?: string }> {
    const r = await this.api<Array<Record<string, any>>>('/user/repos?sort=updated&per_page=50');
    if (!r.ok) return { ok: false, repos: [], error: r.error };
    return {
      ok: true,
      repos: r.data.map((x) => ({
        id: x.id,
        fullName: x.full_name,
        owner: x.owner?.login || '',
        name: x.name,
        private: !!x.private,
        defaultBranch: x.default_branch || 'main',
        cloneUrl: x.clone_url,
        htmlUrl: x.html_url,
        description: x.description ?? null,
        updatedAt: x.updated_at,
      })),
    };
  }

  async listBranches(owner: string, repo: string): Promise<{ ok: boolean; branches: GitHubBranch[]; error?: string }> {
    const r = await this.api<Array<Record<string, any>>>(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches?per_page=50`);
    if (!r.ok) return { ok: false, branches: [], error: r.error };
    return {
      ok: true,
      branches: r.data.map((b) => ({ name: b.name, sha: b.commit?.sha || '', protected: !!b.protected })),
    };
  }

  async listCommits(owner: string, repo: string, branch?: string): Promise<{ ok: boolean; commits: GitHubCommit[]; error?: string }> {
    const q = branch ? `?sha=${encodeURIComponent(branch)}&per_page=30` : '?per_page=30';
    const r = await this.api<Array<Record<string, any>>>(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits${q}`);
    if (!r.ok) return { ok: false, commits: [], error: r.error };
    return {
      ok: true,
      commits: r.data.map((c) => ({
        sha: String(c.sha || '').slice(0, 7),
        message: String(c.commit?.message || '').split('\n')[0],
        author: c.commit?.author?.name || c.author?.login || '',
        date: c.commit?.author?.date || '',
      })),
    };
  }

  async listPulls(owner: string, repo: string): Promise<{ ok: boolean; pulls: GitHubPull[]; error?: string }> {
    const r = await this.api<Array<Record<string, any>>>(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls?state=open&per_page=30`);
    if (!r.ok) return { ok: false, pulls: [], error: r.error };
    return {
      ok: true,
      pulls: r.data.map((p) => ({
        number: p.number,
        title: p.title,
        state: p.state,
        user: p.user?.login || '',
        headRef: p.head?.ref || '',
        baseRef: p.base?.ref || '',
        headSha: p.head?.sha || '',
        htmlUrl: p.html_url,
        updatedAt: p.updated_at,
      })),
    };
  }

  async listIssues(owner: string, repo: string): Promise<{ ok: boolean; issues: GitHubIssue[]; error?: string }> {
    const r = await this.api<Array<Record<string, any>>>(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues?state=open&per_page=30`);
    if (!r.ok) return { ok: false, issues: [], error: r.error };
    return {
      ok: true,
      issues: r.data
        .filter((i) => !i.pull_request)
        .map((i) => ({
          number: i.number,
          title: i.title,
          state: i.state,
          user: i.user?.login || '',
          htmlUrl: i.html_url,
          updatedAt: i.updated_at,
        })),
    };
  }

  async listChecks(owner: string, repo: string, ref: string): Promise<{ ok: boolean; checks: GitHubCheckRun[]; error?: string }> {
    const r = await this.api<{ check_runs?: Array<Record<string, any>> }>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(ref)}/check-runs`,
    );
    if (!r.ok) return { ok: false, checks: [], error: r.error };
    return {
      ok: true,
      checks: (r.data.check_runs || []).map((c) => ({
        id: c.id,
        name: c.name,
        status: c.status,
        conclusion: c.conclusion ?? null,
        htmlUrl: c.html_url ?? null,
      })),
    };
  }

  async mergePull(owner: string, repo: string, number: number): Promise<{ ok: boolean; error?: string }> {
    const r = await this.api(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${number}/merge`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    this.audit({ action: 'github: merge PR', risk: 'write', target: `${owner}/${repo}#${number}` }, r.ok, r.ok ? undefined : r.error);
    return r.ok ? { ok: true } : { ok: false, error: r.error };
  }

  async closeIssue(owner: string, repo: string, number: number): Promise<{ ok: boolean; error?: string }> {
    const r = await this.api(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${number}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: 'closed' }),
    });
    this.audit({ action: 'github: đóng issue', risk: 'write', target: `${owner}/${repo}#${number}` }, r.ok, r.ok ? undefined : r.error);
    return r.ok ? { ok: true } : { ok: false, error: r.error };
  }

  cloneRepo(cloneUrl: string, parentDir: string, repoName: string): Promise<{ ok: boolean; path?: string; error?: string }> {
    if (!/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\.git)?$/i.test(cloneUrl)) {
      return Promise.resolve({ ok: false, error: 'URL clone không hợp lệ.' });
    }
    const safeName = basename(repoName).replace(/[^A-Za-z0-9_.-]/g, '') || 'repo';
    const target = join(parentDir, safeName);
    if (existsSync(target)) {
      return Promise.resolve({ ok: false, error: `Thư mục "${safeName}" đã tồn tại.` });
    }
    return new Promise((done) => {
      execFile('git', ['clone', '--', cloneUrl, target], { windowsHide: true, timeout: 120_000 }, (err, _out, stderr) => {
        const ok = !err;
        const msg = err ? stderr.trim() || err.message : undefined;
        this.audit({ action: 'github: clone repo', risk: 'write', target }, ok, msg);
        done(ok ? { ok: true, path: target } : { ok: false, error: msg });
      });
    });
  }
}
