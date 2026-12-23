/**
 * Pure parsers, risk classifiers, and curated catalogs for Plugins (EXT-01)
 * and MCP servers (EXT-02). No Node built-ins (imported by renderer & tests).
 */

import { maskMcpConfig } from './extension-risk';

export interface PluginCatalogItem {
  id: string;
  name: string;
  marketplace: string;
  source: string;
  publisher: string;
  version: string;
  installedVersion?: string;
  description: string;
  enabled: boolean;
  permissions: string[];
  dependencies: string[];
  unknownSource: boolean;
  warnings: string[];
}

function asStr(v: unknown): string {
  return typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim();
}

function extractSourceLabel(rawSource: unknown): string {
  if (!rawSource) return '';
  if (typeof rawSource === 'string') return rawSource.trim();
  if (typeof rawSource === 'object') {
    const o = rawSource as Record<string, unknown>;
    return asStr(o.url || o.repo || o.path || o.source);
  }
  return '';
}

export function isUnknownPluginSource(
  source: string,
  marketplace: string,
  marketplaces: Array<Record<string, unknown>>,
): boolean {
  const s = source.trim();
  if (marketplace) {
    const known = marketplaces.some((m) => asStr(m.name) === marketplace);
    if (!known) return true;
    const mk = marketplaces.find((m) => asStr(m.name) === marketplace);
    const mkSrc = extractSourceLabel(mk?.source);
    if (!mkSrc) return true;
    return false;
  }
  if (!s) return true;
  if (/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/i.test(s)) return false;
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(s)) return false;
  return true;
}

function extractList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((item) => (typeof item === 'string' ? item.trim() : typeof item === 'object' && item ? asStr((item as any).name || (item as any).id) : ''))
    .filter(Boolean);
}

export function parsePluginRecord(
  raw: Record<string, unknown>,
  marketplaces: Array<Record<string, unknown>> = [],
): PluginCatalogItem {
  const id = asStr(raw.id || raw.name);
  const name = asStr(raw.name || raw.id);
  const atIdx = id.lastIndexOf('@');
  const marketplace = asStr(raw.marketplace) || (atIdx > 0 ? id.slice(atIdx + 1) : '');
  const source = extractSourceLabel(raw.source) || (marketplace ? `marketplace:${marketplace}` : '');
  const publisher =
    asStr(raw.publisher || raw.author || (typeof raw.author === 'object' && raw.author ? (raw.author as any).name : '')) ||
    'Không rõ';
  const version = asStr(raw.version);
  const installedVersion = asStr(raw.installedVersion || raw.installed_version) || undefined;
  const description = asStr(raw.description);
  const enabled = raw.enabled !== false;

  const permissions: string[] = [];
  if (Array.isArray(raw.permissions)) {
    for (const p of raw.permissions) {
      const s = asStr(p);
      if (s) permissions.push(s);
    }
  }
  const skills = extractList(raw.skills);
  if (skills.length) permissions.push(`Skills (${skills.length}): ${skills.join(', ')}`);
  const hooks = extractList(raw.hooks);
  if (hooks.length || (Array.isArray(raw.hooks) && raw.hooks.length > 0) || (raw.hooks && typeof raw.hooks === 'object' && !Array.isArray(raw.hooks))) {
    permissions.push('Hooks: chạy lệnh shell theo sự kiện của Muse CLI');
  }
  const mcps = extractList(raw.mcpServers ?? raw.mcp_servers);
  if (mcps.length || (raw.mcpServers && typeof raw.mcpServers === 'object' && !Array.isArray(raw.mcpServers))) {
    permissions.push(mcps.length ? `MCP (${mcps.length}): ${mcps.join(', ')}` : 'MCP servers đi kèm');
  }
  const cmds = extractList(raw.commands);
  if (cmds.length) permissions.push(`Lệnh (${cmds.length}): ${cmds.join(', ')}`);

  if (!permissions.length) {
    permissions.push('Quyền thực thi của Muse CLI (skills, lệnh, hook hoặc MCP nếu gói có khai báo).');
  }

  const dependencies = extractList(raw.dependencies);
  const unknownSource = isUnknownPluginSource(source, marketplace, marketplaces);
  const warnings: string[] = [];
  if (unknownSource) {
    warnings.push(
      marketplace
        ? `Marketplace "${marketplace}" chưa được cấu hình hoặc không xác minh được nguồn.`
        : 'Nguồn plugin không rõ hoặc cài từ thư mục cục bộ — không có xác minh nhà phát hành.',
    );
  }

  return {
    id,
    name,
    marketplace,
    source,
    publisher,
    version,
    installedVersion,
    description,
    enabled,
    permissions,
    dependencies,
    unknownSource,
    warnings,
  };
}

