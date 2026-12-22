/**
 * What an extension change can do, shown in the confirmation before it is
 * applied (EXT-04): provenance, permissions, warnings about arbitrary
 * commands, and the config diff with secret values masked. Pure, no I/O.
 */

import { redact } from './redact';

export const MASK = '••••';

/** `${VAR}` references stay readable: they name a secret, they are not one. */
const isReference = (v: string) => /^\$\{[A-Za-z_][A-Za-z0-9_]*\}$/.test(v.trim());

/** Header and env names that carry credentials when their value is written inline. */
const SECRET_NAME = /(authorization|token|secret|password|passwd|api[_-]?key|apikey|cookie|private[_-]?key|credential)/i;

/** Short flag names that take a credential (`--key sk-…`, `--auth user:pass`). */
const SECRET_FLAG = /^(key|auth|pat|pass)$/i;

/**
 * Command-line arguments with credentials masked, for text that is kept
 * (the audit log): the value after a flag named like a secret
 * (`--api-key <v>`), the value of `--token=<v>` / `API_KEY=<v>`, and known
 * token formats or `key: value` pairs anywhere (via `redact()`).
 * `${VAR}` references stay readable.
 */
export function maskArgs(args: string[]): string[] {
  const out: string[] = [];
  let maskNext = false;
  for (const a of args) {
    if (maskNext) {
      maskNext = false;
      out.push(isReference(a) ? a : MASK);
      continue;
    }
    const pair = /^(-{0,2}[A-Za-z_][\w.-]*)=(.*)$/s.exec(a);
    if (pair) {
      const name = pair[1].replace(/^-+/, '');
      if (isReference(pair[2])) out.push(a);
      else out.push(SECRET_NAME.test(name) || SECRET_FLAG.test(name) ? `${pair[1]}=${MASK}` : redact(a));
      continue;
    }
    const flag = /^-{1,2}([A-Za-z][\w.-]*)$/.exec(a);
    if (flag && (SECRET_NAME.test(flag[1]) || SECRET_FLAG.test(flag[1]))) maskNext = true;
    out.push(redact(a));
  }
  return out;
}

/** Runners that download and execute the latest published package on every start. */
const FETCH_RUNNERS = new Set(['npx', 'bunx', 'uvx', 'pipx', 'pnpx']);
const SHELLS = new Set(['cmd', 'powershell', 'pwsh', 'bash', 'sh', 'zsh']);

function baseCommand(cmd: string): string {
  const last = cmd.split(/[\\/]/).pop() || cmd;
  return last.replace(/\.(exe|cmd|bat|ps1)$/i, '').toLowerCase();
}

function maskMap(v: unknown): unknown {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) out[k] = typeof val === 'string' && isReference(val) ? val : MASK;
  return out;
}

/** Copy of an MCP server config with every env/header value masked (references kept). */
export function maskMcpConfig(config: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...config };
  if ('env' in out) out.env = maskMap(out.env);
  if ('headers' in out) out.headers = maskMap(out.headers);
  return out;
}

export interface McpReview {
  transport: 'stdio' | 'http' | 'unknown';
  /** Command line or URL. */
  summary: string;
  /** `summary` with credentials in the arguments masked (`maskArgs`), for the audit log. */
  maskedSummary: string;
  permissions: string[];
  warnings: string[];
}

