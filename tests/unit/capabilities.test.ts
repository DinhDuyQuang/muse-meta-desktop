import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildCapabilities,
  compareVersions,
  isMethodNotFound,
  METHOD_REQUIRES,
  METHOD_SINCE,
  methodSupport,
  MIN_CLI_VERSION,
  noteMethodNotFound,
  parseVersion,
  SCHEMA_CLI_VERSION,
  TESTED_CLI_VERSION,
  versionStatus,
} from '../../src/shared/capabilities';
import { BLOCKED_METHODS, METHOD_POLICY } from '../../src/shared/method-policy';

const CURRENT = readFileSync('src/shared/msp/msp.d.ts', 'utf8');
const OLDEST = readFileSync('tests/fixtures/msp/msp-1.4.28.d.ts', 'utf8');

/** Members of a string-literal union `export type <name> = "a" | "b" | …;`. */
function unionOf(src: string, name: string): Set<string> {
  const m = src.match(new RegExp(`^export type ${name} = (.*);$`, 'm'));
  if (!m) throw new Error(`no ${name} union`);
  return new Set([...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]));
}

const ALL_GRANTS = [...new Set(Object.values(METHOD_REQUIRES))];

describe('versions', () => {
  it('parses the x.y.z part of a CLI version', () => {
    expect(parseVersion('1.5.1-R11278.1')).toEqual([1, 5, 1]);
    expect(parseVersion('Muse Code 1.4.28 (1.4.28-R10562.1)')).toEqual([1, 4, 28]);
    expect(parseVersion('dev')).toBeNull();
    expect(parseVersion(null)).toBeNull();
  });

  it('compares numerically, not as text', () => {
    expect(compareVersions('1.4.28', '1.5.0')).toBe(-1);
    expect(compareVersions('1.10.0', '1.9.9')).toBe(1);
    expect(compareVersions('1.5.1-R2', '1.5.1-R1')).toBe(0);
    expect(compareVersions('x', '1.0.0')).toBeNull();
  });

  it('places a version against the minimum and the tested version', () => {
    expect(MIN_CLI_VERSION).toBe('1.4.28');
    expect(TESTED_CLI_VERSION).toBe('1.5.1');
    expect(versionStatus('1.4.27')).toBe('tooOld');
    expect(versionStatus('1.4.28-R10562.1')).toBe('supported');
    expect(versionStatus('1.5.0')).toBe('supported');
    expect(versionStatus('1.5.1-R11278.1')).toBe('tested');
    expect(versionStatus('1.6.0')).toBe('newer');
    expect(versionStatus('')).toBe('unknown');
    expect(versionStatus(undefined)).toBe('unknown');
  });
});

describe('registry follows the generated schema', () => {
  const current = unionOf(CURRENT, 'MspMethod');
  const oldest = unionOf(OLDEST, 'MspMethod');

  it('records the CLI that msp.d.ts was generated from', () => {
    expect(CURRENT.split(/\r?\n/, 1)[0]).toMatch(new RegExp(`^// Muse CLI: ${SCHEMA_CLI_VERSION.replace(/\./g, '\\.')} `));
    expect(compareVersions(SCHEMA_CLI_VERSION, TESTED_CLI_VERSION)).toBe(0);
  });

  it('lists only methods the current schema has', () => {
    for (const m of [...Object.keys(METHOD_POLICY), ...BLOCKED_METHODS]) expect(current.has(m), m).toBe(true);
  });

  it('gates exactly the policy methods the oldest supported CLI lacks', () => {
    const missing = Object.keys(METHOD_POLICY).filter((m) => !oldest.has(m)).sort();
    expect(Object.keys(METHOD_SINCE).sort()).toEqual(missing);
    for (const since of Object.values(METHOD_SINCE)) expect(compareVersions(since, MIN_CLI_VERSION)).toBe(1);
  });

  it('classifies the 1.5.x methods as Task 2 proposed', () => {
    expect(METHOD_POLICY['session/setDeveloperPrompt']).toBe('session');
    expect(METHOD_POLICY['session/setModelFallback']).toBe('session');
    expect(METHOD_POLICY['skill/reload']).toBe('session');
    expect(METHOD_POLICY['bundledSkills/list']).toBe('read');
    expect(METHOD_POLICY['bundledSkills/readFile']).toBe('read');
    expect(METHOD_POLICY['plugin/marketplaceList']).toBe('read');
  });

  it('names real capabilities for real policy methods', () => {
    const caps = unionOf(CURRENT, 'CapabilityName');
    for (const [method, cap] of Object.entries(METHOD_REQUIRES)) {
      expect(METHOD_POLICY[method], method).toBeDefined();
      expect(caps.has(cap), cap).toBe(true);
    }
  });
});

