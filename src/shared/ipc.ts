import type { InitializeResult } from './msp/msp';
import type { MethodClass } from './method-policy';
import type { AutoModelPrefs } from './auto-model';
import type { CapabilitySnapshot } from './capabilities';
import type { AuditEntry } from './audit';
import type { ProjectIcon, ProjectSort } from './project-icon';
import type { GitStatusResult } from './git';
import type { DiffBase, DiffHunk, DiffLineItem, DiffLineKind, GitDiffRequest, GitDiffResult, ParsedDiff, SideBySideRow } from './diff';
import type { TelemetrySnapshot } from './telemetry';
import type { ComposedContext, ContextBlockInput, ContextKind, PersonalizationPrefs } from './context-composer';
import type { MemoryCreateInput, MemoryFilter, MemoryItem, MemoryScope, MemorySelectRequest, MemoryUpdatePatch } from './memory';
import type { RagHit, RagIndexRequest, RagMessageInput, RagSearchRequest, RagSessionRow, RagStats } from './rag';
import type { CacheScopeRow, ProjectSummary } from './cache';
import type { IntegrationStatus, SecretKind, SecretMeta, SecretSetRequest } from './secrets';
import type {
  GitHubBranch,
  GitHubCheckRun,
  GitHubCommit,
  GitHubConnectResult,
  GitHubIssue,
  GitHubPull,
  GitHubRepo,
  GitHubStatus,
} from './github';
import type { VercelDeployment, VercelDomain, VercelEnvVar, VercelProject, VercelStatus, VercelTeam } from './vercel';
import type { TelegramPairingCode, TelegramWorkerStatus } from './telegram';
import type { RemoteHost, RemotePrefs, RemoteProbeResult } from './remote';
import type { PipelineJob, PipelineStartRequest } from './pipeline';
import type { BackgroundPrefs } from './background';
import type { FontPrefs } from './fonts';
import type { CursorPrefs, CursorRole } from './cursors';

export type { GitChangeEntry, GitChangeGroup, GitChangeItem, GitFileKind, GitGroupKey, GitStatusResult, GitStatusState } from './git';
export type { DiffBase, DiffHunk, DiffLineItem, DiffLineKind, GitDiffRequest, GitDiffResult, ParsedDiff, SideBySideRow };
export type { TelemetrySnapshot, TelemetrySummary, TurnTelemetryRow } from './telemetry';
export type { ComposedContext, ContextBlockInput, ContextKind, PersonalizationPrefs };
export type { MemoryCreateInput, MemoryFilter, MemoryItem, MemoryScope, MemorySelectRequest, MemoryUpdatePatch };
export type { RagHit, RagIndexRequest, RagMessageInput, RagSearchRequest, RagSessionRow, RagStats };
export type { CacheScopeRow, ProjectSummary };
export type { IntegrationStatus, SecretKind, SecretMeta, SecretSetRequest };
export type { GitHubBranch, GitHubCheckRun, GitHubCommit, GitHubConnectResult, GitHubIssue, GitHubPull, GitHubRepo, GitHubStatus };
export type { VercelDeployment, VercelDomain, VercelEnvVar, VercelProject, VercelStatus, VercelTeam };

/** How the desktop app found the Muse Code CLI on this machine. */
export interface CliInfo {
  found: boolean;
  /** Where the CLI was found. `docker`: runs inside `container` through `docker exec`. */
  source: 'override' | 'path' | 'default' | 'none' | 'docker' | 'remote';
  /** Docker runtime: container name (validated in prefs). */
  container?: string;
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

/** Where `muse serve` and the one-shot commands run. */
export type Runtime = 'local' | 'docker' | 'remote';

export interface DockerPrefs {
  /** Container that runs the CLI (`docker exec -i <container> muse serve`). */
  container: string;
  /** Folder with docker-compose.yml; '' = Desktop's own copy (~/.config/muse-desktop/docker). */
  composeDir: string;
}

export type DockerState = 'docker-missing' | 'engine-down' | 'container-missing' | 'container-stopped' | 'running';

export interface DockerStatus {
  state: DockerState;
  container: string;
  /** Resolved compose folder. */
  composeDir: string;
  overrideFile: string;
  /** Docker Engine version when the engine answers. */
  serverVersion?: string;
  /** Windows folders bind-mounted into the container (from `docker inspect`). */
  mounts: string[];
  /** Vietnamese explanation with the fix. */
  message: string;
}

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
  /** Light/dark choice for paired themes (`system` follows Windows). */
  colorMode: 'light' | 'dark' | 'system';
  /** Accent id from ACCENTS (src/shared/themes.ts); '' = the theme's own. */
  accent: string;
  density: 'comfortable' | 'compact';
  /** Corner radius of cards and controls. */
  radius: 'sm' | 'md' | 'lg';
  /** Max width of the chat column. */
  chatWidth: 'narrow' | 'normal' | 'wide' | 'full';
  /** `true`: always reduce motion. `false`: follow the Windows setting. */
  reduceMotion: boolean;
  cliPathOverride: string;
  launchMode: LaunchMode;
  hostFlags: HostFlags;
  /** CLI on this machine or inside a Docker container (docs/docker.md). */
  runtime: Runtime;
  docker: DockerPrefs;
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
  /** Opt-in Windows auto-start for the Telegram worker (TG-01). */
  telegramAutoStart?: boolean;
  /** Optional Telegram MCP feature toggle (TG-03). */
  telegramMcpEnabled?: boolean;
  /** Remote hosts for WSS Gateway (REMOTE-01). */
  remote?: RemotePrefs;
  /** Custom background artwork & contrast settings (UI-01). */
  background?: BackgroundPrefs;
  /** Per-area typography settings (UI-02). */
  fonts?: FontPrefs;
  /** Custom SVG/raster cursor pack inside the app window (UI-03). */
  cursors?: CursorPrefs;
  /** Last subscription-usage observation the host reported (display cache). */
  lastUsage: unknown | null;
  fontScale: number;
  /** Name shown in the profile menu (Desktop only; the Meta account is unchanged). */
  displayName: string;
  /** Put every session this app loads into the `allowAll` approval mode. */
  autoApprove: boolean;
  /** Model and effort for new sessions unless the user picks others. */
  defaultModel: string;
  defaultEffort: string;
  /** One-time: model/effort written into the CLI settings when they were unset. */
  cliDefaultsApplied: boolean;
  /** One-time: the Browser MCP offer was shown. */
  browserMcpPrompted: boolean;
  /** Last install target chosen in the Skills screen. */
  skillInstallScope: 'user' | 'project';
  /** File Explorer sidebar on the right of the chat (Ctrl+Shift+E). */
  explorerOpen: boolean;
  /** Its width in px (220–560). */
  explorerWidth: number;
  /** "Tự động" model mode: model + effort per input kind (src/shared/auto-model.ts). */
  autoModel: AutoModelPrefs;
  /** Order of the sidebar "Dự án" section (src/shared/project-icon.ts orderProjects). */
  projectSort: ProjectSort;
  /** Hide pinned projects that have no chat. */
  hideEmptyProjects: boolean;
  /** Icon chosen per project path ("Đổi biểu tượng"); a project without one shows the detected icon. */
  projectIcons: Record<string, ProjectIcon>;
  /** The "Dự án" section is collapsed (state.json). */
  projectsCollapsed: boolean;
  /** User personalization profile and context token budget (MEM-01, userSettings.json). */
  personalization: PersonalizationPrefs;
}

