import { redact } from './redact';
import { reviewMcp } from './extension-risk';
import type { McpSaveRequest } from './ipc';

/**
 * Audit records for actions that change data, permissions or run commands
 * (CORE-03). Pure: the file side lives in src/main/audit-log.ts.
 *
 * What is kept is chosen per action and every string goes through
 * `redact()`, so a record never carries a token, a prompt or file content.
 */

/** How far a confirmed action reaches. */
export type Risk = 'read' | 'write' | 'execute' | 'deploy';

export const RISK_LABEL: Record<Risk, string> = {
  read: 'Chỉ đọc',
  write: 'Ghi dữ liệu',
  execute: 'Chạy lệnh hoặc mã',
  deploy: 'Triển khai',
};

/** Who started it: a click, Desktop's own one-time setup, or an edit of userSettings.json outside the app. */
export type AuditOrigin = 'user' | 'app' | 'file';

export interface AuditEntry {
  /** ISO 8601 time. */
  at: string;
  /** Stable name of the action (`muse mcp add-json`, `settings/writeMany`, `prefs.hostFlags`…). */
  action: string;
  risk: Risk;
  ok: boolean;
  origin: AuditOrigin;
  /** What it acted on (session id, server name, project path…). */
  target?: string;
  details?: string[];
  error?: string;
}

/** What the caller knows about an action before its outcome. */
export type AuditFacts = Pick<AuditEntry, 'action' | 'risk'> & Partial<Pick<AuditEntry, 'target' | 'details' | 'origin'>>;

export const AUDIT_FIELD_MAX = 400;
export const AUDIT_DETAILS_MAX = 20;

function clip(s: string): string {
  const r = redact(s).replace(/[\r\n]+/g, ' ');
  return r.length > AUDIT_FIELD_MAX ? r.slice(0, AUDIT_FIELD_MAX - 1) + '…' : r;
}

/** Redacts and bounds every string; drops empty optional fields. */
export function sanitizeAuditEntry(e: AuditEntry): AuditEntry {
  const out: AuditEntry = {
    at: e.at,
    action: clip(e.action),
    risk: e.risk,
    ok: e.ok,
    origin: e.origin,
  };
  if (e.target) out.target = clip(e.target);
  const details = (e.details || []).filter((d) => typeof d === 'string' && d).slice(0, AUDIT_DETAILS_MAX).map(clip);
  if (details.length) out.details = details;
  if (e.error) out.error = clip(e.error);
  return out;
}

/** One JSONL line (no trailing newline). */
export function auditLine(e: AuditEntry): string {
  return JSON.stringify(sanitizeAuditEntry(e));
}

/** Parses one JSONL line; anything else (partial write, foreign text) is skipped. */
export function parseAuditLine(line: string): AuditEntry | null {
  const t = line.trim();
  if (!t) return null;
  try {
    const v = JSON.parse(t) as Partial<AuditEntry>;
    if (!v || typeof v !== 'object' || typeof v.at !== 'string' || typeof v.action !== 'string' || typeof v.ok !== 'boolean') return null;
    if (v.risk !== 'read' && v.risk !== 'write' && v.risk !== 'execute' && v.risk !== 'deploy') return null;
    return v as AuditEntry;
  } catch {
    return null;
  }
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

/**
 * Audit facts of an MCP save: stdio servers run a process, HTTP servers
 * receive data. The command line is kept with credentials in its arguments
 * masked; env and header values are never kept.
 */
export function auditForMcpSave(req: Pick<McpSaveRequest, 'name' | 'oldName' | 'scope' | 'json'>): Partial<AuditFacts> {
  let config: Record<string, unknown> = {};
  try {
    const v = JSON.parse(String(req?.json ?? ''));
    if (v && typeof v === 'object' && !Array.isArray(v)) config = v;
  } catch {
    /* the CLI rejects it; the audit entry records the failure */
  }
  const review = reviewMcp(config);
  return {
    risk: review.transport === 'http' ? 'write' : 'execute',
    target: String(req?.name ?? ''),
    details: [`phạm vi ${req?.scope === 'project' ? 'project' : 'user'}`, ...(req?.oldName && req.oldName !== req.name ? [`đổi tên từ ${req.oldName}`] : []), `${review.transport}: ${review.maskedSummary}`],
  };
}

/**
 * MSP methods kept in the audit log and the parameters worth keeping. Turns
 * and reads are left out (no prompt text, no file content in the log).
 * Values of settings writes are left out too: only the key paths.
 */
export function auditForMethod(method: string, params: unknown): AuditFacts | null {
  const p = (params && typeof params === 'object' ? params : {}) as Record<string, unknown>;
  const target = str(p.sessionId);
  switch (method) {
    case 'settings/writeValue':
      return { action: method, risk: 'write', details: [`khoá ${str(p.keyPath) ?? '?'}`] };
    case 'settings/writeMany': {
      const edits = Array.isArray(p.edits) ? p.edits : [];
      return { action: method, risk: 'write', details: edits.map((e) => `khoá ${str((e as Record<string, unknown>)?.keyPath) ?? '?'}`) };
    }
    case 'skill/setActivation':
      return { action: method, risk: 'write', target: str(p.selector), details: [`trạng thái ${str(p.activation) ?? '?'}`, `phạm vi ${str(p.scope) ?? '?'}`] };
    case 'account/loginStart':
    case 'account/loginCancel':
    case 'account/logout':
      return { action: method, risk: 'write' };
    case 'feedback/submit':
      return { action: method, risk: 'write', target, details: [`loại ${str(p.classification) ?? '?'}`, p.withFiles === true ? 'kèm file chẩn đoán' : 'không kèm file'] };
    case 'session/setApprovalMode':
      return { action: method, risk: p.mode === 'allowAll' ? 'execute' : 'write', target, details: [`chế độ ${str(p.mode) ?? '?'}`] };
    case 'session/setPermissionProfile':
      return { action: method, risk: 'write', target, details: [`hồ sơ quyền ${str(p.profileId) ?? '?'}`] };
    case 'session/userShell':
      return { action: method, risk: 'execute', target, details: [`lệnh: ${str(p.commandText) ?? ''}`] };
    case 'approval/decide':
      return { action: method, risk: 'execute', target, details: [`lựa chọn ${str(p.choiceId) ?? '?'}`] };
    default:
      return null;
  }
}
