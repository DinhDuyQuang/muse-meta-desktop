import type { AuditFacts } from '../shared/audit';
import type { VercelDeployment, VercelDomain, VercelEnvVar, VercelProject, VercelStatus, VercelTeam } from '../shared/vercel';
import { generatePkce, generateState, startLoopbackCallback } from './oauth-loopback';
import type { SecretStore } from './secret-store';

/**
 * Sign in with Vercel (OAuth 2.0 + PKCE S256, client auth `none`, rotating
 * refresh token) and Vercel REST API client (INT-02). Never returns plaintext
 * env var values to renderer. No `electron` import so unit tests run in Node.
 */

export interface VercelServiceDeps {
  secrets: SecretStore;
  openExternal: (url: string) => Promise<void>;
  audit: (facts: AuditFacts, ok: boolean, error?: string) => void;
  apiBase?: string;
  oauthBase?: string;
  redirectPort?: number;
}

export class VercelService {
  private readonly secrets: SecretStore;
  private readonly openExternal: (url: string) => Promise<void>;
  private readonly audit: (facts: AuditFacts, ok: boolean, error?: string) => void;
  private readonly apiBase: string;
  private readonly oauthBase: string;
  private readonly redirectPort: number;

  constructor(deps: VercelServiceDeps) {
    this.secrets = deps.secrets;
    this.openExternal = deps.openExternal;
    this.audit = deps.audit;
    this.apiBase = (deps.apiBase || 'https://api.vercel.com').replace(/\/+$/, '');
    this.oauthBase = (deps.oauthBase || 'https://vercel.com').replace(/\/+$/, '');
    this.redirectPort = deps.redirectPort ?? 0;
  }

  private token(): string | null {
    const t = this.secrets.get('vercel.token');
    return t.ok && t.value ? t.value : null;
  }

