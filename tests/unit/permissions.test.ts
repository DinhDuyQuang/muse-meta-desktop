import { describe, expect, it } from 'vitest';
import type { HostFlags } from '../../src/shared/ipc';
import { hostPosture, normPath, parseTrustFile, postureDiff, projectTrust, widening } from '../../src/shared/permissions';

const flags = (over: Partial<HostFlags> = {}): HostFlags => ({ trustWorkspace: false, disableSandbox: false, sandboxNetwork: '', ...over });

describe('trust.json', () => {
  it('normalizes the extended-length prefix, separators and drive case', () => {
    expect(normPath('\\\\?\\C:\\Users\\Quang\\')).toBe('c:/users/quang');
    expect(normPath('E:/Work/App')).toBe('e:/work/app');
    expect(normPath('/host/e/work/')).toBe('/host/e/work');
    expect(normPath('/')).toBe('/');
  });

  it('parses the CLI shape and ignores anything else', () => {
    const text = JSON.stringify({ schema_version: 1, projects: { '\\\\?\\C:\\Users\\quang': { decision: 'trusted' }, 'D:\\x': { decision: 'untrusted' }, bad: 1 } });
    expect(parseTrustFile(text)).toEqual({ 'c:/users/quang': 'trusted', 'd:/x': 'untrusted' });
    expect(parseTrustFile(null)).toEqual({});
    expect(parseTrustFile('{oops')).toEqual({});
    expect(parseTrustFile('[]')).toEqual({});
  });

  it('project trust: flag, own decision, parent folder, none', () => {
    const trust = { 'c:/users/quang': 'trusted', 'e:/denied': 'untrusted', 'e:/ok': 'trusted' };
    expect(projectTrust('E:\\ok', flags({ trustWorkspace: true }), trust).state).toBe('flag');
    expect(projectTrust('E:\\ok', flags(), trust)).toMatchObject({ state: 'trusted', source: 'e:/ok' });
    expect(projectTrust('E:\\denied', flags(), trust).state).toBe('untrusted');
    expect(projectTrust('C:\\Users\\quang\\proj', flags(), trust)).toMatchObject({ state: 'parentTrusted', source: 'c:/users/quang' });
    // A sibling with a shared prefix is not a child.
    expect(projectTrust('C:\\Users\\quangx', flags(), trust).state).toBe('unknown');
    expect(projectTrust('E:\\denied\\sub', flags(), trust).state).toBe('unknown');
  });
});

describe('hostPosture', () => {
  it('sandbox state follows the flag first, then what the host reported', () => {
    expect(hostPosture(flags({ disableSandbox: true }), 'local', 'available').sandbox).toBe('off');
    expect(hostPosture(flags(), 'local', 'available').sandbox).toBe('on');
    expect(hostPosture(flags(), 'local', 'unavailable').sandbox).toBe('unavailable');
    expect(hostPosture(flags(), 'local', undefined).sandbox).toBe('unknown');
  });

  it('network and runtime notes', () => {
    expect(hostPosture(flags({ disableSandbox: true, sandboxNetwork: 'restricted' }), 'local', 'available').network).toContain('sandbox tắt');
    expect(hostPosture(flags({ sandboxNetwork: 'proxy-only' }), 'local', 'available').network).toBe('proxy-only');
    expect(hostPosture(flags(), 'docker', undefined).notes[0]).toContain('container');
  });
});

describe('widening', () => {
  const base = { ...flags(), autoApprove: false };

  it('turning the sandbox off needs a ticked acknowledgement', () => {
    const w = widening(base, { ...base, disableSandbox: true });
    expect(w?.risk).toBe('execute');
    expect(w?.acknowledge).toContain('không có sandbox');
    expect(w?.reasons).toHaveLength(1);
  });

  it('trust, open network and auto-approve widen; narrowing does not', () => {
    expect(widening(base, { ...base, trustWorkspace: true })?.reasons[0]).toContain('Tin cậy mọi dự án');
    expect(widening(base, { ...base, sandboxNetwork: 'enabled' })?.reasons[0]).toContain('mạng');
    expect(widening(base, { ...base, autoApprove: true })?.acknowledge).toBeDefined();
    const wide = { ...base, trustWorkspace: true, disableSandbox: true, autoApprove: true };
    expect(widening(wide, base)).toBeNull();
    expect(widening(base, { ...base, sandboxNetwork: 'restricted' })).toBeNull();
    // Opening the network of a disabled sandbox changes nothing.
    expect(widening({ ...base, disableSandbox: true }, { ...base, disableSandbox: true, sandboxNetwork: 'enabled' })).toBeNull();
    expect(widening(base, base)).toBeNull();
  });
});

describe('postureDiff', () => {
  it('lists changed permission fields only', () => {
    const a = { hostFlags: flags(), autoApprove: false, runtime: 'local' as const };
    expect(postureDiff(a, a)).toEqual([]);
    expect(postureDiff(a, { hostFlags: flags({ disableSandbox: true, sandboxNetwork: 'enabled' }), autoApprove: true, runtime: 'docker' })).toEqual([
      'hostFlags.disableSandbox: false → true',
      'hostFlags.sandboxNetwork: (mặc định) → enabled',
      'autoApprove: false → true',
      'runtime: local → docker',
    ]);
  });
});