// ---------------------------------------------------------------------------
// File Explorer, voice, media
// ---------------------------------------------------------------------------

export interface DirEntry {
  name: string;
  /** Path relative to the project root, `/`-separated. */
  rel: string;
  dir: boolean;
  size?: number;
}

export interface DirListing {
  ok: boolean;
  entries: DirEntry[];
  /** More than the cap (2000 entries); the rest is not shown. */
  truncated?: boolean;
  error?: string;
}

/** File/folder search across one pinned project (File Explorer search box). */
export interface FileSearch {
  ok: boolean;
  /** Best matches first, at most 200. */
  results: DirEntry[];
  /** Number of matches before the cap. */
  total: number;
  /** The project has more files than the index holds (60 000). */
  capped?: boolean;
  error?: string;
}

export interface TranscribeResult {
  ok: boolean;
  text?: string;
  error?: string;
}

/** A user-picked video the main process may upload (path stays in main). */
export interface VideoRef {
  token: string;
  name: string;
  mediaType: string;
  size: number;
}

export interface VideoUpload {
  ok: boolean;
  uploadId?: string;
  /** Absolute local path, for `TurnInputPart.sourcePath`. */
  sourcePath?: string;
  error?: string;
}

/** A media file inside the session's workspace, served through `muse-media:`. */
/** What the clipboard holds that the composer can paste (CHAT-01). */
export interface ClipboardState {
  hasText: boolean;
  hasImage: boolean;
}

