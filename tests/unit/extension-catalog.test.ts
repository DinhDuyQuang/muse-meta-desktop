import { describe, expect, it } from 'vitest';
import { diffPluginPermissions, isUnknownPluginSource, parsePluginRecord } from '../../src/shared/extension-catalog';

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
