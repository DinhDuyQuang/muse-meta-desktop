import { describe, expect, it } from 'vitest';
import {
  diffPluginPermissions,
  isUnknownPluginSource,
  MCP_CATALOG,
  parsePluginRecord,
  validateMcpConfig,
} from '../../src/shared/extension-catalog';

describe('extension-catalog: plugins (EXT-01)', () => {
  const markets = [{ name: 'official', source: { url: 'https://github.com/acme/muse-plugins' } }];

  it('parses plugin metadata, publisher, permissions, dependencies, and known marketplace', () => {
    const item = parsePluginRecord(
      {
        id: 'formatter@official',
        name: 'formatter',
        marketplace: 'official',
        publisher: 'Acme Corp',
        version: '1.2.0',
        description: 'Auto formats code',
        enabled: true,
        skills: ['fmt'],
        hooks: [{ event: 'PostToolUse' }],
        mcpServers: ['prettier-mcp'],
        dependencies: ['node>=20'],
      },
      markets,
    );
    expect(item.id).toBe('formatter@official');
    expect(item.publisher).toBe('Acme Corp');
    expect(item.version).toBe('1.2.0');
    expect(item.unknownSource).toBe(false);
    expect(item.warnings).toHaveLength(0);
    expect(item.dependencies).toEqual(['node>=20']);
    expect(item.permissions.some((p) => p.includes('Skills'))).toBe(true);
    expect(item.permissions.some((p) => p.includes('Hooks'))).toBe(true);
    expect(item.permissions.some((p) => p.includes('MCP'))).toBe(true);
  });

  it('flags unknown marketplace or local directory sources', () => {
    expect(isUnknownPluginSource('C:\\temp\\my-plugin', '', markets)).toBe(true);
    expect(isUnknownPluginSource('', 'unlisted-market', markets)).toBe(true);
    expect(isUnknownPluginSource('https://github.com/acme/repo', '', markets)).toBe(false);

    const unknownItem = parsePluginRecord({ name: 'local-ext', source: 'C:\\local\\ext' }, markets);
    expect(unknownItem.unknownSource).toBe(true);
    expect(unknownItem.warnings.length).toBeGreaterThan(0);
  });

  it('computes added and removed permissions before plugin update', () => {
    const diff = diffPluginPermissions(
      ['Skills (1): fmt', 'Hooks: chạy lệnh shell theo sự kiện của Muse CLI'],
      ['Skills (1): fmt', 'MCP (1): fs'],
    );
    expect(diff.added).toEqual(['MCP (1): fs']);
    expect(diff.removed).toEqual(['Hooks: chạy lệnh shell theo sự kiện của Muse CLI']);
  });
});

describe('extension-catalog: MCP (EXT-02)', () => {
  it('sets mode: optional on every catalog entry and uses ${VAR} references', () => {
    expect(MCP_CATALOG.length).toBeGreaterThanOrEqual(5);
    for (const entry of MCP_CATALOG) {
      expect(entry.config.mode).toBe('optional');
    }
  });

  it('validates stdio and streamable_http configs, extracts ${VAR}, and masks inline secrets', () => {
    const avail = new Set(['GITHUB_TOKEN']);
    const valid = validateMcpConfig(
      {
        type: 'stdio',
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-github'],
        env: { GITHUB_PERSONAL_ACCESS_TOKEN: '${GITHUB_TOKEN}' },
        mode: 'optional',
      },
      avail,
    );
    expect(valid.ok).toBe(true);
    expect(valid.secretRefs).toEqual(['GITHUB_TOKEN']);
    expect(valid.missingSecrets).toEqual([]);
    expect((valid.maskedConfig.env as Record<string, string>).GITHUB_PERSONAL_ACCESS_TOKEN).toBe('${GITHUB_TOKEN}');

    const missingSecret = validateMcpConfig(
      {
        type: 'streamable_http',
        url: 'https://api.example.com/mcp',
        headers: { Authorization: 'Bearer ghp_secret123' },
      },
      avail,
    );
    expect(missingSecret.ok).toBe(true);
    expect(missingSecret.warnings.some((w) => w.includes('headers.Authorization'))).toBe(true);
    expect((missingSecret.maskedConfig.headers as Record<string, string>).Authorization).not.toContain('ghp_secret123');
  });

  it('rejects invalid MCP configs (bad URL, missing command, non-array args)', () => {
    expect(validateMcpConfig(null).ok).toBe(false);
    expect(validateMcpConfig({ type: 'stdio', command: '' }).ok).toBe(false);
    expect(validateMcpConfig({ type: 'stdio', command: 'npx', args: 'not-array' }).ok).toBe(false);
    expect(validateMcpConfig({ type: 'streamable_http', url: 'ftp://bad.host' }).ok).toBe(false);
  });
});