export function reviewMcp(config: Record<string, unknown>): McpReview {
  const permissions: string[] = [];
  const warnings: string[] = [];
  const type = String(config.type ?? '').toLowerCase();
  const url = typeof config.url === 'string' ? config.url : '';
  const command = typeof config.command === 'string' ? config.command : '';
  const args = Array.isArray(config.args) ? config.args.filter((a): a is string => typeof a === 'string') : [];
  const http = !!url || type.includes('http');
  let transport: McpReview['transport'] = 'unknown';
  let summary = '';
  let maskedSummary = '';
  if (http) {
    transport = 'http';
    summary = url;
    maskedSummary = redact(url);
    let host = '';
    let insecure = false;
    try {
      const u = new URL(url);
      host = u.host;
      insecure = u.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
    } catch {
      warnings.push('URL không hợp lệ.');
    }
    permissions.push(`Gửi yêu cầu và dữ liệu của session tới ${host || 'máy chủ trong URL'}.`);
    if (insecure) warnings.push('Kết nối http không mã hoá: dữ liệu và header có thể bị đọc trên đường truyền.');
  } else if (command) {
    transport = 'stdio';
    summary = [command, ...args].join(' ');
    maskedSummary = [command, ...maskArgs(args)].join(' ');
    const base = baseCommand(command);
    permissions.push(`Chạy tiến trình trên máy này: ${summary}`);
    permissions.push('Tiến trình có quyền của tài khoản Windows của bạn (đọc/ghi file, mạng).');
    if (FETCH_RUNNERS.has(base) || (base === 'pnpm' && args[0] === 'dlx')) warnings.push(`${base} tải và chạy bản mới nhất của gói từ internet mỗi lần khởi động; nội dung có thể thay đổi mà bạn không biết.`);
    if (SHELLS.has(base)) warnings.push('Lệnh chạy qua shell: có thể thực thi lệnh tuỳ ý.');
  } else {
    warnings.push('Không có command hoặc url: Muse CLI sẽ kiểm tra và có thể từ chối.');
  }
  const inline: string[] = [];
  for (const key of ['env', 'headers'] as const) {
    const m = config[key];
    if (!m || typeof m !== 'object' || Array.isArray(m)) continue;
    for (const [k, v] of Object.entries(m as Record<string, unknown>)) if (typeof v === 'string' && v && !isReference(v) && SECRET_NAME.test(k)) inline.push(`${key}.${k}`);
  }
  if (inline.length) warnings.push(`Secret ghi thẳng trong cấu hình (${inline.join(', ')}): nên dùng tham chiếu \${TÊN_BIẾN} để giá trị không nằm trong file.`);
  if (config.enabled === false) permissions.push('Đang tắt (enabled: false): chưa chạy cho tới khi bật.');
  return { transport, summary, maskedSummary, permissions, warnings };
}

export interface DiffLine {
  op: '+' | '-' | ' ';
  text: string;
}

/** Line diff (LCS) of two texts; small inputs only (config files). */
export function lineDiff(before: string, after: string): DiffLine[] {
  const a = before ? before.split('\n') : [];
  const b = after ? after.split('\n') : [];
  const n = a.length;
  const m = b.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ op: ' ', text: a[i] });
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) out.push({ op: '-', text: a[i++] });
    else out.push({ op: '+', text: b[j++] });
  }
  while (i < n) out.push({ op: '-', text: a[i++] });
  while (j < m) out.push({ op: '+', text: b[j++] });
  return out;
}

/** Diff of two MCP configs as shown to the user (pretty JSON, secrets masked). */
export function mcpDiff(before: Record<string, unknown> | null, after: Record<string, unknown>): DiffLine[] {
  const show = (c: Record<string, unknown>) => JSON.stringify(maskMcpConfig(c), null, 2);
  return lineDiff(before ? show(before) : '', show(after));
}

/** Where a plugin install target comes from. */
export function pluginSource(target: string): { kind: 'local' | 'marketplace' | 'unknown'; label: string } {
  const t = target.trim();
  if (/^[A-Za-z]:[\\/]|^\\\\|^\/|^\.{1,2}[\\/]|^file:\/\//i.test(t)) return { kind: 'local', label: `Thư mục cục bộ ${t}` };
  const at = t.lastIndexOf('@');
  if (at > 0) return { kind: 'marketplace', label: `Plugin ${t.slice(0, at)} từ marketplace ${t.slice(at + 1)}` };
  return { kind: 'unknown', label: t };
}

/** Where a marketplace source points. */
export function marketplaceSource(source: string): { kind: 'github' | 'git' | 'local' | 'unknown'; label: string } {
  const s = source.trim();
  if (/^https:\/\/github\.com\//i.test(s) || /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(s)) return { kind: 'github', label: `GitHub ${s.replace(/^https:\/\/github\.com\//i, '')}` };
  if (/^(git@|ssh:\/\/|https?:\/\/.+\.git$)/i.test(s)) return { kind: 'git', label: `Git ${s}` };
  if (/^[A-Za-z]:[\\/]|^\\\\|^\/|^file:\/\//i.test(s)) return { kind: 'local', label: `Thư mục cục bộ ${s}` };
  return { kind: 'unknown', label: s };
}
