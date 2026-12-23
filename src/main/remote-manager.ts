import { randomBytes } from 'node:crypto';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';
import type { TLSSocket } from 'node:tls';
import { normalizeFingerprint } from '../../packages/muse-host/src/ws';
import type { RemoteHost, RemoteProbeResult } from '../shared/remote';
import { WssTransport } from './msp-transport';
import { getPrefs, setPrefs } from './prefs';
import type { SecretStore } from './secret-store';

export interface RemoteRequestResult<T = any> {
  status: number;
  json: T;
}

function pinnedHttpsJson<T = any>(opts: {
  host: string;
  port: number;
  method: string;
  path: string;
  expectedFingerprint256?: string;
  body?: unknown;
  headers?: Record<string, string>;
  timeoutMs?: number;
}): Promise<{ status: number; json: T; peerFingerprint256: string }> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let peerFingerprint256 = '';
    const expected = opts.expectedFingerprint256 ? normalizeFingerprint(opts.expectedFingerprint256) : '';
    const payload = opts.body !== undefined ? JSON.stringify(opts.body) : '';

    const req = httpsRequest(
      {
        host: opts.host,
        port: opts.port,
        method: opts.method,
        path: opts.path,
        agent: false,
        rejectUnauthorized: false,
        ...(isIP(opts.host) ? {} : { servername: opts.host }),
        headers: {
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
          ...(opts.headers || {}),
        },
        timeout: opts.timeoutMs ?? 8000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          if (settled) return;
          settled = true;
          const bodyText = Buffer.concat(chunks).toString('utf8');
          let parsed: any = {};
          try {
            parsed = bodyText ? JSON.parse(bodyText) : {};
          } catch {
            parsed = { raw: bodyText };
          }
          resolve({ status: res.statusCode || 0, json: parsed as T, peerFingerprint256 });
        });
      },
    );

    req.on('socket', (sock: TLSSocket) => {
      sock.once('secureConnect', () => {
        const peer = sock.getPeerCertificate(true);
        peerFingerprint256 = peer?.fingerprint256 ? normalizeFingerprint(peer.fingerprint256) : '';
        if (expected && peerFingerprint256 !== expected) {
          settled = true;
          const err = new Error(`CERTIFICATE_FINGERPRINT_MISMATCH: expected ${expected}, got ${peerFingerprint256 || 'none'}`);
          req.destroy(err);
          reject(err);
        }
      });
    });

    req.on('timeout', () => {
      if (!settled) {
        settled = true;
        const err = new Error('Remote request timed out');
        req.destroy(err);
        reject(err);
      }
    });

    req.on('error', (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });

    if (payload) req.write(payload);
    req.end();
  });
}

export class RemoteManager {
  constructor(private readonly secrets: SecretStore) {}

  list(): { activeHostId: string; hosts: RemoteHost[] } {
    const r = getPrefs().remote;
    return { activeHostId: r?.activeHostId ?? '', hosts: r?.hosts ?? [] };
  }

  getActiveHost(): RemoteHost | null {
    const { activeHostId, hosts } = this.list();
    return hosts.find((h) => h.id === activeHostId) ?? hosts[0] ?? null;
  }

  async select(hostId: string): Promise<{ ok: boolean; error?: string }> {
    const { hosts } = this.list();
    if (!hosts.some((h) => h.id === hostId)) return { ok: false, error: 'Không tìm thấy máy chủ.' };
    await setPrefs({ remote: { activeHostId: hostId, hosts } });
    return { ok: true };
  }

  async probe(host: string, port: number): Promise<RemoteProbeResult> {
    const h = host.trim();
    if (!h || !Number.isInteger(port) || port < 1 || port > 65535) {
      return { ok: false, latencyMs: 0, error: 'Địa chỉ host hoặc cổng không hợp lệ.' };
    }
    const t0 = Date.now();
    try {
      const res = await pinnedHttpsJson<{ ok?: boolean; version?: string; fingerprint256?: string; telegramEnabled?: boolean }>({
        host: h,
        port,
        method: 'GET',
        path: '/health',
      });
      const latencyMs = Date.now() - t0;
      if (res.status !== 200 || !res.json?.ok) {
        return { ok: false, latencyMs, error: `Máy chủ trả HTTP ${res.status}` };
      }
      return {
        ok: true,
        latencyMs,
        version: res.json.version,
        fingerprint256: res.peerFingerprint256 || normalizeFingerprint(res.json.fingerprint256 || ''),
        telegramEnabled: !!res.json.telegramEnabled,
      };
    } catch (e) {
      return { ok: false, latencyMs: Date.now() - t0, error: e instanceof Error ? e.message : String(e) };
    }
  }