export function diffPluginPermissions(before: string[], after: string[]): { added: string[]; removed: string[] } {
  const prev = new Set(before);
  const next = new Set(after);
  return {
    added: after.filter((p) => !prev.has(p)),
    removed: before.filter((p) => !next.has(p)),
  };
}

// ---------------------------------------------------------------------------
// MCP Catalog & Validation (EXT-02)
// ---------------------------------------------------------------------------

export type McpCategory = 'browser' | 'dev' | 'data' | 'search' | 'utility';

export interface McpCatalogEntry {
  id: string;
  name: string;
  label: string;
  description: string;
  category: McpCategory;
  transport: 'stdio' | 'streamable_http';
  requiredSecrets: string[];
  config: Record<string, unknown>;
}

export const MCP_CATALOG: McpCatalogEntry[] = [
  {
    id: 'browser-mcp',
    name: 'browsermcp',
    label: 'Browser MCP (Chrome)',
    description: 'Điều khiển Chrome thật của bạn (cần extension Browser MCP và Node.js 20+).',
    category: 'browser',
    transport: 'stdio',
    requiredSecrets: [],
    config: { type: 'stdio', command: 'npx', args: ['-y', '@browsermcp/mcp@latest'], env: {}, mode: 'optional' },
  },
  {
    id: 'filesystem',
    name: 'filesystem',
    label: 'Filesystem MCP',
    description: 'Đọc/ghi file trong các thư mục được cấp phép ngoài workspace.',
    category: 'dev',
    transport: 'stdio',
    requiredSecrets: [],
    config: { type: 'stdio', command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', '.'], env: {}, mode: 'optional' },
  },
  {
    id: 'github-mcp',
    name: 'github',
    label: 'GitHub MCP',
    description: 'Truy cập repo, PR, issue GitHub qua MCP; dùng ${GITHUB_TOKEN} từ Bí mật.',
    category: 'dev',
    transport: 'stdio',
    requiredSecrets: ['GITHUB_TOKEN'],
    config: {
      type: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-github'],
      env: { GITHUB_PERSONAL_ACCESS_TOKEN: '${GITHUB_TOKEN}' },
      mode: 'optional',
    },
  },
  {
    id: 'postgres',
    name: 'postgres',
    label: 'PostgreSQL MCP',
    description: 'Truy vấn schema và dữ liệu PostgreSQL chỉ đọc qua ${DATABASE_URL}.',
    category: 'data',
    transport: 'stdio',
    requiredSecrets: ['DATABASE_URL'],
    config: {
      type: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-postgres', '${DATABASE_URL}'],
      env: { DATABASE_URL: '${DATABASE_URL}' },
      mode: 'optional',
    },
  },
  {
    id: 'fetch',
    name: 'fetch',
    label: 'Fetch Web MCP',
    description: 'Tải nội dung trang web và chuyển sang Markdown.',
    category: 'search',
    transport: 'stdio',
    requiredSecrets: [],
    config: { type: 'stdio', command: 'uvx', args: ['mcp-server-fetch'], env: {}, mode: 'optional' },
  },
  {
    id: 'memory',
    name: 'memory',
    label: 'Knowledge Graph Memory',
    description: 'Lưu đồ thị tri thức cục bộ cho session.',
    category: 'utility',
    transport: 'stdio',
    requiredSecrets: [],
    config: { type: 'stdio', command: 'npx', args: ['-y', '@modelcontextprotocol/server-memory'], env: {}, mode: 'optional' },
  },
  {
    id: 'remote-http',
    name: 'remote-http',
    label: 'Streamable HTTP MCP',
    description: 'Kết nối tới MCP server từ xa qua Streamable HTTP và Bearer token.',
    category: 'utility',
    transport: 'streamable_http',
    requiredSecrets: ['MCP_API_TOKEN'],
    config: {
      type: 'streamable_http',
      url: 'https://example.com/mcp',
      headers: { Authorization: 'Bearer ${MCP_API_TOKEN}' },
      mode: 'optional',
    },
  },
];

export interface McpValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  secretRefs: string[];
  missingSecrets: string[];
  maskedConfig: Record<string, unknown>;
}

