import { app } from 'electron';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, readFileSync, renameSync, watch, writeFileSync, type FSWatcher } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import type { DesktopPrefs } from '../shared/ipc';
import { ACCENT_IDS, THEMES } from '../shared/themes';
import { defaultAutoModel, sanitizeAutoModel } from '../shared/auto-model';
import { isProjectIcon, type ProjectIcon } from '../shared/project-icon';
import { defaultPersonalization, sanitizePersonalization } from '../shared/context-composer';
import { DEFAULT_BACKGROUND, sanitizeBackgroundPrefs } from '../shared/background';
import { DEFAULT_FONT_PREFS, sanitizeFontPrefs } from '../shared/fonts';
import { DEFAULT_CURSOR_PREFS, sanitizeCursorPrefs } from '../shared/cursors';
import { DEFAULT_REMOTE_PREFS, sanitizeRemotePrefs } from '../shared/remote';

/**
 * Desktop-only preferences. Nothing here is read by the Muse CLI and nothing
 * here overrides the CLI's own settings.
 *
 * Storage is split in two files:
 *  - `userSettings.json` (`%USERPROFILE%\.config\muse-desktop\`): the settings
 *    a person may edit by hand, like the CLI's own `settings.json`. The app
 *    watches it and reloads on external edits.
 *  - `state.json` (app userData): UI state the app rewrites often (open tabs,
 *    expanded groups, the last usage observation), kept out of the editable file.
 *
 * Verification runs (MUSE_DESKTOP_USER_DATA) keep both files inside that folder.
 */

export const SCHEMA_VERSION = 1;

export const DEFAULT_MODEL = 'muse-spark-1.3';
export const DEFAULT_EFFORT = 'medium';

/** Docker container names: `[a-zA-Z0-9][a-zA-Z0-9_.-]*` (Docker's own rule), max 64. */
export const CONTAINER_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

const DEFAULTS: DesktopPrefs = {
  theme: 'muse-light',
  colorMode: 'light',
  accent: '',
  density: 'comfortable',
  radius: 'md',
  chatWidth: 'normal',
  reduceMotion: false,
  cliPathOverride: '',
  launchMode: 'launcher',
  // Muse Desktop treats every project as trusted and runs without the shell
  // sandbox by default (the stdio host cannot enforce it on Windows anyway).
  hostFlags: { trustWorkspace: true, disableSandbox: true, sandboxNetwork: '' },
  runtime: 'local',
  docker: { container: 'muse-cli', composeDir: '' },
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
  displayName: '',
  autoApprove: false,
  defaultModel: DEFAULT_MODEL,
  defaultEffort: DEFAULT_EFFORT,
  cliDefaultsApplied: false,
  browserMcpPrompted: false,
  skillInstallScope: 'user',
  autoModel: defaultAutoModel(),
  explorerOpen: true,
  explorerWidth: 300,
  projectSort: 'recent',
  hideEmptyProjects: false,
  projectIcons: {},
  projectsCollapsed: false,
  personalization: defaultPersonalization(),
  telegramAutoStart: false,
  telegramMcpEnabled: false,
  remote: { activeHostId: DEFAULT_REMOTE_PREFS.activeHostId, hosts: [] },
  background: { ...DEFAULT_BACKGROUND },
  fonts: sanitizeFontPrefs(DEFAULT_FONT_PREFS),
  cursors: { ...DEFAULT_CURSOR_PREFS },
};

/** Keys stored in state.json; everything else goes to userSettings.json. */
const STATE_KEYS = new Set<keyof DesktopPrefs>([
  'openTabs',
  'activeTabIndex',
  'lastUsage',
  'expandedProjects',
  'recentProjects',
  'lastProject',
  'cliDefaultsApplied',
  'browserMcpPrompted',
  'projectsCollapsed',
]);

/** At most this many per-project icon overrides are kept. */
const MAX_PROJECT_ICONS = 200;

/** `projectIcons`: absolute project path → a known icon id; anything else is dropped. */
function sanitizeProjectIcons(v: unknown): Record<string, ProjectIcon> {
  const out: Record<string, ProjectIcon> = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [path, id] of Object.entries(v as Record<string, unknown>)) {
    if (Object.keys(out).length >= MAX_PROJECT_ICONS) break;
    if (path && isAbsolute(path) && isProjectIcon(id)) out[path] = id;
  }
  return out;
}

export const prefsEvents = new EventEmitter();

let cache: DesktopPrefs | null = null;
let lastWritten = '';
let watcher: FSWatcher | null = null;

function testDir(): string | undefined {
  return process.env.MUSE_DESKTOP_USER_DATA || undefined;
}

