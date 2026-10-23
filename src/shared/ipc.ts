import type { InitializeResult } from './msp/msp';
import type { MethodClass } from './method-policy';

/** How the desktop app found the Muse Code CLI on this machine. */
export interface CliInfo {
  found: boolean;
  /** Where the CLI was found. */
  source: 'override' | 'path' | 'default' | 'none';
  /** `muse.cmd` launcher (official install layout), when present. */
  launcherPath?: string;
  /** Install directory holding the launcher state files. */
  installDir?: string;
  /** Active `muse-bin-<version>.exe` (or a bare `muse.exe`). */
  binaryPath?: string;
  version?: string;
  channel?: string;
  /** Human-readable notes about anything odd found while resolving. */
  notes: string[];
}

export type LaunchMode = 'launcher' | 'direct';

/** Per-run flags passed to `muse serve`. Never persisted into CLI config. */
export interface HostFlags {
  trustWorkspace: boolean;
  disableSandbox: boolean;
  sandboxNetwork: '' | 'restricted' | 'enabled' | 'proxy-only';
}

/**
 * Preferences that belong to the desktop app itself (stored in the app's
 * own userData folder). They never replace or shadow Muse CLI settings.
 */
export interface DesktopPrefs {
  /** `cli` follows `tui.theme` from the CLI settings file (read-only). */
  theme: string;
  cliPathOverride: string;
  launchMode: LaunchMode;
  hostFlags: HostFlags;
  recentProjects: string[];
  lastProject: string;
  sidebarScope: 'project' | 'all';
  /** Project workspaces pinned in the sidebar (OpenCode-style). */
  workspaces: string[];
  /** Workspaces whose session list is expanded in the sidebar. */
  expandedProjects: string[];
  /** Open tabs, restored on next launch (read-only until the user acts). */
  openTabs: SavedTab[];
  activeTabIndex: number;
  showInternalItems: boolean;
  /** Last subscription-usage observation the host reported (display cache). */
  lastUsage: unknown | null;
  fontScale: number;
}

export interface SavedTab {
  kind: 'session' | 'draft';
  sessionId?: string;
  workspace: string;
}

export type HostState =
  | { status: 'idle' }
  | { status: 'starting'; log: string[] }
  | { status: 'ready'; init: InitializeResult; cli: CliInfo; startedAt: number }
  | { status: 'cli-missing'; cli: CliInfo }
  | { status: 'error'; message: string; log: string[]; cli?: CliInfo };

export interface ActivityEntry {
  at: number;
  method: string;
  cls: MethodClass | 'blocked' | 'unknown';
  ok: boolean;
  ms: number;
  error?: string;
}

export interface RpcErrorShape {
  code: number;
  message: string;
  data?: { kind?: string;[k: string]: unknown };
}

export type RpcOutcome<T = unknown> = { ok: true; result: T } | { ok: false; error: RpcErrorShape };

/** Read-only view of the CLI files the desktop shows (never written by the app). */
export interface CliFilesSnapshot {
  configDir: string;
  settingsPath: string;
  settingsExists: boolean;
  /** Raw parsed settings.json (read-only display, used for tui.* keys). */
  settings: Record<string, unknown> | null;
  tuiTheme: string | null;
  authPath: string;
  authExists: boolean;
}

export interface TerminalRequest {
  cwd?: string;
  /** Allow-listed CLI argument sets only; validated in main. */
  args: string[];
}

export interface TrashRequest {
  sessionId: string;
  /** `Session.path` as served by the CLI (…\sessions\YYYY\MM\DD\<id>\session.jsonl). */
  logPath: string;
}

export interface TrashResult {
  ok: boolean;
  /** Stable reason code when not ok. */
  reason?: 'invalid' | 'notFound' | 'inUse' | 'failed';
  error?: string;
}

/** Result of comparing the installed CLI with its release channel (read-only). */
export interface CliUpdateCheck {
  ok: boolean;
  channel: string;
  current?: string;
  latest?: string;
  updateAvailable?: boolean;
  /** Channel manifest `urgency`: none | encouraged | must_download. */
  urgency?: string;
  /** Channel manifest `notification_text`, when non-empty. */
  notes?: string;
  /** Whether this install can be updated from the app (official launcher layout). */
  canUpdate: boolean;
  checkedAt: number;
  error?: string;
}

export interface CliUpdateResult {
  ok: boolean;
  from?: string;
  to?: string;
  /** True when the active version actually changed. */
  changed?: boolean;
  error?: string;
}

export interface ExportRequest {
  sessionId: string;
  redacted: boolean;
}

export interface MuseApi {
  host: {
    state(): Promise<HostState>;
    start(): Promise<HostState>;
    restart(): Promise<HostState>;
    stop(): Promise<void>;
    stderr(): Promise<string[]>;
    onState(cb: (s: HostState) => void): () => void;
  };
  msp: {
    call<T = unknown>(method: string, params?: unknown, opts?: { userGesture?: boolean; timeoutMs?: number }): Promise<RpcOutcome<T>>;
    onNotification(cb: (method: string, params: any) => void): () => void;
    onServerRequest(cb: (method: string, params: any) => void): () => void;
    activity(): Promise<ActivityEntry[]>;
  };
  sessions: {
    /** Moves a stored session to the Windows Recycle Bin (see main/session-trash.ts). */
    trash(req: TrashRequest): Promise<TrashResult>;
  };
  cli: {
    locate(): Promise<CliInfo>;
    files(): Promise<CliFilesSnapshot>;
    openTerminal(req: TerminalRequest): Promise<{ ok: boolean; error?: string }>;
    exportSession(req: ExportRequest): Promise<{ ok: boolean; path?: string; error?: string; canceled?: boolean }>;
    installCommand(): Promise<string>;
    /** Reads the release channel manifest; never writes. */
    checkUpdate(): Promise<CliUpdateCheck>;
    /** Runs the official launcher's update step (user gesture only). */
    update(): Promise<CliUpdateResult>;
  };
  prefs: {
    get(): Promise<DesktopPrefs>;
    set(patch: Partial<DesktopPrefs>): Promise<DesktopPrefs>;
  };
  dialog: {
    pickFolder(): Promise<string | null>;
    pickImage(): Promise<{ name: string; mediaType: string; base64: string } | null>;
  };
  shell: {
    openExternal(url: string): Promise<void>;
    showItemInFolder(path: string): Promise<void>;
    copy(text: string): Promise<void>;
  };
  fs: {
    isDirectory(path: string): Promise<boolean>;
    gitBranch(path: string): Promise<string | null>;
  };
  app: {
    version(): Promise<string>;
  };
}