const ENV_REF_RE = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g;
const INLINE_SECRET_KEY_RE = /(authorization|token|secret|password|passwd|api[_-]?key|apikey|cookie|private[_-]?key|credential)/i;

function collectRefs(v: unknown, refs: Set<string>): void {
  if (typeof v === 'string') {
    for (const m of v.matchAll(ENV_REF_RE)) refs.add(m[1]);
    return;
  }
  if (Array.isArray(v)) {
    for (const item of v) collectRefs(item, refs);
    return;
  }
  if (v && typeof v === 'object') {
    for (const val of Object.values(v as Record<string, unknown>)) collectRefs(val, refs);
  }
}

export function validateMcpConfig(config: unknown, availableEnvKeys?: ReadonlySet<string>): McpValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return {
      ok: false,
      errors: ['Cấu hình MCP phải là một object JSON.'],
      warnings: [],
      secretRefs: [],
      missingSecrets: [],
      maskedConfig: {},
    };
  }
  const c = config as Record<string, unknown>;
  const rawType = typeof c.type === 'string' ? c.type.trim().toLowerCase() : '';
  const hasUrl = typeof c.url === 'string' && c.url.trim().length > 0;
  const hasCmd = typeof c.command === 'string' && c.command.trim().length > 0;

  if (rawType === 'streamable_http' || rawType === 'streamable-http' || rawType === 'http' || (!rawType && hasUrl)) {
    if (!hasUrl) {
      errors.push('Server HTTP cần trường "url" (https:// hoặc http://localhost).');
    } else {
      try {
        const u = new URL(String(c.url));
        if (u.protocol !== 'https:' && u.protocol !== 'http:') {
          errors.push('URL của MCP chỉ hỗ trợ http:// hoặc https://.');
        } else if (u.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) {
          warnings.push('Kết nối http:// không mã hoá tới máy chủ từ xa.');
        }
      } catch {
        errors.push('Trường "url" không đúng định dạng URL.');
      }
    }
  } else if (rawType === 'stdio' || (!rawType && hasCmd)) {
    if (!hasCmd) {
      errors.push('Server stdio cần trường "command" khác rỗng.');
    }
    if (c.args !== undefined && (!Array.isArray(c.args) || c.args.some((a) => typeof a !== 'string'))) {
      errors.push('Trường "args" phải là mảng chuỗi (string[]).');
    }
  } else {
    errors.push('Cần "type": "stdio" (với "command") hoặc "type": "streamable_http" (với "url").');
  }

  for (const mapKey of ['env', 'headers'] as const) {
    const m = c[mapKey];
    if (m === undefined) continue;
    if (!m || typeof m !== 'object' || Array.isArray(m)) {
      errors.push(`Trường "${mapKey}" phải là một object key -> string.`);
      continue;
    }
    for (const [k, v] of Object.entries(m as Record<string, unknown>)) {
      if (typeof v !== 'string') {
        errors.push(`${mapKey}.${k} phải là chuỗi.`);
      } else if (v && !/^\$\{[A-Za-z_][A-Za-z0-9_]*\}$/.test(v.trim()) && INLINE_SECRET_KEY_RE.test(k)) {
        warnings.push(`${mapKey}.${k} đang chứa giá trị trực tiếp; hãy dùng \${TÊN_BIẾN} trong Cài đặt ▸ Bí mật.`);
      }
    }
  }

  const refs = new Set<string>();
  collectRefs(c, refs);
  const secretRefs = [...refs];
  const missingSecrets = availableEnvKeys ? secretRefs.filter((k) => !availableEnvKeys.has(k)) : [];
  if (missingSecrets.length) {
    warnings.push(`Chưa thấy secret trong Cài đặt ▸ Bí mật (mcp.env.<TÊN>): ${missingSecrets.join(', ')}`);
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    secretRefs,
    missingSecrets,
    maskedConfig: maskMcpConfig(c),
  };
}
