/**
 * Pure parsers, risk classifiers, and curated catalogs for Plugins (EXT-01)
 * and MCP servers (EXT-02). No Node built-ins (imported by renderer & tests).
 */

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