describe('buildCapabilities', () => {
  it('disables the 1.5.x methods on 1.4.28, with the version as reason', () => {
    const c = buildCapabilities({ cliVersion: '1.4.28-R10562.1', granted: ALL_GRANTS });
    expect(c.versionStatus).toBe('supported');
    expect(Object.keys(c.disabled).sort()).toEqual(Object.keys(METHOD_SINCE).sort());
    expect(c.disabled['skill/reload']).toMatchObject({ available: false, source: 'version' });
    expect(c.disabled['skill/reload'].reason).toContain('1.5.1');
    expect(c.disabled['skill/reload'].reason).toContain('1.4.28-R10562.1');
  });

  it('enables everything on the tested CLI when every needed capability is granted', () => {
    const c = buildCapabilities({ cliVersion: '1.5.1-R11278.1', granted: ALL_GRANTS });
    expect(c.versionStatus).toBe('tested');
    expect(c.disabled).toEqual({});
    expect(c.schemaVersion).toBe(SCHEMA_CLI_VERSION);
  });

  it('disables a method whose capability the host did not grant', () => {
    const c = buildCapabilities({ cliVersion: '1.5.1', granted: ['sessionRename', 'feedback'] });
    expect(c.disabled['session/userShell']).toMatchObject({ source: 'capability' });
    expect(c.disabled['session/userShell'].reason).toContain('userShell');
    expect(c.disabled['bundledSkills/list']).toMatchObject({ source: 'capability' });
    expect(c.disabled['session/rename']).toBeUndefined();
  });

  it('does not gate by version when the version is unknown', () => {
    const c = buildCapabilities({ cliVersion: 'dev-build', granted: ALL_GRANTS });
    expect(c.versionStatus).toBe('unknown');
    expect(c.cliVersion).toBe('dev-build');
    expect(c.disabled).toEqual({});
  });

  it('tolerates a malformed handshake', () => {
    const c = buildCapabilities({ cliVersion: undefined, granted: null });
    expect(c.cliVersion).toBeNull();
    expect(c.granted).toEqual([]);
    expect(c.disabled['session/userShell']?.source).toBe('capability');
  });

  it('applies the verification hook before anything else', () => {
    const c = buildCapabilities({ cliVersion: '1.5.1', granted: ALL_GRANTS, forceDisabled: ['feedback/submit', 'not/inPolicy'] });
    expect(c.disabled['feedback/submit']).toMatchObject({ source: 'test' });
    expect(c.disabled['not/inPolicy']).toBeUndefined();
  });
});

describe('run-time narrowing', () => {
  const base = buildCapabilities({ cliVersion: '1.5.1-R11278.1', granted: ALL_GRANTS });

  it('recognizes methodNotFound by code or kind', () => {
    expect(isMethodNotFound({ code: -32601, message: 'x' })).toBe(true);
    expect(isMethodNotFound({ code: -32000, message: 'x', data: { kind: 'methodNotFound' } })).toBe(true);
    expect(isMethodNotFound({ code: -32020, message: 'x', data: { kind: 'sessionNotFound' } })).toBe(false);
    expect(isMethodNotFound(undefined)).toBe(false);
  });

  it('disables a method the host does not serve', () => {
    const next = noteMethodNotFound(base, 'workflow/pause', { code: -32601, message: 'method not found', data: { kind: 'methodNotFound' } });
    expect(next).not.toBe(base);
    expect(base.disabled['workflow/pause']).toBeUndefined();
    expect(next.disabled['workflow/pause']).toMatchObject({ available: false, source: 'runtime' });
    expect(next.disabled['workflow/pause'].reason).toContain('1.5.1-R11278.1');
  });

  it('names the rollout gate when the host gives one', () => {
    const next = noteMethodNotFound(base, 'plugin/list', {
      code: -32601,
      message: 'the tui_plugins gate is off on this host',
      data: { kind: 'methodNotFound', gate: 'tui_plugins' },
    });
    expect(next.disabled['plugin/list']).toMatchObject({ source: 'runtime', gate: 'tui_plugins' });
    expect(next.disabled['plugin/list'].reason).toContain('tui_plugins');
  });

  it('keeps the same snapshot for other errors and already disabled methods', () => {
    expect(noteMethodNotFound(base, 'session/read', { code: -32020, message: 'gone', data: { kind: 'sessionNotFound' } })).toBe(base);
    const once = noteMethodNotFound(base, 'workflow/pause', { code: -32601, message: 'x' });
    expect(noteMethodNotFound(once, 'workflow/pause', { code: -32601, message: 'x' })).toBe(once);
  });

  it('answers with stable objects (safe in a store selector)', () => {
    const c = buildCapabilities({ cliVersion: '1.4.28', granted: [] });
    expect(methodSupport(c, 'skill/reload')).toBe(methodSupport(c, 'skill/reload'));
    expect(methodSupport(c, 'session/read')).toBe(methodSupport(null, 'anything'));
    expect(methodSupport(null, 'session/userShell')).toEqual({ available: true });
  });
});
