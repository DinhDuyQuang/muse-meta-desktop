/**
 * Pure types and path helpers for Remote Hosts (REMOTE-01).
 * No Node built-ins (imported by renderer, main, and tests).
 */

export interface RemoteHost {
  id: string;
  name: string;
  host: string;
  port: number;
  fingerprint256: string;
  addedAt: string;
  lastLatencyMs?: number;
}

export interface RemotePrefs {
  activeHostId: string;
  hosts: RemoteHost[];
}

export const DEFAULT_REMOTE_PREFS: RemotePrefs = {
  activeHostId: '',
  hosts: [],
};

export function sanitizeRemotePrefs(raw: unknown): RemotePrefs {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { activeHostId: '', hosts: [] };
  const r = raw as Record<string, unknown>;
  const activeHostId = typeof r.activeHostId === 'string' ? r.activeHostId : '';
  const hosts: RemoteHost[] = [];
  if (Array.isArray(r.hosts)) {
    for (const item of r.hosts) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const h = item as Record<string, unknown>;
      if (
        typeof h.id !== 'string' ||
        !h.id ||
        typeof h.name !== 'string' ||
        typeof h.host !== 'string' ||
        !h.host ||
        typeof h.fingerprint256 !== 'string' ||
        typeof h.addedAt !== 'string' ||
        typeof h.port !== 'number' ||
        !Number.isFinite(h.port)
      ) {
        continue;
      }
      const port = Math.round(h.port);
      if (port < 1 || port > 65535) continue;
      const entry: RemoteHost = {
        id: h.id,
        name: h.name,
        host: h.host,
        port,
        fingerprint256: h.fingerprint256,
        addedAt: h.addedAt,
      };
      if (typeof h.lastLatencyMs === 'number' && Number.isFinite(h.lastLatencyMs)) {
        entry.lastLatencyMs = Math.max(0, Math.round(h.lastLatencyMs));
      }
      hosts.push(entry);
    }
  }
  return { activeHostId, hosts };
}

export interface RemoteProbeResult {
  ok: boolean;
  latencyMs: number;
  version?: string;
  fingerprint256?: string;
  telegramEnabled?: boolean;
  error?: string;
}

export function parseRemoteProject(spec: string): { hostId: string; path: string } | null {
  if (!spec.startsWith('remote:')) return null;
  const rest = spec.slice('remote:'.length);
  const idx = rest.indexOf(':');
  if (idx <= 0) return null;
  const hostId = rest.slice(0, idx).trim();
  const path = rest.slice(idx + 1).trim();
  if (!hostId || !path) return null;
  return { hostId, path };
}

export function formatRemoteProject(hostId: string, path: string): string {
  return `remote:${hostId}:${path}`;
}