  async refreshAccessToken(): Promise<boolean> {
    const cid = this.secrets.get('vercel.clientId');
    const rt = this.secrets.get('vercel.refreshToken');
    if (!cid.ok || !cid.value || !rt.ok || !rt.value) return false;
    try {
      const res = await fetch(`${this.apiBase}/login/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          client_id: cid.value,
          refresh_token: rt.value,
        }),
      });
      if (!res.ok) return false;
      const json = (await res.json()) as { access_token?: string; refresh_token?: string };
      if (!json.access_token) return false;
      this.secrets.set({ name: 'vercel.token', value: json.access_token, kind: 'oauth-token' });
      if (json.refresh_token) {
        this.secrets.set({ name: 'vercel.refreshToken', value: json.refresh_token, kind: 'oauth-token' });
      }
      return true;
    } catch {
      return false;
    }
  }

  private async api<T>(path: string, init: RequestInit = {}, retry = true): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
    const tok = this.token();
    if (!tok) return { ok: false, status: 401, error: 'Chưa kết nối Vercel.' };
    try {
      const res = await fetch(`${this.apiBase}${path}`, {
        ...init,
        headers: {
          Authorization: `Bearer ${tok}`,
          ...(init.headers || {}),
        },
      });
      if (res.status === 401 && retry && (await this.refreshAccessToken())) {
        return this.api<T>(path, init, false);
      }
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        return { ok: false, status: res.status, error: body || `HTTP ${res.status}` };
      }
      const data = (await res.json()) as T;
      return { ok: true, data };
    } catch (e) {
      return { ok: false, status: 0, error: e instanceof Error ? e.message : String(e) };
    }
  }

  async connect(): Promise<{ ok: boolean; error?: string }> {
    const cid = this.secrets.get('vercel.clientId');
    if (!cid.ok || !cid.value) {
      return { ok: false, error: 'Chưa có vercel.clientId trong Cài đặt ▸ Bí mật.' };
    }
    const { verifier, challenge } = generatePkce();
    const state = generateState();
    const cb = await startLoopbackCallback({ port: this.redirectPort, path: '/callback', timeoutMs: 120_000 });
    try {
      const authUrl = new URL(`${this.oauthBase}/oauth/authorize`);
      authUrl.searchParams.set('client_id', cid.value);
      authUrl.searchParams.set('redirect_uri', cb.redirectUri);
      authUrl.searchParams.set('response_type', 'code');
      authUrl.searchParams.set('state', state);
      authUrl.searchParams.set('code_challenge', challenge);
      authUrl.searchParams.set('code_challenge_method', 'S256');

      const codeWait = cb.waitForCode(state);
      await this.openExternal(authUrl.toString());
      const { code } = await codeWait;

      const tokRes = await fetch(`${this.apiBase}/login/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: cid.value,
          code,
          redirect_uri: cb.redirectUri,
          code_verifier: verifier,
        }),
      });
      const tokJson = (await tokRes.json()) as { access_token?: string; refresh_token?: string; error?: string; error_description?: string };
      if (!tokJson.access_token) {
        const msg = tokJson.error_description || tokJson.error || 'Không đổi được token Vercel.';
        this.audit({ action: 'vercel: kết nối OAuth', risk: 'read' }, false, msg);
        return { ok: false, error: msg };
      }
      this.secrets.set({ name: 'vercel.token', value: tokJson.access_token, kind: 'oauth-token' });
      if (tokJson.refresh_token) {
        this.secrets.set({ name: 'vercel.refreshToken', value: tokJson.refresh_token, kind: 'oauth-token' });
      }
      this.audit({ action: 'vercel: kết nối OAuth', risk: 'read' }, true);
      return { ok: true };
    } catch (e) {
      cb.close();
      const msg = e instanceof Error ? e.message : String(e);
      this.audit({ action: 'vercel: kết nối OAuth', risk: 'read' }, false, msg);
      return { ok: false, error: msg };
    }
  }

  async status(): Promise<VercelStatus> {
    if (!this.token()) return { connected: false, restApiOk: false };
    const u = await this.api<{ user?: { username?: string; email?: string } }>('/v2/user');
    if (!u.ok) return { connected: false, restApiOk: false, error: u.error };
    const p = await this.api<{ projects?: unknown[] }>('/v9/projects?limit=1');
    return {
      connected: true,
      restApiOk: p.ok,
      username: u.data.user?.username,
      email: u.data.user?.email,
      error: p.ok ? undefined : `Token không gọi được REST API projects (${p.error}).`,
    };
  }

  async disconnect(): Promise<{ ok: boolean }> {
    const tok = this.token();
    if (tok) {
      try {
        await fetch(`${this.apiBase}/login/oauth/token/revoke`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token: tok }),
        });
      } catch {
        /* best effort revoke */
      }
    }
    this.secrets.remove('vercel.token');
    this.secrets.remove('vercel.refreshToken');
    this.audit({ action: 'vercel: ngắt kết nối', risk: 'write' }, true);
    return { ok: true };
  }

  private qTeam(teamId?: string): string {
    return teamId ? `teamId=${encodeURIComponent(teamId)}` : '';
  }

  async listTeams(): Promise<{ ok: boolean; teams: VercelTeam[]; error?: string }> {
    const r = await this.api<{ teams?: Array<{ id: string; slug: string; name: string }> }>('/v2/teams');
    if (!r.ok) return { ok: false, teams: [], error: r.error };
    return { ok: true, teams: r.data.teams || [] };
  }

  async listProjects(teamId?: string): Promise<{ ok: boolean; projects: VercelProject[]; error?: string }> {
    const qs = this.qTeam(teamId);
    const r = await this.api<{ projects?: Array<Record<string, any>> }>(`/v9/projects${qs ? `?${qs}` : ''}`);
    if (!r.ok) return { ok: false, projects: [], error: r.error };
    return {
      ok: true,
      projects: (r.data.projects || []).map((p) => ({
        id: p.id,
        name: p.name,
        framework: p.framework ?? null,
        updatedAt: p.updatedAt || 0,
      })),
    };
  }

  async listDeployments(projectId: string, teamId?: string): Promise<{ ok: boolean; deployments: VercelDeployment[]; error?: string }> {
    const params = new URLSearchParams({ projectId, limit: '20' });
    if (teamId) params.set('teamId', teamId);
    const r = await this.api<{ deployments?: Array<Record<string, any>> }>(`/v6/deployments?${params.toString()}`);
    if (!r.ok) return { ok: false, deployments: [], error: r.error };
    return {
      ok: true,
      deployments: (r.data.deployments || []).map((d) => ({
        uid: d.uid,
        name: d.name,
        url: d.url,
        state: d.state || d.readyState || 'UNKNOWN',
        target: d.target ?? null,
        createdAt: d.created || d.createdAt || 0,
      })),
    };
  }

  async getDeploymentLogs(deploymentId: string, teamId?: string): Promise<{ ok: boolean; lines: string[]; error?: string }> {
    const qs = this.qTeam(teamId);
    const r = await this.api<Array<{ text?: string; payload?: { text?: string } }>>(
      `/v2/deployments/${encodeURIComponent(deploymentId)}/events${qs ? `?${qs}` : ''}`,
    );
    if (!r.ok) return { ok: false, lines: [], error: r.error };
    const lines = Array.isArray(r.data) ? r.data.map((e) => e.text || e.payload?.text || '').filter(Boolean) : [];
    return { ok: true, lines };
  }

  async listDomains(projectId: string, teamId?: string): Promise<{ ok: boolean; domains: VercelDomain[]; error?: string }> {
    const qs = this.qTeam(teamId);
    const r = await this.api<{ domains?: Array<{ name: string; verified: boolean }> }>(
      `/v9/projects/${encodeURIComponent(projectId)}/domains${qs ? `?${qs}` : ''}`,
    );
    if (!r.ok) return { ok: false, domains: [], error: r.error };
    return { ok: true, domains: r.data.domains || [] };
  }

  /** Always masks `value` in main so plaintext env vars NEVER reach renderer. */
  async listEnvVars(projectId: string, teamId?: string): Promise<{ ok: boolean; envs: VercelEnvVar[]; error?: string }> {
    const qs = this.qTeam(teamId);
    const r = await this.api<{ envs?: Array<Record<string, any>> }>(
      `/v9/projects/${encodeURIComponent(projectId)}/env${qs ? `?${qs}` : ''}`,
    );
    if (!r.ok) return { ok: false, envs: [], error: r.error };
    return {
      ok: true,
      envs: (r.data.envs || []).map((e) => ({
        id: e.id,
        key: e.key,
        maskedValue: '••••••••',
        target: Array.isArray(e.target) ? e.target : [],
        type: e.type || 'encrypted',
      })),
    };
  }

  async redeploy(deploymentId: string, name: string, teamId?: string): Promise<{ ok: boolean; error?: string }> {
    const qs = this.qTeam(teamId);
    const r = await this.api(`/v13/deployments${qs ? `?${qs}` : ''}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deploymentId, name }),
    });
    this.audit({ action: 'vercel: redeploy', risk: 'deploy', target: `${name} (${deploymentId})` }, r.ok, r.ok ? undefined : r.error);
    return r.ok ? { ok: true } : { ok: false, error: r.error };
  }

  async rollback(projectId: string, deploymentId: string, teamId?: string): Promise<{ ok: boolean; error?: string }> {
    const qs = this.qTeam(teamId);
    const r = await this.api(`/v9/projects/${encodeURIComponent(projectId)}/rollback/${encodeURIComponent(deploymentId)}${qs ? `?${qs}` : ''}`, {
      method: 'POST',
    });
    this.audit({ action: 'vercel: rollback', risk: 'deploy', target: `${projectId} → ${deploymentId}` }, r.ok, r.ok ? undefined : r.error);
    return r.ok ? { ok: true } : { ok: false, error: r.error };
  }

  async upsertEnvVar(projectId: string, key: string, value: string, target: string[], teamId?: string): Promise<{ ok: boolean; error?: string }> {
    const qs = this.qTeam(teamId);
    const r = await this.api(`/v10/projects/${encodeURIComponent(projectId)}/env${qs ? `?${qs}` : ''}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, value, target, type: 'encrypted' }),
    });
    this.audit({ action: 'vercel: cập nhật biến môi trường', risk: 'write', target: `${projectId}:${key}` }, r.ok, r.ok ? undefined : r.error);
    return r.ok ? { ok: true } : { ok: false, error: r.error };
  }
}
