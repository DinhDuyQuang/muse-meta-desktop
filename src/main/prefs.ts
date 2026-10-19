import { app } from 'electron';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { DesktopPrefs } from '../shared/ipc';

/**
 * Desktop-only preferences, stored in the app's own userData folder
 * (%APPDATA%\Muse Desktop\desktop-prefs.json). Nothing here is read by the
 * Muse CLI and nothing here overrides the CLI's own settings.
 */

const DEFAULTS: DesktopPrefs = {
  theme: 'cli',
  cliPathOverride: '',
  launchMode: 'launcher',
  hostFlags: { trustWorkspace: false, disableSandbox: false, sandboxNetwork: '' },
  recentProjects: [],
  lastProject: '',
  sidebarScope: 'project',
  showInternalItems: false,
  lastUsage: null,
  fontScale: 1,
  workspaces: [],
  expandedProjects: [],
  openTabs: [],
  activeTabIndex: 0,
};

let cache: DesktopPrefs | null = null;

function file(): string {
  return join(app.getPath('userData'), 'desktop-prefs.json');
}

export function getPrefs(): DesktopPrefs {
  if (cache) return cache;
  let loaded: Partial<DesktopPrefs> = {};
  try {
    if (existsSync(file())) loaded = JSON.parse(readFileSync(file(), 'utf8'));
  } catch {
    loaded = {};
  }
  cache = { ...DEFAULTS, ...loaded, hostFlags: { ...DEFAULTS.hostFlags, ...(loaded.hostFlags || {}) } };
  // One-time migration from the single-project layout.
  if (!loaded.workspaces) {
    const seed = [loaded.lastProject, ...(loaded.recentProjects || [])].filter((p): p is string => !!p);
    cache.workspaces = [...new Set(seed)];
    cache.expandedProjects = loaded.lastProject ? [loaded.lastProject] : [];
  }
  return cache;
}

export function setPrefs(patch: Partial<DesktopPrefs>): DesktopPrefs {
  const next: DesktopPrefs = { ...getPrefs(), ...patch };
  if (patch.hostFlags) next.hostFlags = { ...getPrefs().hostFlags, ...patch.hostFlags };
  if (next.recentProjects.length > 12) next.recentProjects = next.recentProjects.slice(0, 12);
  if (next.openTabs.length > 30) next.openTabs = next.openTabs.slice(-30);
  if (typeof next.fontScale !== 'number' || next.fontScale < 0.8 || next.fontScale > 1.4) next.fontScale = 1;
  cache = next;
  const f = file();
  mkdirSync(dirname(f), { recursive: true });
  const tmp = `${f}.tmp`;
  writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
  renameSync(tmp, f);
  return next;
}