/** The clipboard image as PNG for "Dán ảnh", or why not. */
export type ClipboardImage = { ok: true; mime: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp'; base64: string } | { ok: false; error: string };

export interface MediaFile {
  path: string;
  /** `muse-media://file/…`; empty for `model` (3D files are not served, only opened or saved). */
  url: string;
  kind: 'image' | 'video' | 'model';
  size: number;
}

// ---------------------------------------------------------------------------
// CLI administration (one-shot `muse skills|mcp|plugins` commands)
// ---------------------------------------------------------------------------

export interface OpResult {
  ok: boolean;
  error?: string;
  /** Short human-readable lines about what happened. */
  details?: string[];
}

export interface SkillRow {
  id: string;
  name: string;
  displayName: string;
  description: string;
  /** `on` | `off` | `userInvocableOnly` (open vocabulary). */
  activation: string;
  /** `bundled` | `user` | `project` | `plugin` (open vocabulary). */
  scope: string;
  path: string;
  /** Token a `skill` turn input part submits. */
  selector: string;
  diagnostics: string[];
}

export interface SkillsSnapshot {
  ok: boolean;
  skills: SkillRow[];
  workspace?: string;
  error?: string;
}

export interface SkillCandidate {
  /** Folder relative to the downloaded repository root ('' = root). */
  relPath: string;
  name: string;
  description: string;
}

export interface SkillPreview {
  ok: boolean;
  token?: string;
  /** Normalized source, e.g. `owner/repo@ref:path`. */
  source?: string;
  candidates: SkillCandidate[];
  error?: string;
}

export interface SkillInstallRequest {
  token: string;
  relPaths: string[];
  scope: 'user' | 'project';
  workspace?: string;
  force: boolean;
}

export type SkillAction = 'enable' | 'disable' | 'user-only';

export interface McpEntry {
  name: string;
  scope: 'user' | 'project';
  config: Record<string, unknown>;
  file: string;
}

export interface McpSnapshot {
  ok: boolean;
  entries: McpEntry[];
  userFile: string;
  /** `.mcp.json` of the repository that holds the workspace, when there is one. */
  projectFile: string | null;
  error?: string;
}

export interface McpSaveRequest {
  name: string;
  /** Set when editing an existing entry (may differ from `name` on rename). */
  oldName?: string;
  scope: 'user' | 'project';
  /** One server object, as text (validated by the CLI). */
  json: string;
  workspace?: string;
}

export interface PluginsSnapshot {
  ok: boolean;
  plugins: Array<Record<string, unknown>>;
  available: Array<Record<string, unknown>>;
  marketplaces: Array<Record<string, unknown>>;
  error?: string;
}

export type PluginOp =
  | { op: 'install'; target: string; autoEnable?: boolean }
  | { op: 'enable' | 'disable' | 'remove' | 'update'; id: string }
  | { op: 'marketplaceAdd'; name: string; source: string }
  | { op: 'marketplaceUpdate' | 'marketplaceRemove'; name: string };

export interface HooksSnapshot {
  /** `hooks` member of the user settings.json (read-only view). */
  user: unknown;
  userFile: string;
  /** `hooks` member of `<project>/.muse/hooks.json` when a project is selected. */
  project: unknown;
  projectFile: string | null;
}

export interface HookRecipeOpRequest {
  recipeId: string;
  scope: 'user' | 'project';
  workspace?: string;
  enabled?: boolean;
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
  /**
   * The host died on its own and Desktop is starting it again (src/shared/host-health.ts).
   * `nextRetryAt`: when the next attempt starts; `null` while an attempt runs.
   * Never entered after the user stopped the host.
   */
  | { status: 'reconnecting'; attempt: number; maxAttempts: number; nextRetryAt: number | null; reason: string; log: string[]; cli?: CliInfo }
  /** `docker`: Docker is installed but has no usable Muse container yet (engine down or container missing). */
  | { status: 'cli-missing'; cli: CliInfo; docker?: DockerState }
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
  /** `trust.json` of the CLI (read-only): normalized folder path -> decision (src/shared/permissions.ts). */
  trustPath: string;
  trust: Record<string, string>;
}

/** The audit log (src/main/audit-log.ts), newest entry first. */
export interface AuditSnapshot {
  path: string;
  entries: AuditEntry[];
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
  /** Text the Trash shows for the chat (its name or first message); cut to 200 characters in main. */
  title?: string;
  /** `Session.workspaceRoot`; main derives the scope from it. */
  workspaceRoot?: string;
}

export interface TrashResult {
  ok: boolean;
  /** Id of the new Trash entry when ok. */
  id?: string;
  /** Stable reason code when not ok. */
  reason?: 'invalid' | 'notFound' | 'inUse' | 'failed';
  error?: string;
}

/** Where a trashed chat belonged: no project (general folder), a pinned project, or another folder. */
export type TrashScope = { kind: 'general' } | { kind: 'project' | 'folder'; path: string };

/** One chat in Muse Desktop's Trash (src/main/app-trash.ts). */
export interface TrashEntry {
  id: string;
  sessionId: string;
  title: string;
  scope: TrashScope;
  /** ISO times; the entry is deleted for good at `expiresAt` (deletedAt + 7 days). */
  deletedAt: string;
  expiresAt: string;
  bytes: number;
}

export interface TrashSnapshot {
  entries: TrashEntry[];
  error?: string;
}

export interface TrashRestoreResult {
  ok: boolean;
  sessionId?: string;
  scope?: TrashScope;
  /** `exists`: something is at the original path again (never overwritten). */
  reason?: 'invalid' | 'notFound' | 'exists' | 'failed';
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

/** Who made a temp task (src/main/temp-manager.ts). */
export interface TempOwner {
  kind: 'voice' | 'skill-download' | 'docker-copy' | 'export' | 'library-import' | (string & {});
  sessionId?: string;
  label?: string;
}

/** Where a temp task also lives outside this machine's temp root. */
export interface TempRemote {
  runtime: 'docker';
  container: string;
  /** `${CONTAINER_TEMP_ROOT}/<task-id>` inside the container (src/main/temp-manager.ts). */
  path: string;
}

/** One `<temp root>/<task-id>/` folder, as Diagnostics lists it. */
export interface TempEntry {
  id: string;
  owner: TempOwner;
  createdAt: string;
  expiresAt: string;
  releasedAt: string | null;
  bytes: number;
  /** A live process still holds it (its pid, not released) or a file in it is open. */
  inUse: boolean;
  remote?: TempRemote;
}

export interface TempSnapshot {
  root: string;
  tasks: TempEntry[];
}

/** Cached sidebar preview of one session (src/main/previews.ts). */
export interface SessionPreview {
  title: string | null;
  firstPrompt: string | null;
}

/** What a Library file is, from its MIME type (src/main/library-store.ts). */
export type LibraryKind = 'image' | 'video' | 'audio' | 'document' | 'other';

/** How a file came into the Library: Thêm file…, dropped, pasted, or attached from the composer. */
export type LibrarySource = 'import' | 'drop' | 'paste' | 'attach';

/** One file of the Library (LIB-01). The blob lives in `<data>/library/blobs/<sha[0..2]>/<sha256>`. */
export interface LibraryItem {
  id: string;
  name: string;
  mime: string;
  kind: LibraryKind;
  size: number;
  sha256: string;
  tags: string[];
  source: LibrarySource;
  /** ISO times. */
  createdAt: string;
  updatedAt: string;
  /** A PNG thumbnail exists (`muse-media://thumb/<id>`). */
  hasThumb: boolean;
  /** How many chat turns reference it; a referenced file cannot be deleted. */
  refs: number;
}

/** `small` < 1 MB, `medium` 1–10 MB, `large` > 10 MB. */
export type LibrarySize = 'small' | 'medium' | 'large';

export interface LibraryFilter {
  /** Part of the name (case and Vietnamese diacritics ignored). */
  q?: string;
  kind?: LibraryKind;
  /** ISO time: added at or after it. */
  since?: string;
  tag?: string;
  size?: LibrarySize;
}

export interface LibrarySnapshot {
  items: LibraryItem[];
  /** Every tag in use, sorted. */
  tags: string[];
  error?: string;
}

export interface LibraryAddResult {
  ok: boolean;
  /** Added or already present items, in the order given. */
  items: LibraryItem[];
  added: number;
  /** Same content (sha256) was already in the Library: no new blob, no new row. */
  existing: number;
  errors: string[];
  canceled?: boolean;
}

/** `TurnInputPart`s built in main from Library items at send time (LIB-02). */
export type LibraryPart = { type: 'image'; mediaType: string; base64Data: string } | { type: 'video'; uploadId: string };

export interface LibraryPayload {
  ok: boolean;
  /** In the order of the ids given. */
  parts: LibraryPart[];
  /** Vietnamese reason: a file was refused (CLI types/limits), is gone, or changed since it was added. */
  error?: string;
}

/** Result of adding one item (paste). */
export type LibraryAddOne = { ok: true; item: LibraryItem; existed: boolean } | { ok: false; error: string };

/** "Thay file…": `unchanged` when the picked file has the same content. */
export type LibraryReplaceResult = { ok: true; item: LibraryItem; unchanged: boolean } | { ok: false; error: string; canceled?: boolean };

export interface LibraryRef {
  sessionId: string;
  turnId: string;
  createdAt: string;
}

export interface LibraryRefs {
  count: number;
  refs: LibraryRef[];
}

/** `running` until the model answered (`done`) or the run broke (`failed`). */
export type AnalysisStatus = 'running' | 'done' | 'failed';

/** One version of the analysis of a Library file (LIB-03, src/main/analysis-store.ts). */
export interface AnalysisVersion {
  id: string;
  attachmentId: string;
  /** Content of the file this version describes. */
  sha256: string;
  /** 1, 2, … per file; a re-analysis adds a version and keeps the older ones. */
  version: number;
  status: AnalysisStatus;
  /** The model's answer (`done` only). */
  content: string | null;
  modelId: string | null;
  cliVersion: string | null;
  prompt: string;
  /** Hidden session (`<data>/analysis`) and turn that produced it. */
  sessionId: string | null;
  turnId: string | null;
  /** Who started it: `user` (Phân tích / Phân tích lại in the Thư viện). */
  source: string;
  /** ISO times. */
  createdAt: string;
  completedAt: string | null;
  error: string | null;
  /** The file's content changed since (its sha256 differs from this version's). */
  stale: boolean;
}

export interface AnalysisHistory {
  /** Newest `done` version (stale or not), null when none. */
  current: AnalysisVersion | null;
  /** The version being produced now, if any. */
  running: AnalysisVersion | null;
  /** Every version, newest first. */
  versions: AnalysisVersion[];
  error?: string;
}

/** Facts of the run recorded once the hidden session and turn exist. */
export interface AnalysisRun {
  sessionId: string;
  turnId?: string;
  modelId?: string;
  cliVersion?: string;
}

export type AnalysisBegin = { ok: true; analysis: AnalysisVersion } | { ok: false; error: string };

/** `running` until the edit turn ends; `noResult`: the turn ended without a new image file (CHAT-03). */
export type ImageVersionStatus = 'running' | 'done' | 'noResult' | 'failed';

/** One "Chỉnh sửa" of a session image (CHAT-03, src/main/image-versions.ts). The source file is never overwritten by Desktop. */
export interface ImageVersion {
  id: string;
  sessionId: string;
  /** Absolute (real) path of the edited image inside the session's workspace. */
  sourcePath: string;
  sourceSha256: string;
  /** The user's edit request (the turn text adds Desktop's fixed instructions around it). */
  prompt: string;
  status: ImageVersionStatus;
  /** The new image the turn produced, inside the workspace. */
  resultPath: string | null;
  turnId: string | null;
  modelId: string | null;
  cliVersion: string | null;
  createdAt: string;
  completedAt: string | null;
  error: string | null;
  /** The source file's content changed during the edit (Desktop's copy of the original is still there). */
  sourceChanged: boolean;
}

/** One image of a version chain as the viewer shows it. */
export interface ImageNode {
  /** Workspace path of the image (copy, save and edit start from it). */
  path: string;
  url: string;
  /** Served from Desktop's copy taken when this image was edited (`muse-media://imgsrc/<versionId>`): `imageVersions.copySource` / `saveSource` use this id. */
  copyOf: string | null;
}

/** The versions around one image: its original, then every edit of it or of its results, oldest first. */
export interface ImageChain {
  original: ImageNode;
  versions: Array<{ version: ImageVersion; result: ImageNode | null }>;
}

export type ImageEditBegin =
  | { ok: true; version: ImageVersion; part: { type: 'image'; mediaType: string; base64Data: string }; text: string }
  | { ok: false; error: string };

/** Groups of Settings ▸ Lưu trữ (STORE-02, src/main/storage.ts). */
export type StorageGroup = 'library' | 'memory' | 'rag' | 'cache' | 'trash' | 'temp' | 'db';

export interface StorageRow {
  group: StorageGroup;
  /** Folder of the group. */
  path: string;
  bytes: number;
  files: number;
  /** `original`: the user's data ("dữ liệu gốc"); `rebuildable`: can be made again ("tái tạo được"). */
  kind: 'original' | 'rebuildable';
  /** "Dọn…" is offered (RAG, Cache, Trash, Temp). */
  clearable: boolean;
  /** The folder exists yet. */
  exists: boolean;
}

export interface StorageSummary {
  rows: StorageRow[];
  db: DbStatus;
  error?: string;
}

/** One thing `clear` would delete: a top-level entry of the folder, a Trash entry, or a Temp task. */
export interface StoragePlanItem {
  id: string;
  name: string;
  bytes: number;
}

export interface StoragePlan {
  group: StorageGroup;
  ok: boolean;
  items: StoragePlanItem[];
  /** Total of `items`. */
  bytes: number;
  /** Why the group cannot be cleared. */
  error?: string;
}

export interface StorageClearResult {
  ok: boolean;
  removed: StoragePlanItem[];
  failed: Array<StoragePlanItem & { error: string }>;
  bytes: number;
  error?: string;
}

/** Muse Desktop's own data and temp roots (src/main/app-paths.ts). */
export interface AppPaths {
  dataRoot: string;
  tempRoot: string;
}

export interface DbBackup {
  /** File name inside `<db>/backups` (`app-<UTC stamp>-v<version>.db`). */
  name: string;
  /** ISO time the backup was written. */
  at: string;
  bytes: number;
}

/** The app database (src/main/db.ts). `error` keeps the app on the recovery screen. */
export interface DbStatus {
  state: 'ok' | 'error';
  /** `<data>/db/app.db`. */
  path: string;
  /** Schema version applied (0 when nothing could be read). */
  version: number;
  /** Newest schema version this build knows. */
  latest: number;
  sizeBytes: number;
  fts5: boolean;
  /** First line of `PRAGMA integrity_check` (`ok` when healthy), null when it could not run. */
  integrity: string | null;
  /** Newest first. */
  backups: DbBackup[];
  /** Vietnamese reason when `state` is `error`. */
  message?: string;
}

export interface MuseApi {
  host: {
    state(): Promise<HostState>;
    start(): Promise<HostState>;
    restart(): Promise<HostState>;
    stop(): Promise<void>;
    stderr(): Promise<string[]>;
    onState(cb: (s: HostState) => void): () => void;
    /** Methods the connected CLI serves, and why the others are off (src/shared/capabilities.ts). */
    capabilities(): Promise<CapabilitySnapshot | null>;
    onCapabilities(cb: (c: CapabilitySnapshot | null) => void): () => void;
  };
  msp: {
    call<T = unknown>(method: string, params?: unknown, opts?: { userGesture?: boolean; timeoutMs?: number }): Promise<RpcOutcome<T>>;
    onNotification(cb: (method: string, params: any) => void): () => void;
    onServerRequest(cb: (method: string, params: any) => void): () => void;
    activity(): Promise<ActivityEntry[]>;
  };
  sessions: {
    /** Moves a stored session into Muse Desktop's Trash (see main/app-trash.ts). */
    trash(req: TrashRequest): Promise<TrashResult>;
  };
  trash: {
    /** Trashed chats, newest first. */
    list(): Promise<TrashSnapshot>;
    /** Moves an entry back to its original paths. */
    restore(id: string): Promise<TrashRestoreResult>;
    /** Deletes one entry for good. */
    purge(id: string): Promise<OpResult>;
    /** Deletes every entry for good; `details` lists the removed ids. */
    empty(): Promise<OpResult>;
    /** Main removed entries on its own (the 7-day purge); reload the list. */
    onChanged(cb: () => void): () => void;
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
    /** userSettings.json was edited outside the app. */
    onChanged(cb: (p: DesktopPrefs) => void): () => void;
    path(): Promise<string>;
  };
  admin: {
    skillsList(workspace?: string): Promise<SkillsSnapshot>;
    /** Downloads a GitHub repository (or subfolder) and lists the skills in it. */
    skillsPreview(url: string): Promise<SkillPreview>;
    skillsInstall(req: SkillInstallRequest): Promise<OpResult>;
    skillSet(id: string, action: SkillAction, scope: string, workspace?: string): Promise<OpResult>;
    skillRemove(row: SkillRow, workspace?: string): Promise<OpResult>;
    mcpList(workspace?: string): Promise<McpSnapshot>;
    mcpSave(req: McpSaveRequest): Promise<OpResult>;
    mcpRemove(name: string, scope: 'user' | 'project', workspace?: string): Promise<OpResult>;
    mcpTest(name: string, scope: 'user' | 'project', workspace?: string): Promise<OpResult>;
    mcpToggle(name: string, scope: 'user' | 'project', enabled: boolean, workspace?: string): Promise<OpResult>;
    mcpLogin(name: string, workspace?: string): Promise<OpResult>;
    pluginsList(): Promise<PluginsSnapshot>;
    pluginOp(op: PluginOp): Promise<OpResult>;
    hooksList(workspace?: string): Promise<HooksSnapshot>;
    hookInstall(req: HookRecipeOpRequest): Promise<OpResult>;
    hookToggle(req: HookRecipeOpRequest): Promise<OpResult>;
    hookRemove(req: HookRecipeOpRequest): Promise<OpResult>;
  };
  dialog: {
    pickFolder(): Promise<string | null>;
    pickImage(): Promise<{ name: string; mediaType: string; base64: string } | null>;
    /** Images/videos picked in a dialog in main, added to the Library (the composer attaches them by reference). */
    pickAttachment(): Promise<LibraryAddResult>;
  };
  voice: {
    /** 16 kHz mono WAV, base64. Runs `muse voice transcribe` (model usage; mic button only). */
    transcribe(wavBase64: string): Promise<TranscribeResult>;
  };
  media: {
    /** Validates a dropped video file (mp4/mov, ≤ 50 MB). */
    registerVideo(path: string): Promise<VideoRef | { error: string }>;
    /** Sends a registered video to the session with media/upload (on Send). */
    uploadVideo(token: string, sessionId: string): Promise<VideoUpload>;
    /** Media files among `candidates` (absolute or workspace-relative) inside the session's workspace. */
    resolve(sessionId: string, candidates: string[]): Promise<MediaFile[]>;
    saveAs(sessionId: string, path: string): Promise<{ ok: boolean; path?: string; error?: string; canceled?: boolean }>;
    /** "Sao chép ảnh": main checks the file like `resolve` and puts the image (PNG/JPEG) on the clipboard. */
    copyImage(sessionId: string, path: string): Promise<{ ok: boolean; error?: string }>;
    /** "Mở" a 3D file (GLB/FBX/USDZ) inside the session's workspace with the app Windows associates with it (CHAT-05). */
    openArtifact(sessionId: string, path: string): Promise<{ ok: boolean; error?: string }>;
    /** "Tải về" an image a tool returned (`item/readOutput` of `modelVisibleContent[].outputRef`); `name` is the tool's file name. */
    saveToolImage(sessionId: string, itemId: string, ref: string, name: string): Promise<{ ok: boolean; path?: string; error?: string; canceled?: boolean }>;
  };
  /** Image edits of session images (CHAT-03): version chain, the edit turn's record, Desktop's copy of each edited image. */
  imageVersions: {
    /** Versions around `path` (null when it was never edited nor produced by an edit). */
    chain(sessionId: string, path: string): Promise<ImageChain | null>;
    /** After the user confirmed: checks the image, keeps a copy, adds a `running` version; returns the turn's image part and text. */
    begin(sessionId: string, path: string, prompt: string): Promise<ImageEditBegin>;
    setRun(id: string, run: { turnId?: string; modelId?: string; cliVersion?: string }): Promise<OpResult>;
    /** The edit turn completed: the first new image among `candidates` (or the suggested name) becomes the result, else `noResult`. */
    complete(id: string, candidates: string[]): Promise<{ ok: boolean; version?: ImageVersion; error?: string }>;
    fail(id: string, error: string): Promise<OpResult>;
    /** Desktop's copy of the image version `id` edited: to the clipboard (PNG/JPEG) or saved where the user picks. */
    copySource(id: string): Promise<{ ok: boolean; error?: string }>;
    saveSource(id: string): Promise<{ ok: boolean; path?: string; error?: string; canceled?: boolean }>;
  };
  shell: {
    openExternal(url: string): Promise<void>;
    showItemInFolder(path: string): Promise<void>;
    copy(text: string): Promise<void>;
  };
  /** Clipboard reads for the composer context menu (CHAT-01); writes go through `shell.copy` / `media.copyImage`. */
  clipboard: {
    state(): Promise<ClipboardState>;
    readText(): Promise<string>;
    readImage(): Promise<ClipboardImage>;
  };
  fs: {
    isDirectory(path: string): Promise<boolean>;
    gitBranch(path: string): Promise<string | null>;
    /** One level of a pinned project folder (path checked in main). */
    listDir(root: string, rel: string): Promise<DirListing>;
    /** Finds files and folders whose path matches `query` (`force` rebuilds the index). */
    searchFiles(root: string, query: string, force?: boolean): Promise<FileSearch>;
    /** Icon detected from the top-level names of a pinned project (`folder` for anything else). */
    projectIcon(root: string): Promise<ProjectIcon>;
    /** Local path of a dropped File (Electron webUtils). */
    pathForFile(file: File): string;
  };
  git: {
    /** Git working-tree and index status for a pinned project folder. */
    status(root: string): Promise<GitStatusResult>;
    /** Read-only unified diff for a file inside a pinned project folder. */
    diff(root: string, req: GitDiffRequest): Promise<GitDiffResult>;
  };
  telemetry: {
    /** Local per-turn token & latency telemetry stored in AppData SQLite (TOK-01). */
    snapshot(limit?: number): Promise<TelemetrySnapshot>;
    clear(): Promise<{ ok: boolean }>;
  };
  memory: {
    /** Long-term scoped memories stored in AppData SQLite (MEM-02). */
    list(filter?: MemoryFilter): Promise<MemoryItem[]>;
    create(input: MemoryCreateInput): Promise<{ ok: boolean; item?: MemoryItem; error?: string }>;
    update(id: string, patch: MemoryUpdatePatch): Promise<{ ok: boolean; item?: MemoryItem; error?: string }>;
    remove(id: string): Promise<{ ok: boolean; error?: string }>;
    select(req: MemorySelectRequest): Promise<MemoryItem[]>;
  };
  rag: {
    /** Local FTS5 RAG index over chat history (MEM-03). */
    indexSession(req: RagIndexRequest): Promise<{ ok: boolean; chunks: number }>;
    search(req: RagSearchRequest): Promise<RagHit[]>;
    listSessions(): Promise<RagSessionRow[]>;
    setExcluded(sessionId: string, excluded: boolean): Promise<{ ok: boolean }>;
    deleteSession(sessionId: string): Promise<{ ok: boolean }>;
    clearAll(): Promise<{ ok: boolean }>;
    stats(): Promise<RagStats>;
  };
  cache: {
    /** Scoped project & general-chat cache summaries (CACHE-01). */
    list(): Promise<CacheScopeRow[]>;
    refreshSummary(root: string, label: string): Promise<{ ok: boolean; summary?: ProjectSummary; error?: string }>;
    clearScope(scopeId: string): Promise<{ ok: boolean; error?: string }>;
  };
  secrets: {
    /** Device-bound encrypted secrets (secrets.json). Never returns plaintext. */
    filePath(): Promise<string>;
    list(): Promise<SecretMeta[]>;
    set(req: SecretSetRequest): Promise<{ ok: boolean; error?: string }>;
    remove(name: string): Promise<{ ok: boolean; error?: string }>;
    test(name: string): Promise<{ ok: boolean; status: string; message: string }>;
    openFolder(): Promise<{ ok: boolean; error?: string }>;
  };
  github: {
    status(): Promise<GitHubStatus>;
    connect(opts?: { writeScope?: boolean }): Promise<GitHubConnectResult>;
    connectPat(token: string): Promise<GitHubConnectResult>;
    disconnect(): Promise<{ ok: boolean }>;
    repos(): Promise<{ ok: boolean; repos: GitHubRepo[]; error?: string }>;
    branches(owner: string, repo: string): Promise<{ ok: boolean; branches: GitHubBranch[]; error?: string }>;
    commits(owner: string, repo: string, branch?: string): Promise<{ ok: boolean; commits: GitHubCommit[]; error?: string }>;
    pulls(owner: string, repo: string): Promise<{ ok: boolean; pulls: GitHubPull[]; error?: string }>;
    issues(owner: string, repo: string): Promise<{ ok: boolean; issues: GitHubIssue[]; error?: string }>;
    checks(owner: string, repo: string, ref: string): Promise<{ ok: boolean; checks: GitHubCheckRun[]; error?: string }>;
    mergePull(owner: string, repo: string, number: number): Promise<{ ok: boolean; error?: string }>;
    closeIssue(owner: string, repo: string, number: number): Promise<{ ok: boolean; error?: string }>;
    clone(cloneUrl: string, repoName: string): Promise<{ ok: boolean; path?: string; error?: string; canceled?: boolean }>;
  };
  vercel: {
    status(): Promise<VercelStatus>;
    connect(): Promise<{ ok: boolean; error?: string }>;
    disconnect(): Promise<{ ok: boolean }>;
    teams(): Promise<{ ok: boolean; teams: VercelTeam[]; error?: string }>;
    projects(teamId?: string): Promise<{ ok: boolean; projects: VercelProject[]; error?: string }>;
    deployments(projectId: string, teamId?: string): Promise<{ ok: boolean; deployments: VercelDeployment[]; error?: string }>;
    logs(deploymentId: string, teamId?: string): Promise<{ ok: boolean; lines: string[]; error?: string }>;
    domains(projectId: string, teamId?: string): Promise<{ ok: boolean; domains: VercelDomain[]; error?: string }>;
    envVars(projectId: string, teamId?: string): Promise<{ ok: boolean; envs: VercelEnvVar[]; error?: string }>;
    redeploy(deploymentId: string, name: string, teamId?: string): Promise<{ ok: boolean; error?: string }>;
    rollback(projectId: string, deploymentId: string, teamId?: string): Promise<{ ok: boolean; error?: string }>;
    upsertEnvVar(projectId: string, key: string, value: string, target: string[], teamId?: string): Promise<{ ok: boolean; error?: string }>;
  };
  telegram: {
    status(): Promise<TelegramWorkerStatus>;
    start(): Promise<{ ok: boolean; status: TelegramWorkerStatus; error?: string }>;
    stop(): Promise<TelegramWorkerStatus>;
    pause(paused: boolean): Promise<TelegramWorkerStatus>;
    pair(): Promise<TelegramPairingCode | undefined>;
    revoke(chatId: string): Promise<TelegramWorkerStatus>;
    setAutoStart(enabled: boolean): Promise<TelegramWorkerStatus>;
    mcpStatus(): Promise<{ installed: boolean }>;
    mcpInstall(): Promise<OpResult>;
    mcpRemove(): Promise<OpResult>;
  };
  remote: {
    list(): Promise<RemotePrefs>;
    probe(host: string, port: number): Promise<RemoteProbeResult>;
    pair(req: { name: string; host: string; port: number; fingerprint256: string; code: string }): Promise<{ ok: boolean; host?: RemoteHost; error?: string }>;
    select(hostId: string): Promise<{ ok: boolean; error?: string }>;
    remove(hostId: string): Promise<{ ok: boolean; error?: string }>;
    fsList(hostId: string, path: string): Promise<any>;
    gitStatus(hostId: string, path: string): Promise<any>;
    gitDiff(hostId: string, path: string, file: string, base?: string): Promise<any>;
    telegramStatus(hostId: string): Promise<any>;
    telegramPause(hostId: string, paused: boolean): Promise<any>;
    telegramPair(hostId: string): Promise<any>;
    telegramRevoke(hostId: string, chatId: string): Promise<any>;
  };
  pipeline: {
    list(): Promise<PipelineJob[]>;
    start(req: PipelineStartRequest): Promise<{ ok: boolean; job?: PipelineJob; error?: string }>;
    cancel(id: string): Promise<{ ok: boolean; job?: PipelineJob; error?: string }>;
    onUpdate(cb: (job: PipelineJob) => void): () => void;
  };
  appearance: {
    importBackground(): Promise<{ ok: boolean; fileName?: string; dataUrl?: string; error?: string; canceled?: boolean }>;
    removeBackground(fileName: string): Promise<{ ok: boolean }>;
    importCursor(role: CursorRole): Promise<{ ok: boolean; dataUrl?: string; error?: string; canceled?: boolean }>;
  };
  docker: {
    /** Engine, container and mounts (read-only `docker version` / `docker inspect`). */
    status(): Promise<DockerStatus>;
    /** Writes docker-compose.override.yml from the pinned projects and runs `docker compose up -d` (click + confirm only). */
    applyMounts(): Promise<OpResult>;
    /** Opens the compose folder in Explorer (creates Desktop's copy when missing). */
    openComposeDir(): Promise<OpResult>;
  };
  audit: {
    /** Newest entries of the audit log (redacted when written). */
    read(limit?: number): Promise<AuditSnapshot>;
    /** Opens the audit folder in Explorer. */
    openFolder(): Promise<OpResult>;
  };
  db: {
    status(): Promise<DbStatus>;
    /** Writes a backup of the healthy database now (keeps the newest 5). */
    backupNow(): Promise<OpResult & { status: DbStatus }>;
    /** Replaces app.db with a listed backup (the current file is kept renamed). Confirmed in the renderer. */
    restoreBackup(name: string): Promise<OpResult & { status: DbStatus }>;
    /** Renames app.db to app.db.broken-<stamp> and creates an empty database. Confirmed in the renderer. */
    resetBroken(): Promise<OpResult & { status: DbStatus }>;
    /** Opens the same file again ("Thử lại" after the cause was fixed outside the app). */
    reopen(): Promise<DbStatus>;
    /** Opens the database folder in Explorer. */
    openFolder(): Promise<OpResult>;
  };
  paths: {
    get(): Promise<AppPaths>;
  };
  chat: {
    /** Working folder of chats without a project (`<data>/general`, created on first use). */
    generalDir(): Promise<string>;
    /** Working folder of the hidden analysis sessions (`<data>/analysis`, created on first use; LIB-03). */
    analysisDir(): Promise<string>;
  };
  analysis: {
    /** Every version of a Library file's analysis, newest first, with `stale` against the file's current content. */
    history(itemId: string): Promise<AnalysisHistory>;
    /** Adds the next version as `running` (refused while one runs). Called after the user confirmed. */
    begin(itemId: string, prompt: string): Promise<AnalysisBegin>;
    /** Records the hidden session/turn, model and CLI version of a running version. */
    setRun(id: string, run: AnalysisRun): Promise<OpResult>;
    /** The model's answer: the version becomes `done` (the current one). */
    complete(id: string, content: string): Promise<OpResult>;
    /** The run broke: the version becomes `failed`; the current one stays. */
    fail(id: string, error: string): Promise<OpResult>;
  };
  previews: {
    /** Cached previews of up to 200 sessions (UUIDs only). */
    get(ids: string[]): Promise<Record<string, SessionPreview>>;
    /** Stores the preview of one session (strings cut to 300 characters). */
    put(id: string, preview: SessionPreview): Promise<OpResult>;
  };
  library: {
    /** Items matching the filter, newest first (at most 500), and every tag in use. */
    list(filter?: LibraryFilter): Promise<LibrarySnapshot>;
    get(id: string): Promise<LibraryItem | null>;
    /** Opens a multi-file dialog in main and adds the picks. */
    addFromDialog(): Promise<LibraryAddResult>;
    /** Adds dropped files (absolute paths from `fs.pathForFile`, checked in main). */
    addPaths(paths: string[]): Promise<LibraryAddResult>;
    rename(id: string, name: string): Promise<OpResult>;
    setTags(id: string, tags: string[]): Promise<OpResult>;
    /** Deletes the item and its blob; refused (with `refs`) while a chat references it. Confirmed in the renderer. */
    remove(id: string): Promise<OpResult & { refs?: number }>;
    /** Chat turns that reference the item. */
    refs(id: string): Promise<LibraryRefs>;
    /** Adds pasted bytes (base64); the same content returns the existing item. */
    addBytes(name: string, mime: string, base64: string): Promise<LibraryAddOne>;
    /** Turn parts for these items, built at send time (re-hashed; videos uploaded with media/upload). */
    buildPayload(ids: string[], sessionId: string): Promise<LibraryPayload>;
    /** Records that turn `turnId` of `sessionId` sent these items (after turn/start succeeded). */
    addRefs(ids: string[], sessionId: string, turnId: string): Promise<OpResult>;
    /** "Thay file…": a dialog in main picks the new content; the sha256 changes and older analyses become stale. Confirmed in the renderer. */
    replaceContent(id: string): Promise<LibraryReplaceResult>;
  };
  storage: {
    /** Size, file count and kind of every group, plus the database status. */
    summary(): Promise<StorageSummary>;
    /** Exactly what "Dọn…" would delete in `group` (refused for Library, Memory and DB). */
    plan(group: StorageGroup): Promise<StoragePlan>;
    /** Deletes the confirmed `ids` of `group` that are still in its plan. Confirmed in the renderer; audited. */
    clear(group: StorageGroup, ids: string[]): Promise<StorageClearResult>;
    /** "Xuất bản sao lưu…": save dialog in main, then a copy of the database there. */
    exportDb(): Promise<OpResult & { canceled?: boolean }>;
    /** Runs `PRAGMA integrity_check` now. */
    integrity(): Promise<DbStatus>;
  };
  temp: {
    /** Every task folder under the temp root (src/main/temp-manager.ts). */
    list(): Promise<TempSnapshot>;
    /** Deletes one task folder; refused while it is in use. */
    remove(id: string): Promise<OpResult>;
    /** Deletes released or expired tasks that are not in use; `details` lists the removed ids. */
    cleanup(): Promise<OpResult>;
  };
  app: {
    version(): Promise<string>;
    /** One-line notices from the main process (e.g. a default that was applied). */
    onNotice(cb: (text: string) => void): () => void;
  };
}