  async pair(req: {
    name: string;
    host: string;
    port: number;
    fingerprint256: string;
    code: string;
  }): Promise<{ ok: boolean; host?: RemoteHost; error?: string }> {
    const h = req.host.trim();
    const fp = normalizeFingerprint(req.fingerprint256);
    if (!h || !fp || !req.code.trim()) {
      return { ok: false, error: 'Thiếu thông tin host, fingerprint hoặc mã ghép nối.' };
    }
    const t0 = Date.now();
    try {
      const res = await pinnedHttpsJson<{
        ok?: boolean;
        accessToken?: string;
        refreshToken?: string;
        error?: string;
      }>({
        host: h,
        port: req.port,
        method: 'POST',
        path: '/pair',
        expectedFingerprint256: fp,
        body: { code: req.code.trim(), clientName: 'Muse Desktop' },
        headers: { 'X-Nonce': randomBytes(12).toString('hex') },
      });
      if (res.status !== 200 || !res.json?.ok || !res.json.accessToken || !res.json.refreshToken) {
        return { ok: false, error: res.json?.error || `Ghép nối thất bại (HTTP ${res.status}).` };
      }
      const id = randomBytes(6).toString('hex');
      const entry: RemoteHost = {
        id,
        name: req.name.trim() || `${h}:${req.port}`,
        host: h,
        port: req.port,
        fingerprint256: fp,
        addedAt: new Date().toISOString(),
        lastLatencyMs: Date.now() - t0,
      };
      this.secrets.set({ name: `remote.${id}.accessToken`, kind: 'remote-token', value: res.json.accessToken });
      this.secrets.set({ name: `remote.${id}.refreshToken`, kind: 'remote-token', value: res.json.refreshToken });

      const cur = this.list();
      await setPrefs({
        remote: {
          activeHostId: id,
          hosts: [...cur.hosts, entry],
        },
      });
      return { ok: true, host: entry };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }

  async remove(hostId: string): Promise<{ ok: boolean; error?: string }> {
    const cur = this.list();
    const target = cur.hosts.find((h) => h.id === hostId);
    if (!target) return { ok: false, error: 'Không tìm thấy máy chủ.' };
    const token = this.secrets.get(`remote.${hostId}.accessToken`);
    if (token.ok && token.value) {
      await pinnedHttpsJson({
        host: target.host,
        port: target.port,
        method: 'POST',
        path: '/auth/revoke',
        expectedFingerprint256: target.fingerprint256,
        headers: { Authorization: `Bearer ${token.value}` },
        body: {},
      }).catch(() => {});
    }
    this.secrets.remove(`remote.${hostId}.accessToken`);
    this.secrets.remove(`remote.${hostId}.refreshToken`);
    const nextHosts = cur.hosts.filter((h) => h.id !== hostId);
    const nextActive = cur.activeHostId === hostId ? nextHosts[0]?.id ?? '' : cur.activeHostId;
    await setPrefs({ remote: { activeHostId: nextActive, hosts: nextHosts } });
    return { ok: true };
  }

  async getAccessToken(hostId: string): Promise<string | null> {
    const acc = this.secrets.get(`remote.${hostId}.accessToken`);
    if (acc.ok && acc.value) return acc.value;
    return this.refreshAccessToken(hostId);
  }

  async refreshAccessToken(hostId: string): Promise<string | null> {
    const host = this.list().hosts.find((h) => h.id === hostId);
    const ref = this.secrets.get(`remote.${hostId}.refreshToken`);
    if (!host || !ref.ok || !ref.value) return null;
    try {
      const res = await pinnedHttpsJson<{ ok?: boolean; accessToken?: string; refreshToken?: string }>({
        host: host.host,
        port: host.port,
        method: 'POST',
        path: '/auth/refresh',
        expectedFingerprint256: host.fingerprint256,
        body: { refreshToken: ref.value },
      });
      if (res.status === 200 && res.json?.ok && res.json.accessToken && res.json.refreshToken) {
        this.secrets.set({ name: `remote.${hostId}.accessToken`, kind: 'remote-token', value: res.json.accessToken });
        this.secrets.set({ name: `remote.${hostId}.refreshToken`, kind: 'remote-token', value: res.json.refreshToken });
        return res.json.accessToken;
      }
    } catch {
      /* offline */
    }
    return null;
  }

  async authedJson<T = any>(hostId: string, method: string, path: string, body?: unknown): Promise<RemoteRequestResult<T>> {
    const host = this.list().hosts.find((h) => h.id === hostId);
    if (!host) throw new Error('Không tìm thấy máy chủ Remote.');
    let token = await this.getAccessToken(hostId);
    if (!token) throw new Error('Chưa có token truy cập máy chủ Remote.');

    let res = await pinnedHttpsJson<T>({
      host: host.host,
      port: host.port,
      method,
      path,
      expectedFingerprint256: host.fingerprint256,
      headers: { Authorization: `Bearer ${token}` },
      body,
    });
    if (res.status === 401) {
      const nextToken = await this.refreshAccessToken(hostId);
      if (nextToken) {
        token = nextToken;
        res = await pinnedHttpsJson<T>({
          host: host.host,
          port: host.port,
          method,
          path,
          expectedFingerprint256: host.fingerprint256,
          headers: { Authorization: `Bearer ${token}` },
          body,
        });
      }
    }
    return { status: res.status, json: res.json };
  }

  async createWssTransport(hostId?: string): Promise<WssTransport> {
    const host = hostId ? this.list().hosts.find((h) => h.id === hostId) : this.getActiveHost();
    if (!host) throw new Error('Chưa cấu hình máy chủ Remote nào.');
    const token = await this.getAccessToken(host.id);
    if (!token) throw new Error(`Không có token cho máy chủ "${host.name}".`);
    const transport = new WssTransport({
      host: host.host,
      port: host.port,
      fingerprint256: host.fingerprint256,
      token,
      path: '/msp',
    });
    await transport.connect();
    return transport;
  }

  async fsList(hostId: string, dirPath: string) {
    const r = await this.authedJson(hostId, 'GET', `/api/fs/list?path=${encodeURIComponent(dirPath)}`);
    return r.json;
  }

  async gitStatus(hostId: string, dirPath: string) {
    const r = await this.authedJson(hostId, 'GET', `/api/git/status?path=${encodeURIComponent(dirPath)}`);
    return r.json;
  }

  async gitDiff(hostId: string, dirPath: string, file: string, base = 'working') {
    const r = await this.authedJson(
      hostId,
      'GET',
      `/api/git/diff?path=${encodeURIComponent(dirPath)}&file=${encodeURIComponent(file)}&base=${encodeURIComponent(base)}`,
    );
    return r.json;
  }

  // Telegram remote control (Task 49)
  async telegramStatus(hostId: string) {
    try {
      const r = await this.authedJson(hostId, 'GET', '/api/telegram/status');
      return { offline: false, ...r.json };
    } catch (e) {
      return { offline: true, running: false, paused: false, allowedChats: [], autoStart: false, activeSessions: 0, error: e instanceof Error ? e.message : String(e) };
    }
  }

  async telegramPause(hostId: string, paused: boolean) {
    try {
      const r = await this.authedJson(hostId, 'POST', '/api/telegram/pause', { paused });
      return { offline: false, ...r.json };
    } catch (e) {
      return { offline: true, error: e instanceof Error ? e.message : String(e) };
    }
  }

  async telegramPair(hostId: string) {
    try {
      const r = await this.authedJson(hostId, 'POST', '/api/telegram/pair', {});
      return { offline: false, ...r.json };
    } catch (e) {
      return { offline: true, error: e instanceof Error ? e.message : String(e) };
    }
  }

  async telegramRevoke(hostId: string, chatId: string) {
    try {
      const r = await this.authedJson(hostId, 'POST', '/api/telegram/revoke', { chatId });
      return { offline: false, ...r.json };
    } catch (e) {
      return { offline: true, error: e instanceof Error ? e.message : String(e) };
    }
  }
}
