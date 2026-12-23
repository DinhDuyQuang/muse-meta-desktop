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
