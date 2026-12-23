/**
 * Shared types and usage labels for SecretStore and Integration connections
 * (Task 36). No `node:*` or `electron` import.
 */

export type SecretKind = 'oauth-client' | 'oauth-token' | 'bot-token' | 'remote-token' | 'mcp-env' | 'other';

export interface SecretMeta {
  name: string;
  kind: SecretKind;
  status: 'ok' | 'wrong-device' | 'unavailable';
  masked: '••••••••';
  createdAt: string;
  expiresAt?: string;
  note?: string;
  usedBy: string[];
}

export interface SecretSetRequest {
  name: string;
  value: string;
  kind: SecretKind;
  note?: string;
  expiresAt?: string;
}

export type IntegrationId = 'github' | 'vercel' | 'telegram';

export interface IntegrationLogEntry {
  at: string;
  level: 'info' | 'error';
  message: string;
}

export interface IntegrationStatus {
  id: IntegrationId;
  label: string;
  connected: boolean;
  account?: string;
  scope?: string;
  statusText: string;
  lastCheckedAt?: string;
  error?: string;
  logs: IntegrationLogEntry[];
}

export const SECRET_NAME_RE = /^[A-Za-z0-9._-]{1,128}$/;

export function secretUsage(name: string): string[] {
  const out: string[] = [];
  if (name.startsWith('github.')) out.push('GitHub');
  if (name.startsWith('vercel.')) out.push('Vercel');
  if (name.startsWith('telegram.')) out.push('Telegram');
  if (name.startsWith('remote.')) out.push('Remote Gateway');
  if (name.startsWith('mcp.env.')) out.push('MCP');
  return out.length ? out : ['Khác'];
}
