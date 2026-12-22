import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ app: { getPath: () => tmpdir() } }));

const dirs: string[] = [];
const saved = process.env.MUSE_DESKTOP_USER_DATA;

/** Loads prefs.ts fresh against a verification folder holding the pre-0.4 single file. */
async function migrate(legacy: Record<string, unknown>) {
  const dir = mkdtempSync(join(tmpdir(), 'muse-prefs-'));
  dirs.push(dir);
  writeFileSync(join(dir, 'desktop-prefs.json'), JSON.stringify(legacy));
  process.env.MUSE_DESKTOP_USER_DATA = dir;
  vi.resetModules();
  const prefs = await import('../../src/main/prefs');
  return { prefs: prefs.getPrefs(), written: JSON.parse(readFileSync(join(dir, 'userSettings.json'), 'utf8')) };
}

afterEach(() => {
  if (saved === undefined) delete process.env.MUSE_DESKTOP_USER_DATA;
  else process.env.MUSE_DESKTOP_USER_DATA = saved;
  for (const d of dirs.splice(0)) {
    try {
      rmSync(d, { recursive: true, force: true });
    } catch {
      /* the prefs watcher may still hold the folder on Windows */
    }
  }
});

describe('legacy prefs migration (CORE-03)', () => {
  it('keeps the trust and sandbox choices stored in the old file', async () => {
    const { prefs, written } = await migrate({ hostFlags: { trustWorkspace: false, disableSandbox: false, sandboxNetwork: 'restricted' }, autoApprove: false });
    expect(prefs.hostFlags).toEqual({ trustWorkspace: false, disableSandbox: false, sandboxNetwork: 'restricted' });
    expect(written.hostFlags).toEqual(prefs.hostFlags);
  });

  it('applies the defaults only when the old file had no choice', async () => {
    const { prefs } = await migrate({ theme: 'muse-dark' });
    expect(prefs.hostFlags).toEqual({ trustWorkspace: true, disableSandbox: true, sandboxNetwork: '' });
  });

  it('never turns auto-approve on', async () => {
    expect((await migrate({})).prefs.autoApprove).toBe(false);
    expect((await migrate({ autoApprove: 'yes' })).prefs.autoApprove).toBe(false);
  });
});
