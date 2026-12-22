import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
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

/** Loads prefs.ts fresh against a folder holding a 0.5 userSettings.json (+ state.json). */
async function loadFiles(settings: Record<string, unknown>, state: Record<string, unknown> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'muse-prefs-'));
  dirs.push(dir);
  writeFileSync(join(dir, 'userSettings.json'), JSON.stringify({ schema_version: 1, ...settings }));
  writeFileSync(join(dir, 'state.json'), JSON.stringify(state));
  process.env.MUSE_DESKTOP_USER_DATA = dir;
  vi.resetModules();
  const mod = await import('../../src/main/prefs');
  return { dir, mod, prefs: mod.getPrefs() };
}

describe('sidebar project prefs (Task 13)', () => {
  it('old files load with the new defaults', async () => {
    const { prefs } = await loadFiles({ theme: 'muse-dark', workspaces: ['C:\\work\\a'] }, { openTabs: [{ kind: 'session', workspace: 'C:\\work\\a' }], expandedProjects: ['__other__'] });
    expect(prefs.projectSort).toBe('recent');
    expect(prefs.hideEmptyProjects).toBe(false);
    expect(prefs.projectIcons).toEqual({});
    expect(prefs.projectsCollapsed).toBe(false);
    // Old keys stay as they were.
    expect(prefs.openTabs).toHaveLength(1);
    expect(prefs.expandedProjects).toEqual(['__other__']);
  });

  it('keeps valid values and drops invalid ones', async () => {
    const a = resolve('/work/a');
    const { prefs } = await loadFiles({
      projectSort: 'name',
      hideEmptyProjects: true,
      projectIcons: { [a]: 'python', [resolve('/work/b')]: 'emoji', 'relative/dir': 'node', [resolve('/x')]: 7 },
    });
    expect(prefs.projectSort).toBe('name');
    expect(prefs.hideEmptyProjects).toBe(true);
    expect(prefs.projectIcons).toEqual({ [a]: 'python' });
    expect((await loadFiles({ projectSort: 'size', hideEmptyProjects: 'yes', projectIcons: ['node'] })).prefs).toMatchObject({ projectSort: 'recent', hideEmptyProjects: false, projectIcons: {} });
  });

  it('writes the icon overrides to userSettings.json and the collapse state to state.json', async () => {
    const { dir, mod } = await loadFiles({});
    const a = resolve('/work/a');
    mod.setPrefs({ projectIcons: { [a]: 'rust' }, projectsCollapsed: true, projectSort: 'name' });
    const settings = JSON.parse(readFileSync(join(dir, 'userSettings.json'), 'utf8'));
    const state = JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8'));
    expect(settings.projectIcons).toEqual({ [a]: 'rust' });
    expect(settings.projectSort).toBe('name');
    expect(settings.projectsCollapsed).toBeUndefined();
    expect(state.projectsCollapsed).toBe(true);
  });
});