/** Desktop's own copy of the docker/ folder (default `docker.composeDir`). */
export function defaultComposeDir(): string {
  return join(dirname(userSettingsPath()), 'docker');
}

export function userSettingsPath(): string {
  const t = testDir();
  return t ? join(t, 'userSettings.json') : join(homedir(), '.config', 'muse-desktop', 'userSettings.json');
}

function statePath(): string {
  return join(testDir() || app.getPath('userData'), 'state.json');
}

/** The pre-0.4 single file (migrated once, never deleted). */
function legacyPath(): string {
  return join(testDir() || app.getPath('userData'), 'desktop-prefs.json');
}

function readJson(p: string): Record<string, unknown> | null {
  try {
    if (!existsSync(p)) return null;
    const v = JSON.parse(readFileSync(p, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

function writeAtomic(p: string, text: string): void {
  mkdirSync(dirname(p), { recursive: true });
  const tmp = `${p}.tmp`;
  writeFileSync(tmp, text, 'utf8');
  renameSync(tmp, p);
}

/** Coerces a loaded object into a valid DesktopPrefs (unknown/invalid values fall back to defaults). */
function sanitize(raw: Record<string, unknown>): DesktopPrefs {
  const out: DesktopPrefs = {
    ...DEFAULTS,
    hostFlags: { ...DEFAULTS.hostFlags },
    docker: { ...DEFAULTS.docker },
    autoModel: defaultAutoModel(),
    personalization: defaultPersonalization(),
    remote: { activeHostId: DEFAULT_REMOTE_PREFS.activeHostId, hosts: [] },
    background: { ...DEFAULT_BACKGROUND },
    fonts: sanitizeFontPrefs(DEFAULT_FONT_PREFS),
    cursors: { ...DEFAULT_CURSOR_PREFS },
  };
  for (const k of Object.keys(DEFAULTS) as Array<keyof DesktopPrefs>) {
    const v = raw[k];
    if (v === undefined) continue;
    const d = DEFAULTS[k];
    if (k === 'lastUsage') (out as any)[k] = v;
    // Nested object: validated field by field (the generic branch would copy it unchecked).
    else if (k === 'autoModel') out.autoModel = sanitizeAutoModel(v);
    else if (k === 'projectIcons') out.projectIcons = sanitizeProjectIcons(v);
    else if (k === 'personalization') out.personalization = sanitizePersonalization(v);
    else if (k === 'background') out.background = sanitizeBackgroundPrefs(v);
    else if (k === 'fonts') out.fonts = sanitizeFontPrefs(v);
    else if (k === 'cursors') out.cursors = sanitizeCursorPrefs(v);
    else if (k === 'remote') out.remote = sanitizeRemotePrefs(v);
    else if (k === 'docker') {
      // Both values reach a command line (docker exec <container>, compose cwd): strict checks.
      const dk = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
      if (typeof dk.container === 'string' && CONTAINER_RE.test(dk.container)) out.docker.container = dk.container;
      if (typeof dk.composeDir === 'string' && (dk.composeDir === '' || (isAbsolute(dk.composeDir) && !/["%<>|*?]/.test(dk.composeDir)))) out.docker.composeDir = dk.composeDir;
    }
    else if (k === 'hostFlags' && v && typeof v === 'object') {
      const h = v as Record<string, unknown>;
      if (typeof h.trustWorkspace === 'boolean') out.hostFlags.trustWorkspace = h.trustWorkspace;
      if (typeof h.disableSandbox === 'boolean') out.hostFlags.disableSandbox = h.disableSandbox;
      if (h.sandboxNetwork === '' || h.sandboxNetwork === 'restricted' || h.sandboxNetwork === 'enabled' || h.sandboxNetwork === 'proxy-only') out.hostFlags.sandboxNetwork = h.sandboxNetwork;
    } else if (Array.isArray(d)) {
      if (Array.isArray(v)) (out as any)[k] = k === 'openTabs' ? v.filter((t) => t && typeof t === 'object') : v.filter((x) => typeof x === 'string');
    } else if (typeof v === typeof d) (out as any)[k] = v;
  }
  if (out.launchMode !== 'launcher' && out.launchMode !== 'direct') out.launchMode = 'launcher';
  if (out.runtime !== 'local' && out.runtime !== 'docker' && out.runtime !== 'remote') out.runtime = 'local';
  // Files written before colorMode existed: keep the look the stored theme had.
  if (raw.colorMode === undefined) out.colorMode = THEMES[out.theme]?.light === false ? 'dark' : 'light';
  if (out.colorMode !== 'light' && out.colorMode !== 'dark' && out.colorMode !== 'system') out.colorMode = 'light';
  if (out.accent && !ACCENT_IDS.includes(out.accent)) out.accent = '';
  if (out.density !== 'comfortable' && out.density !== 'compact') out.density = 'comfortable';
  if (out.radius !== 'sm' && out.radius !== 'md' && out.radius !== 'lg') out.radius = 'md';
  if (!['narrow', 'normal', 'wide', 'full'].includes(out.chatWidth)) out.chatWidth = 'normal';
  if (out.skillInstallScope !== 'user' && out.skillInstallScope !== 'project') out.skillInstallScope = 'user';
  if (out.projectSort !== 'name' && out.projectSort !== 'recent') out.projectSort = 'recent';
  if (out.fontScale < 0.8 || out.fontScale > 1.4) out.fontScale = 1;
  if (!Number.isFinite(out.explorerWidth)) out.explorerWidth = 300;
  out.explorerWidth = Math.round(Math.min(560, Math.max(220, out.explorerWidth)));
  if (out.recentProjects.length > 12) out.recentProjects = out.recentProjects.slice(0, 12);
  if (out.openTabs.length > 30) out.openTabs = out.openTabs.slice(-30);
  return out;
}

function split(p: DesktopPrefs): { settings: Record<string, unknown>; state: Record<string, unknown> } {
  const settings: Record<string, unknown> = { schema_version: SCHEMA_VERSION };
  const state: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p)) (STATE_KEYS.has(k as keyof DesktopPrefs) ? state : settings)[k] = v;
  return { settings, state };
}

function persist(p: DesktopPrefs): void {
  const { settings, state } = split(p);
  const text = JSON.stringify(settings, null, 2) + '\n';
  if (text !== lastWritten) {
    lastWritten = text;
    writeAtomic(userSettingsPath(), text);
  }
  writeAtomic(statePath(), JSON.stringify(state, null, 2));
}

function load(): DesktopPrefs {
  const settings = readJson(userSettingsPath());
  const state = readJson(statePath()) || {};
  if (settings) {
    lastWritten = (() => {
      try {
        return readFileSync(userSettingsPath(), 'utf8');
      } catch {
        return '';
      }
    })();
    return sanitize({ ...settings, ...state });
  }
  // First run of 0.4+: migrate the old single file. Trust and sandbox
  // choices stored there are kept as they were (CORE-03: a migration never
  // widens permissions); a file without them gets the defaults.
  const legacy = readJson(legacyPath()) || {};
  const merged = sanitize(legacy);
  if (!legacy.theme || legacy.theme === 'cli') merged.theme = DEFAULTS.theme;
  if (!legacy.workspaces) {
    const seed = [legacy.lastProject, ...((legacy.recentProjects as unknown[]) || [])].filter((p): p is string => typeof p === 'string' && !!p);
    merged.workspaces = [...new Set(seed)];
    merged.expandedProjects = typeof legacy.lastProject === 'string' && legacy.lastProject ? [legacy.lastProject] : [];
  }
  persist(merged);
  return merged;
}

export function getPrefs(): DesktopPrefs {
  if (!cache) {
    cache = load();
    startWatching();
  }
  return cache;
}

export function setPrefs(patch: Partial<DesktopPrefs>): DesktopPrefs {
  const cur = getPrefs();
  const next = sanitize({ ...cur, ...patch, hostFlags: { ...cur.hostFlags, ...(patch.hostFlags || {}) }, docker: { ...cur.docker, ...(patch.docker || {}) } } as unknown as Record<string, unknown>);
  cache = next;
  persist(next);
  return next;
}

/** Reloads userSettings.json after an edit made outside the app. */
function startWatching(): void {
  if (watcher) return;
  const file = userSettingsPath();
  try {
    mkdirSync(dirname(file), { recursive: true });
    let timer: NodeJS.Timeout | null = null;
    watcher = watch(dirname(file), (_ev, name) => {
      if (name && String(name).toLowerCase() !== 'usersettings.json') return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        let text = '';
        try {
          text = readFileSync(file, 'utf8');
        } catch {
          return;
        }
        if (text === lastWritten) return;
        const parsed = readJson(file);
        if (!parsed) return; // half-written or invalid JSON: keep the current values
        lastWritten = text;
        const state = readJson(statePath()) || {};
        const before = cache;
        cache = sanitize({ ...parsed, ...state });
        prefsEvents.emit('changed', cache, before);
      }, 250);
    });
    watcher.on('error', () => undefined);
  } catch {
    /* watching is best effort */
  }
}
