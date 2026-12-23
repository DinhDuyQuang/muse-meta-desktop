import { app, BrowserWindow, clipboard, ClipboardItem, dialog, ipcMain, nativeImage, nativeTheme, protocol, safeStorage, session, shell, Menu } from 'electron';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import type { DesktopPrefs, ExportRequest, LibraryAddResult, LibraryFilter, TerminalRequest, TrashRequest } from '../shared/ipc';
import { LibraryStore } from './library-store';
import { AnalysisStore } from './analysis-store';
import { exportDb, StorageManager } from './storage';
import { makeThumbnail } from './thumbnail';
import { AppTrash, trashScope } from './app-trash';
import { locateCli, OFFICIAL_INSTALL_COMMAND } from './cli-locator';
import { readCliFiles, readCliFilesNow } from './cli-files';
import { applyMounts, containerName, dockerCli, dockerStatus, ensureComposeDir, isDocker, mountRoots, removeContainerTemp } from './docker';
import { getPreviews, putPreview } from './previews';
import { TempFileManager } from './temp-manager';
import { exportSession, gitBranch, openTerminal } from './cli-commands';
import { checkCliUpdate, runCliUpdate } from './cli-update';
import { HostManager } from './host-manager';
import { DEFAULT_EFFORT, DEFAULT_MODEL, getPrefs, prefsEvents, setPrefs, userSettingsPath } from './prefs';
import { hookInstall, hookRemove, hooksList, hookToggle, mcpList, mcpLogin, mcpRemove, mcpSave, mcpTest, mcpToggle, pluginOp, pluginsList, skillRemove, skillSet, skillsInstall, skillsList, skillsPreview } from './cli-admin';
import type { MethodClass } from '../shared/method-policy';
import { BROWSER_MCP, withProvider, type SettingsEdit } from '../shared/cli-settings';
import { resolveTheme } from '../shared/themes';
import { redact } from '../shared/redact';
import type { HookRecipeOpRequest, McpSaveRequest, PluginOp, SkillAction, SkillInstallRequest, SkillRow } from '../shared/ipc';
import { listDir, projectIcon, searchFiles } from './files';
import { gitDiff, gitStatus } from './git';
import type { GitDiffRequest } from '../shared/diff';
import { transcribe } from './voice';
import { buildLibraryPayload, checkMedia, copyMediaImage, mediaUrl, openArtifact, registerVideo, resolveMedia, saveMediaAs, saveToolImage, SCHEME, serveMedia, uploadVideo } from './media';
import { ImageVersions } from './image-versions';
import { TelemetryStore } from './telemetry-store';
import { MemoryStore } from './memory-store';
import type { MemoryCreateInput, MemoryFilter, MemorySelectRequest, MemoryUpdatePatch } from '../shared/memory';
import { RagStore } from './rag-store';
import type { RagIndexRequest, RagSearchRequest } from '../shared/rag';
import { CacheManager } from './cache-manager';
import { SecretStore, type SecretCipher } from './secret-store';
import type { SecretSetRequest } from '../shared/secrets';
import { GitHubService } from './github-service';
import { VercelService } from './vercel-service';
import { TelegramManager } from './telegram-manager';
import { RemoteManager } from './remote-manager';
import { PipelineRunner } from './pipeline-runner';
import { sourceCopyOf } from '../shared/image-edit';
import type { ImageChain, ImageNode, ImageVersion } from '../shared/ipc';
import { clipboardImage, clipboardState, clipboardText } from './clipboard';
import { AuditLog, auditDir } from './audit-log';
import { AppDataStore } from './db';
import { dataPath, dataRoot, tempRoot } from './app-paths';
import { auditForMcpSave, type AuditFacts, type Risk } from '../shared/audit';
import { postureDiff, widening } from '../shared/permissions';
import { reviewMcp } from '../shared/extension-risk';

const host = new HostManager();

/** Persistent record of data/permission changes and commands (src/main/audit-log.ts). */
const auditLog = new AuditLog(auditDir());

/** Muse Desktop's own SQLite database (src/main/db.ts); opened in app.whenReady(). */
const store = new AppDataStore();

/**
 * The one temp root (src/main/temp-manager.ts). A removed task that also has a
 * folder in the Docker container gets it removed there too (best effort).
 */
const temp = new TempFileManager(tempRoot(), { removeRemote: (r) => (isDocker() ? removeContainerTemp(r) : undefined) });

/** The Library (src/main/library-store.ts): content-addressed blobs in <data>/library, metadata in the app database. */
const library = new LibraryStore(dataPath('library'), () => store.db, temp, { thumbnail: (p) => makeThumbnail(p) });

/** Versioned analyses of Library files (src/main/analysis-store.ts, LIB-03). */
const analysis = new AnalysisStore(() => store.db);

/** Edits of session images (src/main/image-versions.ts, CHAT-03): records in the app database, copies of edited images in <data>/image-versions. */
const imageVersions = new ImageVersions(dataPath('image-versions'), () => store.db, (sessionId, candidate) => checkMedia(host, sessionId, candidate));
/** Local per-turn token & latency telemetry (src/main/telemetry-store.ts, TOK-01). */
const telemetry = new TelemetryStore(() => store.db);
/** Scoped long-term Memory (src/main/memory-store.ts, MEM-02). */
const memoryStore = new MemoryStore(() => store.db);
/** Local FTS5 RAG over chat history (src/main/rag-store.ts, MEM-03). */
const ragStore = new RagStore(() => store.db);
/** Scoped project & general-chat cache (src/main/cache-manager.ts, CACHE-01). */
const cacheManager = new CacheManager(dataPath('cache'));
const testCipherFallback = process.env.MUSE_DESKTOP_TEST_ECHO === '1';
const safeStorageCipher: SecretCipher = {
  available: () => safeStorage.isEncryptionAvailable() || testCipherFallback,
  encrypt: (plain) =>
    safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(plain).toString('base64') : `test:${Buffer.from(plain, 'utf8').toString('base64')}`,
  decrypt: (enc) => {
    if (enc.startsWith('test:') && testCipherFallback) return Buffer.from(enc.slice(5), 'base64').toString('utf8');
    return safeStorage.decryptString(Buffer.from(enc, 'base64'));
  },
};
const secretStore = new SecretStore({ cipher: safeStorageCipher });
secretStore.startWatch();
host.setExtraEnv(() => secretStore.mcpEnvSecrets());
const githubService = new GitHubService({
  secrets: secretStore,
  openExternal: (url) => shell.openExternal(url),
  copyText: (t) => clipboard.writeText(t),
  audit,
});
const vercelService = new VercelService({
  secrets: secretStore,
  openExternal: (url) => shell.openExternal(url),
  audit,
});
const telegramManager = new TelegramManager(secretStore);
const remoteManager = new RemoteManager(secretStore);
host.setRemoteTransport(() => remoteManager.createWssTransport());
const pipelineRunner = new PipelineRunner({
  dataDir: join(dataPath('audit'), '..'),
  cliCommand: async () => {
    const cli = await cliNow();
    return cli.found ? cli.binaryPath || cli.launcherPath || 'muse' : 'muse';
  },
  remote: remoteManager,
});
pipelineRunner.on('update', (job) => {
  if (win && !win.isDestroyed()) win.webContents.send('pipeline:update', job);
});

/** One image of a chain: from Desktop's copy when that image was edited (its content then), else the workspace file. */
function imageNode(sessionId: string, path: string, versions: ImageVersion[]): ImageNode {
  const copyOf = sourceCopyOf(versions, path);
  return { path, url: copyOf ? `${SCHEME}://imgsrc/${copyOf}` : mediaUrl(sessionId, path), copyOf };
}

/** Puts an image file on the clipboard as PNG (decoded by nativeImage: PNG/JPEG only). */
async function writeClipboardImage(file: string): Promise<boolean> {
  const img = nativeImage.createFromPath(file);
  if (img.isEmpty()) return false;
  await clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(img.toPNG())], { type: 'image/png' }) })]);
  return true;
}

function auditLibraryAdd(r: LibraryAddResult): LibraryAddResult {
  if (r.canceled) return r;
  audit({ action: 'library: thêm file', risk: 'write', target: library.root, details: [`thêm mới ${r.added}`, `đã có sẵn ${r.existing}`] }, r.ok, r.errors.join('; ') || undefined);
  return r;
}

/** Muse Desktop's Trash for deleted chats (src/main/app-trash.ts): 7 days, then deleted for good. */
const trash = new AppTrash(dataPath('trash'), { onPurged: (sessionId) => library.dropRefs(sessionId) });
/** A session the CLI host has loaded is never purged. */
const sessionActive = (id: string) => host.isLoaded(id);

/** Settings ▸ Lưu trữ (src/main/storage.ts, STORE-02): sizes and cleanup per group of Desktop's own data. */
const storage = new StorageManager({
  dirs: { library: dataPath('library'), memory: dataPath('memory'), rag: dataPath('rag'), cache: dataPath('cache'), db: dataPath('db') },
  trash,
  temp,
  isActive: sessionActive,
});

function auditPurged(ids: string[]): void {
  if (!ids.length) return;
  audit({ action: 'trash: tự xoá vĩnh viễn mục quá 7 ngày', risk: 'write', target: trash.root, details: ids.map((id) => `mục ${id}`), origin: 'app' }, true);
  // The sidebar count and an open Thùng rác popup reload the list.
  send('trash:changed');
}

function audit(facts: AuditFacts, ok: boolean, error?: string): void {
  auditLog.append({ at: new Date().toISOString(), action: facts.action, risk: facts.risk, ok, origin: facts.origin ?? 'user', target: facts.target, details: facts.details, error });
}

host.on('audit', (facts: AuditFacts, ok: boolean, error?: string) => audit(facts, ok, error));

/** Trust, sandbox, approval and runtime changes, from the app or from an edit of userSettings.json. */
function auditPosture(before: DesktopPrefs, after: DesktopPrefs, origin: 'user' | 'file'): void {
  const details = postureDiff(before, after);
  if (!details.length) return;
  const wider = widening({ ...before.hostFlags, autoApprove: before.autoApprove }, { ...after.hostFlags, autoApprove: after.autoApprove });
  audit({ action: 'prefs: quyền & sandbox', risk: wider ? 'execute' : 'write', details, origin }, true);
}

// Session media files (images/videos a session produced) are served through
// this scheme; must be registered before the app is ready.
protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } }]);

/** The app's own pages (packaged file:// or the dev server). */
function ownPage(url: string | undefined): boolean {
  if (!url) return false;
  const dev = process.env.MUSE_DESKTOP_DEV_URL;
  return url.startsWith('file://') || (!!dev && url.startsWith(dev));
}

/**
 * Microphone only (voice input), only for the app's own page. Every other
 * permission request (camera, notifications, geolocation…) is denied.
 */
function restrictPermissions(): void {
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb, details) => {
    const types = (details as { mediaTypes?: string[] }).mediaTypes;
    const audioOnly = Array.isArray(types) && types.length > 0 && types.every((t) => t === 'audio');
    cb(permission === 'media' && audioOnly && ownPage(details.requestingUrl || wc.getURL()));
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission, origin, details) => {
    if (permission !== 'media') return false;
    if ((details as { mediaType?: string }).mediaType === 'video') return false;
    return ownPage(details.requestingUrl || wc?.getURL() || origin);
  });
}
let win: BrowserWindow | null = null;

const IMAGE_TYPES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

function send(channel: string, ...args: unknown[]): void {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args);
}

host.on('state', (s) => send('host:state', s));
host.on('capabilities', (c) => send('host:capabilities', c));
host.on('notification', (m, p) => {
  // Keep a display cache of the last usage observation (desktop prefs only).
  if (m === 'usage/changed') setPrefs({ lastUsage: p });
  telemetry.onNotification(m, p);
  send('msp:notification', m, p);
});
host.on('serverRequest', (m, p) => send('msp:serverRequest', m, p));
host.on('runtimeSwitched', (container: string) =>
  send('app:notice', `Không có Muse Code CLI trên máy này nhưng có container ${container}: Desktop đã chuyển sang "CLI trên Docker" (đổi lại trong Cài đặt ▸ CLI/Runtime).`),
);
prefsEvents.on('changed', (p: DesktopPrefs, before: DesktopPrefs | null) => {
  if (before) auditPosture(before, p, 'file');
  applyWindowTheme();
  send('prefs:changed', p);
});

/**
 * One time per install: when the CLI settings name no default model or
 * effort, store Muse Desktop's defaults there (through the CLI's own
 * settings/writeMany), so terminal and Desktop start the same way.
 */
host.on('state', async (s) => {
  if (s.status !== 'ready' || getPrefs().cliDefaultsApplied) return;
  const r = await host.call('settings/read', {});
  if (!r.ok) return;
  const values = ((r.result as { values?: Record<string, unknown> }).values || {}) as Record<string, unknown>;
  const edits: SettingsEdit[] = [];
  if (values.model === undefined || values.model === null) edits.push({ keyPath: 'model', value: getPrefs().defaultModel || DEFAULT_MODEL });
  if (values.reasoning_effort === undefined || values.reasoning_effort === null) edits.push({ keyPath: 'reasoning_effort', value: getPrefs().defaultEffort || DEFAULT_EFFORT });
  // The CLI only accepts `model` together with `provider`.
  if (edits.length) await host.call('settings/writeMany', { edits: withProvider(edits, typeof values.provider === 'string' ? values.provider : 'meta') }, { userGesture: true, origin: 'app' });
  setPrefs({ cliDefaultsApplied: true });
});

/**
 * One time per install: add Browser MCP (Chrome control) to the user-scope
 * MCP servers, through `muse mcp add-json`. Skipped when the user already has
 * an entry with that name, and in Docker mode (Browser MCP listens on this
 * machine's 127.0.0.1, which a container cannot reach). If the user removes
 * it later it is not added again.
 */
host.on('state', async (s) => {
  if (s.status !== 'ready') return;
  const prefs = getPrefs();
  if (prefs.browserMcpPrompted || prefs.runtime === 'docker') return;
  setPrefs({ browserMcpPrompted: true });
  const browser = reviewMcp(BROWSER_MCP.config);
  const r = await journal('muse mcp add-json (Browser MCP mặc định)', 'config-write', { risk: 'execute', target: BROWSER_MCP.name, details: ['phạm vi user', browser.summary], origin: 'app' }, async () => {
    const cli = await cliNow();
    const have = (await mcpList()).entries.some((e) => e.scope === 'user' && e.name === BROWSER_MCP.name);
    if (have) return { ok: true, error: undefined as string | undefined };
    return mcpSave(cli, { name: BROWSER_MCP.name, scope: 'user', json: JSON.stringify(BROWSER_MCP.config) });
  });
  if (r.ok) send('app:notice', 'Đã thêm Browser MCP vào MCP toàn cục. Cài extension Browser MCP trong Chrome (browsermcp.io) để Muse điều khiển trình duyệt.');
  else setPrefs({ browserMcpPrompted: false });
});

/** What an action of `cls` is filed under when the caller names nothing more specific. */
const CLASS_RISK: Partial<Record<MethodClass, Risk>> = { 'config-write': 'write', session: 'write', 'local-exec': 'execute' };

/**
 * Wraps a CLI administration action so it lands in the activity journal and,
 * when it changes something (`facts` given, or a non-read class), the audit log.
 */
async function journal<T extends { ok: boolean; error?: string }>(method: string, cls: MethodClass, facts: Partial<AuditFacts> | null, run: () => Promise<T> | T): Promise<T> {
  const t0 = Date.now();
  const risk = facts?.risk ?? CLASS_RISK[cls];
  const done = (ok: boolean, error?: string) => {
    if (risk) audit({ action: method, ...facts, risk }, ok, error);
  };
  try {
    const r = await run();
    host.record({ at: t0, method, cls, ok: r.ok, ms: Date.now() - t0, error: r.ok ? undefined : r.error?.slice(0, 300) });
    done(r.ok, r.ok ? undefined : r.error);
    // CLI output can echo a token (e.g. an MCP header); the renderer only gets the masked text.
    return r.error ? { ...r, error: redact(r.error) } : r;
  } catch (e) {
    const error = redact(e instanceof Error ? e.message : String(e));
    host.record({ at: t0, method, cls, ok: false, ms: Date.now() - t0, error });
    done(false, error);
    return { ok: false, error } as unknown as T;
  }
}

function pluginFacts(op: PluginOp): Partial<AuditFacts> {
  switch (op?.op) {
    case 'install':
      return { risk: 'execute', target: String(op.target ?? '') };
    case 'enable':
    case 'update':
      return { risk: 'execute', target: String(op.id ?? '') };
    case 'disable':
    case 'remove':
      return { risk: 'write', target: String(op.id ?? '') };
    case 'marketplaceAdd':
      return { risk: 'write', target: String(op.name ?? ''), details: [`nguồn ${String(op.source ?? '')}`] };
    default:
      return { risk: 'write', target: String((op as { name?: unknown })?.name ?? '') };
  }
}

/** The CLI one-shot commands run against: this machine's install, or the Docker container. */
const cliNow = async () => (isDocker() ? dockerCli() : locateCli(getPrefs().cliPathOverride));
const DOCKER_UPDATE_NOTE = 'CLI trên Docker: cập nhật bằng cách build lại image (docker compose build --pull, rồi docker compose up -d trong thư mục compose).';
const wsOf = (w: unknown) => (typeof w === 'string' && w ? w : undefined);

/**
 * Native light/dark and the window background follow the chosen appearance.
 * `system` keeps Chromium on the Windows setting (the renderer's
 * prefers-color-scheme then follows Windows too); otherwise the native theme
 * matches the palette actually shown. Returns the background color.
 */
function windowBackground(): string {
  const p = getPrefs();
  const r = resolveTheme({
    theme: p.theme,
    colorMode: p.colorMode,
    accent: p.accent,
    systemDark: nativeTheme.shouldUseDarkColors,
    tuiTheme: p.theme === 'cli' ? readCliFiles().tuiTheme : null,
  });
  return r.palette.bg;
}

function applyWindowTheme(): string {
  const p = getPrefs();
  if (p.colorMode === 'system') nativeTheme.themeSource = 'system';
  else {
    const r = resolveTheme({ theme: p.theme, colorMode: p.colorMode, accent: p.accent, tuiTheme: p.theme === 'cli' ? readCliFiles().tuiTheme : null });
    nativeTheme.themeSource = r.palette.light ? 'light' : 'dark';
  }
  const bg = windowBackground();
  if (win && !win.isDestroyed()) win.setBackgroundColor(bg);
  return bg;
}

function createWindow(): void {
  const backgroundColor = applyWindowTheme();
  // Windows switched light/dark while "system" is selected: repaint the window background.
  nativeTheme.on('updated', () => {
    if (win && !win.isDestroyed() && getPrefs().colorMode === 'system') win.setBackgroundColor(windowBackground());
  });
  // Dev runs show logo B in the taskbar; the packaged exe carries build/icon.ico.
  const devIcon = join(__dirname, '../../build/icon.png');
  win = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 920,
    minHeight: 600,
    title: 'Muse Desktop',
    backgroundColor,
    ...(existsSync(devIcon) ? { icon: devIcon } : {}),
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  Menu.setApplicationMenu(null);

  // Never navigate the app window; open http(s) links in the system browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://') && !url.startsWith('http://localhost:5183')) {
      e.preventDefault();
      if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    }
  });
  win.webContents.on('before-input-event', (_e, input) => {
    if (input.type === 'keyDown' && input.key === 'F12' && !app.isPackaged) win?.webContents.toggleDevTools();
  });

  // Verification only: mirror renderer console output to stdout.
  if (process.env.MUSE_DESKTOP_DEBUG_CONSOLE) {
    win.webContents.on('console-message', (e) => console.log(`[renderer:${e.level}] ${e.message}`));
    win.webContents.on('render-process-gone', (_e, d) => console.log(`[renderer gone] ${d.reason}`));
  }

  const devUrl = process.env.MUSE_DESKTOP_DEV_URL;
  if (devUrl) void win.loadURL(devUrl);
  else void win.loadFile(join(__dirname, '../renderer/index.html'));

  // Verification hook: MUSE_DESKTOP_SCREENSHOT=<png> captures the window and quits.
  // With MUSE_DESKTOP_SCREENSHOT_SERIES=ms1,ms2,… it captures <png>-1.png, -2.png … instead.
  const shot = process.env.MUSE_DESKTOP_SCREENSHOT;
  const series = (process.env.MUSE_DESKTOP_SCREENSHOT_SERIES || '').split(',').map(Number).filter((n) => n > 0);
  if (shot && series.length) {
    win.webContents.once('did-finish-load', () => {
      const js = process.env.MUSE_DESKTOP_SCREENSHOT_JS;
      if (js) setTimeout(() => void win?.webContents.executeJavaScript(js).catch(() => undefined), 5000);
      series.forEach((ms, i) =>
        setTimeout(async () => {
          try {
            const img = await win!.webContents.capturePage();
            writeFileSync(shot.replace(/\.png$/i, '') + `-${i + 1}.png`, img.toPNG());
          } finally {
            if (i === series.length - 1) app.quit();
          }
        }, ms),
      );
    });
  } else if (shot) {
    const delay = Number(process.env.MUSE_DESKTOP_SCREENSHOT_DELAY || 9000);
    win.webContents.once('did-finish-load', () => {
      const js = process.env.MUSE_DESKTOP_SCREENSHOT_JS;
      if (js) setTimeout(() => void win?.webContents.executeJavaScript(js).catch(() => undefined), 5000);
      setTimeout(async () => {
        try {
          const img = await win!.webContents.capturePage();
          writeFileSync(shot, img.toPNG());
        } finally {
          app.quit();
        }
      }, delay);
    });
  }

  win.on('closed', () => {
    win = null;
  });
}

/** Folders the File Explorer may read: pinned projects plus the general chat folder. */
function explorerRoots(): string[] {
  return [...getPrefs().workspaces, dataPath('general')];
}

function registerIpc(): void {
  ipcMain.handle('host:state', () => host.getState());
  ipcMain.handle('host:start', () => host.start());
  ipcMain.handle('host:restart', () => host.restart());
  ipcMain.handle('host:stop', () => host.stop());
  ipcMain.handle('host:stderr', () => host.stderr);
  ipcMain.handle('host:capabilities', () => host.capabilities);

  ipcMain.handle('msp:call', (_e, method: unknown, params: unknown, opts: unknown) => {
    if (typeof method !== 'string') return { ok: false, error: { code: -1, message: 'bad method' } };
    const o = (opts && typeof opts === 'object' ? opts : {}) as { userGesture?: boolean; timeoutMs?: number };
    return host.call(method, params, { userGesture: o.userGesture === true, timeoutMs: typeof o.timeoutMs === 'number' ? o.timeoutMs : undefined });
  });
  ipcMain.handle('msp:activity', () => host.activity);

  ipcMain.handle('cli:locate', () => locateCli(getPrefs().cliPathOverride));
  ipcMain.handle('cli:files', () => readCliFilesNow());
  ipcMain.handle('cli:installCommand', () => OFFICIAL_INSTALL_COMMAND);
  ipcMain.handle('cli:checkUpdate', async () => {
    const t0 = Date.now();
    const r = isDocker()
      ? { ok: false, channel: 'muse-stable', canUpdate: false, checkedAt: t0, error: DOCKER_UPDATE_NOTE }
      : await checkCliUpdate(await locateCli(getPrefs().cliPathOverride), app.getVersion());
    host.record({ at: t0, method: 'cli:checkUpdate', cls: 'read', ok: r.ok, ms: Date.now() - t0, error: r.error });
    return r;
  });
  ipcMain.handle('cli:update', async () => {
    const t0 = Date.now();
    const override = getPrefs().cliPathOverride;
    const r: { ok: boolean; error?: string; from?: string; to?: string } = isDocker() ? { ok: false, error: DOCKER_UPDATE_NOTE } : await runCliUpdate(await locateCli(override), override);
    host.record({ at: t0, method: 'cli:update', cls: 'config-write', ok: r.ok, ms: Date.now() - t0, error: r.error });
    audit({ action: 'cli:update', risk: 'execute', details: r.from || r.to ? [`${r.from || '?'} → ${r.to || '?'}`] : undefined }, r.ok, r.error);
    return r;
  });
  ipcMain.handle('cli:openTerminal', async (_e, req: TerminalRequest) => {
    const cli = await cliNow();
    if (!cli.found) return { ok: false, error: 'Không tìm thấy Muse Code CLI.' };
    const args = Array.isArray(req?.args) ? req.args.filter((a) => typeof a === 'string') : [];
    const cwd = typeof req?.cwd === 'string' ? req.cwd : undefined;
    const r = await openTerminal(cli, args, cwd);
    audit({ action: 'cli:openTerminal', risk: 'execute', target: cwd, details: [`muse ${args.join(' ')}`.trim()] }, r.ok, r.error);
    return r;
  });
  ipcMain.handle('cli:export', async (_e, req: ExportRequest) => {
    const cli = await cliNow();
    if (!cli.found) return { ok: false, error: 'Không tìm thấy Muse Code CLI.' };
    const pick = await dialog.showSaveDialog(win!, {
      title: 'Xuất session (muse export)',
      defaultPath: join(app.getPath('documents'), `muse-session-${String(req.sessionId).slice(0, 8)}.json`),
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (pick.canceled || !pick.filePath) return { ok: false, canceled: true };
    const r = await exportSession(cli, String(req.sessionId), pick.filePath, !!req.redacted, temp);
    audit({ action: 'muse export', risk: 'write', target: String(req.sessionId), details: [`tới ${pick.filePath}`, req.redacted ? 'đã che dữ liệu' : 'không che dữ liệu'] }, r.ok, r.error);
    return r;
  });

  ipcMain.handle('sessions:trash', async (_e, req: TrashRequest) => {
    if (isDocker()) return { ok: false, reason: 'failed', error: 'Session nằm trong volume của container Docker; Desktop không xoá được session khi chạy CLI trên Docker.' };
    const s = host.getState();
    const ws = typeof req?.workspaceRoot === 'string' ? req.workspaceRoot : undefined;
    const scope = trashScope(ws, getPrefs().workspaces, dataPath('general'));
    const r = await trash.moveToTrash(req, s.status === 'ready' ? s.init.museHome : undefined, scope);
    audit({ action: 'session: chuyển vào Thùng rác', risk: 'write', target: String(req?.sessionId ?? ''), details: r.ok ? [`mục ${r.id}`, 'tự xoá vĩnh viễn sau 7 ngày'] : undefined }, r.ok, r.ok ? undefined : r.error || r.reason);
    return r;
  });
  ipcMain.handle('trash:list', () => {
    try {
      return { entries: trash.list() };
    } catch (e) {
      return { entries: [], error: e instanceof Error ? e.message : String(e) };
    }
  });
  ipcMain.handle('trash:restore', (_e, id: unknown) => {
    // Original paths must lie under the CLI's sessions root (the current one once the host has reported it).
    const s = host.getState();
    const r = trash.restore(id, s.status === 'ready' ? s.init.museHome : undefined);
    audit({ action: 'trash: khôi phục session', risk: 'write', target: r.sessionId ?? (typeof id === 'string' ? id.slice(0, 80) : '') }, r.ok, r.ok ? undefined : r.error || r.reason);
    return r;
  });
  ipcMain.handle('trash:purge', (_e, id: unknown) => {
    const r = trash.purge(id, sessionActive);
    audit({ action: 'trash: xoá vĩnh viễn', risk: 'write', target: typeof id === 'string' ? id.slice(0, 80) : '' }, r.ok, r.ok ? undefined : r.error);
    return r.ok ? { ok: true } : { ok: false, error: r.error };
  });
  ipcMain.handle('trash:empty', () => {
    try {
      const r = trash.empty(sessionActive);
      const error = r.skipped ? `${r.skipped} mục đang được Muse CLI dùng nên chưa xoá.` : undefined;
      audit({ action: 'trash: dọn sạch thùng rác', risk: 'write', target: trash.root, details: [`đã xoá vĩnh viễn ${r.removed.length} mục`] }, !r.skipped, error);
      return { ok: !r.skipped, error, details: r.removed };
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      audit({ action: 'trash: dọn sạch thùng rác', risk: 'write', target: trash.root }, false, error);
      return { ok: false, error };
    }
  });

  ipcMain.handle('admin:skillsList', async (_e, ws: unknown) => journal('muse skills list', 'read', null, async () => skillsList(await cliNow(), wsOf(ws))));
  ipcMain.handle('admin:skillsPreview', (_e, url: unknown) => journal('skills: tải từ GitHub', 'read', null, () => skillsPreview(String(url ?? ''), temp)));
  ipcMain.handle('admin:skillsInstall', async (_e, req: SkillInstallRequest) => {
    const facts = { risk: 'execute' as const, target: req?.scope === 'project' ? `dự án ${req.workspace ?? ''}` : 'toàn cục', details: [...(Array.isArray(req?.relPaths) ? req.relPaths.map((p) => `skill ${p || '/'}`) : []), ...(req?.force ? ['ghi đè'] : [])] };
    const r = await journal('muse skills install', 'config-write', facts, async () => skillsInstall(await cliNow(), req));
    if (r.ok) setPrefs({ skillInstallScope: req.scope === 'project' ? 'project' : 'user' });
    return r;
  });
  ipcMain.handle('admin:skillSet', async (_e, id: unknown, action: unknown, scope: unknown, ws: unknown) =>
    journal(`muse skills ${String(action)}`, 'config-write', { target: String(id), details: [`phạm vi ${String(scope)}`] }, async () => skillSet(await cliNow(), String(id), action as SkillAction, String(scope), wsOf(ws))),
  );
  ipcMain.handle('admin:skillRemove', async (_e, row: SkillRow, ws: unknown) =>
    journal('muse skills uninstall', 'config-write', { target: String(row?.id ?? ''), details: [`phạm vi ${String(row?.scope ?? '')}`] }, async () => skillRemove(await cliNow(), row, wsOf(ws))),
  );
  ipcMain.handle('admin:mcpList', (_e, ws: unknown) => mcpList(wsOf(ws)));
  ipcMain.handle('admin:mcpSave', async (_e, req: McpSaveRequest) => journal('muse mcp add-json', 'config-write', auditForMcpSave(req), async () => mcpSave(await cliNow(), req)));
  ipcMain.handle('admin:mcpRemove', async (_e, name: unknown, scope: unknown, ws: unknown) =>
    journal('muse mcp remove', 'config-write', { target: String(name), details: [`phạm vi ${scope === 'project' ? 'project' : 'user'}`] }, async () =>
      mcpRemove(await cliNow(), String(name), scope === 'project' ? 'project' : 'user', wsOf(ws)),
    ),
  );
  ipcMain.handle('admin:mcpTest', async (_e, name: unknown, scope: unknown, ws: unknown) =>
    mcpTest(await cliNow(), String(name), scope === 'project' ? 'project' : 'user', wsOf(ws)),
  );
  ipcMain.handle('admin:mcpToggle', async (_e, name: unknown, scope: unknown, enabled: unknown, ws: unknown) =>
    journal('muse mcp toggle', 'config-write', { target: String(name), details: [enabled ? 'enable' : 'disable'] }, async () =>
      mcpToggle(await cliNow(), String(name), scope === 'project' ? 'project' : 'user', !!enabled, wsOf(ws)),
    ),
  );
  ipcMain.handle('admin:mcpLogin', async (_e, name: unknown, ws: unknown) =>
    journal('muse mcp login', 'config-write', { target: String(name) }, async () => mcpLogin(await cliNow(), String(name), wsOf(ws))),
  );
  ipcMain.handle('admin:pluginsList', async () => journal('muse plugins list', 'read', null, async () => pluginsList(await cliNow())));
  ipcMain.handle('admin:pluginOp', async (_e, op: PluginOp) => journal(`muse plugins ${String(op?.op)}`, 'config-write', pluginFacts(op), async () => pluginOp(await cliNow(), op)));
  ipcMain.handle('admin:hooksList', (_e, ws: unknown) => hooksList(wsOf(ws)));
  ipcMain.handle('admin:hookInstall', async (_e, req: HookRecipeOpRequest) =>
    journal('hook.install', 'config-write', { target: `${req.scope}:${req.recipeId}`, details: req.workspace ? [req.workspace] : undefined }, async () => hookInstall(req)),
  );
  ipcMain.handle('admin:hookToggle', async (_e, req: HookRecipeOpRequest) =>
    journal('hook.toggle', 'config-write', { target: `${req.scope}:${req.recipeId}`, details: [req.enabled !== false ? 'enable' : 'disable'] }, async () => hookToggle(req)),
  );
  ipcMain.handle('admin:hookRemove', async (_e, req: HookRecipeOpRequest) =>
    journal('hook.remove', 'config-write', { target: `${req.scope}:${req.recipeId}`, details: req.workspace ? [req.workspace] : undefined }, async () => hookRemove(req)),
  );

  ipcMain.handle('audit:read', (_e, limit: unknown) => ({
    path: auditLog.path,
    entries: auditLog.read(typeof limit === 'number' && limit > 0 ? Math.min(limit, 2000) : 200),
  }));
  ipcMain.handle('audit:openFolder', async () => {
    try {
      mkdirSync(auditLog.dir, { recursive: true });
    } catch {
      /* openPath reports the error */
    }
    const err = await shell.openPath(auditLog.dir);
    return err ? { ok: false, error: err } : { ok: true };
  });

  // Chats without a project run in <data>/general (created on first use only).
  ipcMain.handle('chat:generalDir', () => {
    const dir = dataPath('general');
    mkdirSync(dir, { recursive: true });
    return dir;
  });
  // Hidden analysis sessions run in <data>/analysis (LIB-03; created on first use only).
  ipcMain.handle('chat:analysisDir', () => {
    const dir = dataPath('analysis');
    mkdirSync(dir, { recursive: true });
    return dir;
  });
  ipcMain.handle('analysis:history', (_e, itemId: unknown) => {
    try {
      return analysis.history(itemId);
    } catch (e) {
      return { current: null, running: null, versions: [], error: e instanceof Error ? e.message : String(e) };
    }
  });
  ipcMain.handle('analysis:begin', (_e, itemId: unknown, prompt: unknown) => {
    const item = library.get(itemId);
    const r = analysis.begin(itemId, prompt);
    audit(
      { action: 'library: phân tích file (dùng model)', risk: 'read', target: item?.name ?? (typeof itemId === 'string' ? itemId.slice(0, 80) : ''), details: r.ok ? [`phiên bản ${r.analysis.version}`] : undefined },
      r.ok,
      r.ok ? undefined : r.error,
    );
    return r;
  });
  ipcMain.handle('analysis:setRun', (_e, id: unknown, run: unknown) => analysis.setRun(id, run));
  ipcMain.handle('analysis:complete', (_e, id: unknown, content: unknown) => analysis.complete(id, content));
  ipcMain.handle('analysis:fail', (_e, id: unknown, error: unknown) => analysis.fail(id, error));
  ipcMain.handle('previews:get', (_e, ids: unknown) => getPreviews(store.db, ids));
  ipcMain.handle('previews:put', (_e, id: unknown, preview: unknown) => {
    try {
      return putPreview(store.db, id, preview);
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  });
  // Library (LIB-01). Paths come from the dialog opened here or from dropped files (checked in addFile).
  ipcMain.handle('library:list', (_e, filter: unknown) => {
    try {
      return library.list((filter && typeof filter === 'object' ? filter : {}) as LibraryFilter);
    } catch (e) {
      return { items: [], tags: [], error: e instanceof Error ? e.message : String(e) };
    }
  });
  ipcMain.handle('library:get', (_e, id: unknown) => library.get(id));
  ipcMain.handle('library:addFromDialog', async () => {
    const r = await dialog.showOpenDialog(win!, { title: 'Thêm file vào Thư viện', properties: ['openFile', 'multiSelections'] });
    if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true, items: [], added: 0, existing: 0, errors: [] } satisfies LibraryAddResult;
    return auditLibraryAdd(await library.addPaths(r.filePaths, 'import'));
  });
  ipcMain.handle('library:addPaths', async (_e, paths: unknown) => auditLibraryAdd(await library.addPaths(paths, 'drop')));
  ipcMain.handle('library:rename', (_e, id: unknown, name: unknown) => {
    const r = library.rename(id, name);
    audit({ action: 'library: đổi tên file', risk: 'write', target: typeof id === 'string' ? id.slice(0, 80) : '' }, r.ok, r.error);
    return r;
  });
  ipcMain.handle('library:setTags', (_e, id: unknown, tags: unknown) => {
    const r = library.setTags(id, tags);
    audit({ action: 'library: sửa tag', risk: 'write', target: typeof id === 'string' ? id.slice(0, 80) : '' }, r.ok, r.error);
    return r;
  });
  ipcMain.handle('library:remove', (_e, id: unknown) => {
    const item = library.get(id);
    const r = library.remove(id);
    audit({ action: 'library: xoá file', risk: 'write', target: item?.name ?? (typeof id === 'string' ? id.slice(0, 80) : ''), details: item ? [`sha256 ${item.sha256.slice(0, 12)}…`] : undefined }, r.ok, r.error);
    return r;
  });
  ipcMain.handle('library:refs', (_e, id: unknown) => library.refs(id));
  // LIB-02: pasted images go into the Library first; a turn references Library items.
  ipcMain.handle('library:addBytes', async (_e, name: unknown, mime: unknown, base64: unknown) => {
    const r = await library.addBytes(name, mime, base64, 'paste');
    if (r.ok) auditLibraryAdd({ ok: true, items: [r.item], added: r.existed ? 0 : 1, existing: r.existed ? 1 : 0, errors: [] });
    else audit({ action: 'library: thêm file', risk: 'write', target: library.root }, false, r.error);
    return r;
  });
  ipcMain.handle('library:buildPayload', (_e, ids: unknown, sessionId: unknown) => buildLibraryPayload(host, library, ids, sessionId));
  ipcMain.handle('library:addRefs', (_e, ids: unknown, sessionId: unknown, turnId: unknown) => library.addRefs(ids, sessionId, turnId));
  // "Thay file…" (LIB-03): the new content is picked here; the item's sha256 changes and older analyses become stale.
  ipcMain.handle('library:replaceContent', async (_e, id: unknown) => {
    const item = library.get(id);
    if (!item) return { ok: false, error: 'File này không còn trong Thư viện.' };
    const pick = await dialog.showOpenDialog(win!, { title: `Thay nội dung: ${item.name}`, properties: ['openFile'] });
    if (pick.canceled || !pick.filePaths[0]) return { ok: false, canceled: true, error: '' };
    const r = await library.replaceContent(item.id, pick.filePaths[0]);
    audit(
      { action: 'library: thay nội dung file', risk: 'write', target: item.name, details: r.ok ? [`sha256 ${item.sha256.slice(0, 12)}… → ${r.item.sha256.slice(0, 12)}…`] : undefined },
      r.ok,
      r.ok ? undefined : r.error,
    );
    return r;
  });

  ipcMain.handle('paths:get', () => ({ dataRoot: dataRoot(), tempRoot: tempRoot() }));
  ipcMain.handle('db:status', () => store.status());
  ipcMain.handle('db:backupNow', async () => {
    const r = await store.backupNow();
    host.record({ at: Date.now(), method: 'db:backupNow', cls: 'config-write', ok: r.ok, ms: 0, error: r.error });
    return { ok: r.ok, error: r.error, status: store.status() };
  });
  ipcMain.handle('db:restoreBackup', async (_e, name: unknown) => {
    const r = await store.restoreBackup(name);
    audit({ action: 'db: khôi phục từ bản sao lưu', risk: 'write', target: typeof name === 'string' ? name.slice(0, 80) : '' }, r.ok, r.error);
    return { ok: r.ok, error: r.error, status: store.status() };
  });
  ipcMain.handle('db:resetBroken', async () => {
    const r = await store.resetBroken();
    audit({ action: 'db: tạo cơ sở dữ liệu mới', risk: 'write', target: store.path, details: ['file cũ giữ lại dạng app.db.broken-<thời điểm>'] }, r.ok, r.error);
    return { ok: r.ok, error: r.error, status: store.status() };
  });
  ipcMain.handle('db:reopen', () => store.open(dataPath('db')));

  // Settings ▸ Lưu trữ (STORE-02). The renderer confirms the exact plan; main deletes only those ids, inside the group's folder.
  ipcMain.handle('storage:summary', () => {
    try {
      return { rows: storage.summary(), db: store.status() };
    } catch (e) {
      return { rows: [], db: store.status(), error: e instanceof Error ? e.message : String(e) };
    }
  });
  ipcMain.handle('storage:plan', (_e, group: unknown) => storage.plan(group));
  ipcMain.handle('storage:clear', (_e, group: unknown, ids: unknown) => {
    const r = storage.clear(group, ids);
    audit(
      {
        action: 'storage: dọn dữ liệu',
        risk: 'write',
        target: typeof group === 'string' ? group.slice(0, 20) : '',
        details: [`đã xoá ${r.removed.length} mục (${r.bytes} byte)`, ...r.removed.slice(0, 20).map((i) => i.name), ...r.failed.slice(0, 10).map((i) => `lỗi: ${i.name}: ${i.error}`)],
      },
      r.ok,
      r.error,
    );
    if (group === 'trash' && r.removed.length) send('trash:changed');
    return r;
  });
  ipcMain.handle('storage:export', async () => {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const pick = await dialog.showSaveDialog(win!, { title: 'Xuất bản sao lưu cơ sở dữ liệu', defaultPath: `muse-desktop-${stamp}.db`, filters: [{ name: 'SQLite', extensions: ['db'] }] });
    if (pick.canceled || !pick.filePath) return { ok: false, canceled: true };
    const r = await exportDb(store.db, pick.filePath);
    audit({ action: 'db: xuất bản sao lưu', risk: 'write', target: pick.filePath }, r.ok, r.error);
    return r;
  });
  ipcMain.handle('storage:integrity', () => {
    store.integrityCheck();
    return store.status();
  });

  ipcMain.handle('temp:list', () => ({ root: temp.root, tasks: temp.list() }));
  ipcMain.handle('temp:remove', (_e, id: unknown) => {
    const r = temp.remove(id);
    audit({ action: 'temp: xoá tác vụ tạm', risk: 'write', target: typeof id === 'string' ? id.slice(0, 80) : '' }, r.ok, r.ok ? undefined : r.error);
    return r.ok ? { ok: true } : { ok: false, error: r.error };
  });
  ipcMain.handle('temp:cleanup', () => {
    const removed = temp.cleanup();
    audit({ action: 'temp: dọn file hết hạn', risk: 'write', target: temp.root, details: [`đã xoá ${removed.length} tác vụ`] }, true);
    return { ok: true, details: removed.map((r) => r.id) };
  });
  ipcMain.handle('db:openFolder', async () => {
    try {
      mkdirSync(store.dir, { recursive: true });
    } catch {
      /* openPath reports the error */
    }
    const err = await shell.openPath(store.dir);
    return err ? { ok: false, error: err } : { ok: true };
  });

  ipcMain.handle('prefs:path', () => userSettingsPath());
  ipcMain.handle('prefs:get', () => getPrefs());
  ipcMain.handle('prefs:set', (_e, patch: Partial<DesktopPrefs>) => {
    const before = getPrefs();
    const next = setPrefs(patch || {});
    auditPosture(before, next, 'user');
    if (before.theme !== next.theme || before.colorMode !== next.colorMode || before.accent !== next.accent) applyWindowTheme();
    return {
      next,
      hostChanged:
        JSON.stringify(before.hostFlags) !== JSON.stringify(next.hostFlags) ||
        before.launchMode !== next.launchMode ||
        before.cliPathOverride !== next.cliPathOverride ||
        before.runtime !== next.runtime ||
        JSON.stringify(before.docker) !== JSON.stringify(next.docker),
    };
  });

  ipcMain.handle('docker:status', () => dockerStatus());
  ipcMain.handle('docker:applyMounts', () =>
    journal('docker compose up -d', 'config-write', { risk: 'execute', target: containerName(), details: mountRoots().map((w) => `mount ${w}`) }, async () => {
      // Recreating the container ends the `docker exec … muse serve` host: stop it first, start it again after.
      const docker = isDocker();
      if (docker) await host.stop();
      const r = await applyMounts();
      if (docker) void host.start();
      return r;
    }),
  );
  ipcMain.handle('docker:openComposeDir', async () => {
    const d = ensureComposeDir();
    if (!d.ok) return d;
    const err = await shell.openPath(d.dir);
    return err ? { ok: false, error: err } : { ok: true };
  });

  ipcMain.handle('dialog:pickFolder', async () => {
    const r = await dialog.showOpenDialog(win!, { title: 'Chọn thư mục dự án', properties: ['openDirectory'] });
    return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
  });
  ipcMain.handle('dialog:pickImage', async () => {
    const r = await dialog.showOpenDialog(win!, {
      title: 'Đính kèm ảnh',
      properties: ['openFile'],
      filters: [{ name: 'Ảnh', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] }],
    });
    const f = r.filePaths[0];
    if (r.canceled || !f) return null;
    const mediaType = IMAGE_TYPES[extname(f).toLowerCase()];
    if (!mediaType) return null;
    if (statSync(f).size > MAX_IMAGE_BYTES) throw new Error('Ảnh lớn hơn 8 MB.');
    return { name: f.split(/[\\/]/).pop(), mediaType, base64: readFileSync(f).toString('base64') };
  });

  ipcMain.handle('shell:openExternal', (_e, url: string) => {
    if (typeof url === 'string' && /^https:\/\//i.test(url)) return shell.openExternal(url);
  });
  ipcMain.handle('shell:showItemInFolder', (_e, p: string) => {
    if (typeof p === 'string' && p) shell.showItemInFolder(p);
  });
  ipcMain.handle('shell:copy', (_e, text: string) => clipboard.writeText(String(text ?? '')));
  // Composer context menu (CHAT-01): read only when the user opens the menu or picks Dán / Dán ảnh.
  ipcMain.handle('clipboard:state', () => clipboardState(clipboard));
  ipcMain.handle('clipboard:readText', () => clipboardText(clipboard));
  ipcMain.handle('clipboard:readImage', () => clipboardImage(clipboard));

  ipcMain.handle('fs:isDirectory', (_e, p: string) => {
    try {
      return typeof p === 'string' && statSync(p).isDirectory();
    } catch {
      return false;
    }
  });
  ipcMain.handle('fs:gitBranch', (_e, p: string) => gitBranch(String(p || '')));
  ipcMain.handle('fs:listDir', (_e, root: unknown, rel: unknown) => listDir(String(root ?? ''), String(rel ?? ''), explorerRoots()));
  ipcMain.handle('fs:searchFiles', (_e, root: unknown, query: unknown, force: unknown) => searchFiles(String(root ?? ''), String(query ?? ''), explorerRoots(), force === true));
  // Pinned projects only (not the general folder): names of the top level, no contents.
  ipcMain.handle('fs:projectIcon', (_e, root: unknown) => projectIcon(typeof root === 'string' ? root : '', getPrefs().workspaces));
  ipcMain.handle('git:status', (_e, root: unknown) => gitStatus(getPrefs().workspaces, root));
  ipcMain.handle('git:diff', (_e, root: unknown, req: unknown) => gitDiff(getPrefs().workspaces, root, req as GitDiffRequest));
  ipcMain.handle('telemetry:snapshot', (_e, limit: unknown) => telemetry.snapshot(typeof limit === 'number' ? limit : 50));
  ipcMain.handle('telemetry:clear', () => telemetry.clear());

  ipcMain.handle('memory:list', (_e, filter: unknown) => memoryStore.list((filter as MemoryFilter) || {}));
  ipcMain.handle('memory:create', (_e, input: unknown) => memoryStore.create(input as MemoryCreateInput));
  ipcMain.handle('memory:update', (_e, id: unknown, patch: unknown) => memoryStore.update(String(id ?? ''), (patch as MemoryUpdatePatch) || {}));
  ipcMain.handle('memory:remove', (_e, id: unknown) => memoryStore.remove(String(id ?? '')));
  ipcMain.handle('memory:select', (_e, req: unknown) => memoryStore.selectForContext(req as MemorySelectRequest));

  ipcMain.handle('rag:indexSession', (_e, req: unknown) => ragStore.indexSession(req as RagIndexRequest));
  ipcMain.handle('rag:search', (_e, req: unknown) => ragStore.search(req as RagSearchRequest));
  ipcMain.handle('rag:listSessions', () => ragStore.listSessions());
  ipcMain.handle('rag:setExcluded', (_e, sessionId: unknown, excluded: unknown) => ragStore.setExcluded(String(sessionId ?? ''), excluded === true));
  ipcMain.handle('rag:deleteSession', (_e, sessionId: unknown) => ragStore.deleteSession(String(sessionId ?? '')));
  ipcMain.handle('rag:clearAll', () => ragStore.clearAll());
  ipcMain.handle('rag:stats', () => ragStore.stats());

  ipcMain.handle('cache:list', () => cacheManager.listScopes(getPrefs().workspaces, dataPath('general')));
  ipcMain.handle('cache:refreshSummary', (_e, root: unknown, label: unknown) =>
    cacheManager.buildDeterministicSummary(String(root ?? ''), String(label ?? ''), dataPath('general')),
  );
  ipcMain.handle('cache:clearScope', (_e, scopeId: unknown) => cacheManager.clearScope(scopeId));

  ipcMain.handle('secrets:filePath', () => secretStore.filePath);
  ipcMain.handle('secrets:list', () => secretStore.list());
  ipcMain.handle('secrets:set', (_e, req: unknown) => {
    const r = req as SecretSetRequest;
    const out = secretStore.set(r);
    audit({ action: 'secret: lưu', risk: 'write', target: r?.name || '' }, out.ok, out.error);
    return out;
  });
  ipcMain.handle('secrets:remove', (_e, name: unknown) => {
    const n = String(name ?? '');
    const out = secretStore.remove(n);
    audit({ action: 'secret: xoá', risk: 'write', target: n }, out.ok, out.error);
    return out;
  });
  ipcMain.handle('secrets:test', (_e, name: unknown) => secretStore.test(String(name ?? '')));
  ipcMain.handle('secrets:openFolder', async () => {
    const err = await shell.openPath(dirname(secretStore.filePath));
    return err ? { ok: false, error: err } : { ok: true };
  });

  ipcMain.handle('github:status', () => githubService.status());
  ipcMain.handle('github:connect', (_e, opts: unknown) => githubService.connect((opts as { writeScope?: boolean }) || {}));
  ipcMain.handle('github:connectPat', (_e, token: unknown) => githubService.connectWithPat(String(token ?? '')));
  ipcMain.handle('github:disconnect', () => githubService.disconnect());
  ipcMain.handle('github:repos', () => githubService.listRepos());
  ipcMain.handle('github:branches', (_e, owner: unknown, repo: unknown) => githubService.listBranches(String(owner ?? ''), String(repo ?? '')));
  ipcMain.handle('github:commits', (_e, owner: unknown, repo: unknown, branch: unknown) =>
    githubService.listCommits(String(owner ?? ''), String(repo ?? ''), typeof branch === 'string' ? branch : undefined),
  );
  ipcMain.handle('github:pulls', (_e, owner: unknown, repo: unknown) => githubService.listPulls(String(owner ?? ''), String(repo ?? '')));
  ipcMain.handle('github:issues', (_e, owner: unknown, repo: unknown) => githubService.listIssues(String(owner ?? ''), String(repo ?? '')));
  ipcMain.handle('github:checks', (_e, owner: unknown, repo: unknown, ref: unknown) =>
    githubService.listChecks(String(owner ?? ''), String(repo ?? ''), String(ref ?? '')),
  );
  ipcMain.handle('github:mergePull', (_e, owner: unknown, repo: unknown, number: unknown) =>
    githubService.mergePull(String(owner ?? ''), String(repo ?? ''), Number(number)),
  );
  ipcMain.handle('github:closeIssue', (_e, owner: unknown, repo: unknown, number: unknown) =>
    githubService.closeIssue(String(owner ?? ''), String(repo ?? ''), Number(number)),
  );
  ipcMain.handle('github:clone', async (_e, cloneUrl: unknown, repoName: unknown) => {
    const pick = await dialog.showOpenDialog(win!, { title: 'Chọn thư mục lưu repo', properties: ['openDirectory'] });
    if (pick.canceled || !pick.filePaths[0]) return { ok: false, canceled: true };
    return githubService.cloneRepo(String(cloneUrl ?? ''), pick.filePaths[0], String(repoName ?? 'repo'));
  });

  ipcMain.handle('vercel:status', () => vercelService.status());
  ipcMain.handle('vercel:connect', () => vercelService.connect());
  ipcMain.handle('vercel:disconnect', () => vercelService.disconnect());
  ipcMain.handle('vercel:teams', () => vercelService.listTeams());
  ipcMain.handle('vercel:projects', (_e, teamId: unknown) => vercelService.listProjects(typeof teamId === 'string' ? teamId : undefined));
  ipcMain.handle('vercel:deployments', (_e, projectId: unknown, teamId: unknown) =>
    vercelService.listDeployments(String(projectId ?? ''), typeof teamId === 'string' ? teamId : undefined),
  );
  ipcMain.handle('vercel:logs', (_e, deploymentId: unknown, teamId: unknown) =>
    vercelService.getDeploymentLogs(String(deploymentId ?? ''), typeof teamId === 'string' ? teamId : undefined),
  );
  ipcMain.handle('vercel:domains', (_e, projectId: unknown, teamId: unknown) =>
    vercelService.listDomains(String(projectId ?? ''), typeof teamId === 'string' ? teamId : undefined),
  );
  ipcMain.handle('vercel:envVars', (_e, projectId: unknown, teamId: unknown) =>
    vercelService.listEnvVars(String(projectId ?? ''), typeof teamId === 'string' ? teamId : undefined),
  );
  ipcMain.handle('vercel:redeploy', (_e, deploymentId: unknown, name: unknown, teamId: unknown) =>
    vercelService.redeploy(String(deploymentId ?? ''), String(name ?? ''), typeof teamId === 'string' ? teamId : undefined),
  );
  ipcMain.handle('vercel:rollback', (_e, projectId: unknown, deploymentId: unknown, teamId: unknown) =>
    vercelService.rollback(String(projectId ?? ''), String(deploymentId ?? ''), typeof teamId === 'string' ? teamId : undefined),
  );
  ipcMain.handle('vercel:upsertEnvVar', (_e, projectId: unknown, key: unknown, value: unknown, target: unknown, teamId: unknown) =>
    vercelService.upsertEnvVar(
      String(projectId ?? ''),
      String(key ?? ''),
      String(value ?? ''),
      Array.isArray(target) ? target.map(String) : ['production'],
      typeof teamId === 'string' ? teamId : undefined,
    ),
  );
  ipcMain.handle('telegram:status', () => telegramManager.status());
  ipcMain.handle('telegram:start', async () => {
    const cli = await cliNow();
    const res = await telegramManager.start(cli.found ? cli.binaryPath || cli.launcherPath || 'muse' : 'muse');
    audit({ action: 'telegram: khởi động worker', risk: 'execute', target: 'telegram' }, res.ok, res.error);
    return res;
  });
  ipcMain.handle('telegram:stop', async () => {
    const st = await telegramManager.stop();
    audit({ action: 'telegram: dừng worker', risk: 'execute', target: 'telegram' }, true);
    return st;
  });
  ipcMain.handle('telegram:pause', (_e, paused: unknown) => telegramManager.setPaused(!!paused));
  ipcMain.handle('telegram:pair', () => telegramManager.generatePairingCode());
  ipcMain.handle('telegram:revoke', (_e, chatId: unknown) => {
    const st = telegramManager.revokeChat(String(chatId ?? ''));
    audit({ action: 'telegram: thu hồi chat', risk: 'write', target: String(chatId ?? '') }, true);
    return st;
  });
  ipcMain.handle('telegram:setAutoStart', async (_e, enabled: unknown) => {
    const st = await telegramManager.setAutoStart(!!enabled);
    audit({ action: 'telegram: tự khởi động', risk: 'write', target: enabled ? 'on' : 'off' }, true);
    return st;
  });
  ipcMain.handle('telegram:mcpStatus', async () => {
    const list = await mcpList();
    return { installed: list.entries.some((e) => e.scope === 'user' && e.name === 'telegram') };
  });
  ipcMain.handle('telegram:mcpInstall', async () => {
    const entry = join(app.getAppPath(), 'dist', 'muse-host', 'telegram-mcp.js');
    const cfg = {
      type: 'stdio',
      command: process.execPath,
      args: [entry],
      env: { ELECTRON_RUN_AS_NODE: '1', TELEGRAM_BOT_TOKEN: '${TELEGRAM_BOT_TOKEN}' },
      mode: 'optional',
    };
    return journal('telegram: cài MCP', 'config-write', { target: 'user:telegram' }, async () =>
      mcpSave(await cliNow(), { name: 'telegram', scope: 'user', json: JSON.stringify(cfg) }),
    );
  });
  ipcMain.handle('telegram:mcpRemove', async () =>
    journal('telegram: gỡ MCP', 'config-write', { target: 'user:telegram' }, async () => mcpRemove(await cliNow(), 'telegram', 'user')),
  );
  ipcMain.handle('remote:list', () => remoteManager.list());
  ipcMain.handle('remote:probe', (_e, h: unknown, port: unknown) => remoteManager.probe(String(h ?? ''), Number(port ?? 7433)));
  ipcMain.handle('remote:pair', async (_e, req: any) => {
    const r = await remoteManager.pair({
      name: String(req?.name ?? ''),
      host: String(req?.host ?? ''),
      port: Number(req?.port ?? 7433),
      fingerprint256: String(req?.fingerprint256 ?? ''),
      code: String(req?.code ?? ''),
    });
    audit({ action: 'remote: ghép nối máy chủ', risk: 'write', target: `${String(req?.host)}:${String(req?.port)}` }, r.ok, r.error);
    return r;
  });
  ipcMain.handle('remote:select', (_e, hostId: unknown) => remoteManager.select(String(hostId ?? '')));
  ipcMain.handle('remote:remove', async (_e, hostId: unknown) => {
    const r = await remoteManager.remove(String(hostId ?? ''));
    audit({ action: 'remote: thu hồi máy chủ', risk: 'write', target: String(hostId ?? '') }, r.ok, r.error);
    return r;
  });
  ipcMain.handle('remote:fsList', (_e, hostId: unknown, p: unknown) => remoteManager.fsList(String(hostId ?? ''), String(p ?? '')));
  ipcMain.handle('remote:gitStatus', (_e, hostId: unknown, p: unknown) => remoteManager.gitStatus(String(hostId ?? ''), String(p ?? '')));
  ipcMain.handle('remote:gitDiff', (_e, hostId: unknown, p: unknown, f: unknown, b: unknown) =>
    remoteManager.gitDiff(String(hostId ?? ''), String(p ?? ''), String(f ?? ''), typeof b === 'string' ? b : 'working'),
  );
  ipcMain.handle('remote:telegramStatus', (_e, hostId: unknown) => remoteManager.telegramStatus(String(hostId ?? '')));
  ipcMain.handle('remote:telegramPause', (_e, hostId: unknown, paused: unknown) => remoteManager.telegramPause(String(hostId ?? ''), !!paused));
  ipcMain.handle('remote:telegramPair', (_e, hostId: unknown) => remoteManager.telegramPair(String(hostId ?? '')));
  ipcMain.handle('remote:telegramRevoke', (_e, hostId: unknown, chatId: unknown) =>
    remoteManager.telegramRevoke(String(hostId ?? ''), String(chatId ?? '')),
  );
  ipcMain.handle('pipeline:list', () => pipelineRunner.list());
  ipcMain.handle('pipeline:start', async (_e, req: any) => {
    const r = await pipelineRunner.start(req);
    audit({ action: 'pipeline: bắt đầu job', risk: 'execute', target: String(req?.workspace ?? '') }, r.ok, r.error);
    return r;
  });
  ipcMain.handle('pipeline:cancel', async (_e, id: unknown) => {
    const r = await pipelineRunner.cancel(String(id ?? ''));
    audit({ action: 'pipeline: huỷ job', risk: 'write', target: String(id ?? '') }, r.ok, r.error);
    return r;
  });
  ipcMain.handle('appearance:importBackground', async () => {
    const r = await dialog.showOpenDialog(win!, {
      title: 'Chọn ảnh nền (PNG/JPG/WebP, ≤ 8 MB)',
      properties: ['openFile'],
      filters: [{ name: 'Ảnh nền', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
    });
    if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };
    const src = r.filePaths[0];
    const st = statSync(src);
    if (st.size > 8 * 1024 * 1024) return { ok: false, error: 'Ảnh vượt quá giới hạn 8 MB.' };
    let img = nativeImage.createFromPath(src);
    if (img.isEmpty()) return { ok: false, error: 'Không giải mã được file ảnh.' };
    const sz = img.getSize();
    if (sz.width > 3840 || sz.height > 3840) {
      img = img.resize(sz.width >= sz.height ? { width: 3840 } : { height: 3840 });
    }
    const buf = extname(src).toLowerCase() === '.png' ? img.toPNG() : img.toJPEG(90);
    const dir = dataPath('backgrounds');
    mkdirSync(dir, { recursive: true });
    const fileName = `bg-${Date.now()}${extname(src).toLowerCase() === '.png' ? '.png' : '.jpg'}`;
    writeFileSync(join(dir, fileName), buf);
    const mime = fileName.endsWith('.png') ? 'image/png' : 'image/jpeg';
    return { ok: true, fileName, dataUrl: `data:${mime};base64,${buf.toString('base64')}` };
  });
  ipcMain.handle('appearance:removeBackground', (_e, fileName: unknown) => {
    const clean = basename(String(fileName ?? ''));
    if (!clean || clean !== String(fileName ?? '')) return { ok: false };
    try {
      const target = join(dataPath('backgrounds'), clean);
      if (existsSync(target)) unlinkSync(target);
      return { ok: true };
    } catch {
      return { ok: false };
    }
  });
  ipcMain.handle('appearance:importCursor', async (_e, role: unknown) => {
    const r = await dialog.showOpenDialog(win!, {
      title: `Chọn con trỏ cho ${String(role ?? 'default')} (PNG/SVG/CUR, ≤ 128 KB, ≤ 128×128)`,
      properties: ['openFile'],
      filters: [{ name: 'Con trỏ', extensions: ['png', 'svg', 'cur'] }],
    });
    if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };
    const src = r.filePaths[0];
    const st = statSync(src);
    if (st.size <= 0 || st.size > 128 * 1024) return { ok: false, error: 'File con trỏ phải ≤ 128 KB.' };
    const ext = extname(src).toLowerCase();
    if (ext === '.svg') {
      const svg = readFileSync(src, 'utf8');
      const dir = dataPath('cursors');
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, `cursor-${Date.now()}.svg`), svg, 'utf8');
      return { ok: true, dataUrl: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}` };
    }
    const img = nativeImage.createFromPath(src);
    const sz = img.getSize();
    if (img.isEmpty() || sz.width > 128 || sz.height > 128) {
      return { ok: false, error: 'Kích thước con trỏ phải ≤ 128×128 px.' };
    }
    const buf = readFileSync(src);
    const dir = dataPath('cursors');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `cursor-${Date.now()}${ext}`), buf);
    const mime = ext === '.cur' ? 'image/x-icon' : 'image/png';
    return { ok: true, dataUrl: `data:${mime};base64,${buf.toString('base64')}` };
  });

  // "Từ máy tính…" of the composer: the picks go into the Library first; the chat references them (LIB-02).
  ipcMain.handle('dialog:pickAttachment', async () => {
    const r = await dialog.showOpenDialog(win!, {
      title: 'Đính kèm ảnh hoặc video',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Ảnh hoặc video', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'mp4', 'mov'] },
        { name: 'Ảnh', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] },
        { name: 'Video (mp4, mov)', extensions: ['mp4', 'mov'] },
      ],
    });
    if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true, items: [], added: 0, existing: 0, errors: [] } satisfies LibraryAddResult;
    return auditLibraryAdd(await library.addPaths(r.filePaths, 'attach'));
  });

  ipcMain.handle('voice:transcribe', (_e, wav: unknown) => journal('muse voice transcribe', 'model-usage', null, async () => transcribe(await cliNow(), typeof wav === 'string' ? wav : '', temp)));

  ipcMain.handle('media:registerVideo', (_e, p: unknown) => registerVideo(p));
  ipcMain.handle('media:uploadVideo', (_e, token: unknown, sessionId: unknown) => uploadVideo(host, token, sessionId));
  ipcMain.handle('media:resolve', (_e, sessionId: unknown, candidates: unknown) => resolveMedia(host, sessionId, candidates));
  ipcMain.handle('media:saveAs', (_e, sessionId: unknown, p: unknown) =>
    saveMediaAs(host, sessionId, p, async (name) => {
      const pick = await dialog.showSaveDialog(win!, { title: 'Tải về', defaultPath: join(app.getPath('downloads'), name) });
      return pick.canceled || !pick.filePath ? null : pick.filePath;
    }),
  );
  // Decoded and re-encoded as PNG: the one image type every app pastes.
  ipcMain.handle('media:copyImage', (_e, sessionId: unknown, p: unknown) => copyMediaImage(host, sessionId, p, writeClipboardImage));
  // CHAT-05: 3D files have no viewer in Desktop; the app Windows associates with the type opens them.
  ipcMain.handle('media:openArtifact', (_e, sessionId: unknown, p: unknown) => openArtifact(host, sessionId, p, (file) => shell.openPath(file)));
  ipcMain.handle('media:saveToolImage', (_e, sessionId: unknown, itemId: unknown, ref: unknown, name: unknown) =>
    saveToolImage(host, sessionId, itemId, ref, name, async (n) => {
      const pick = await dialog.showSaveDialog(win!, { title: 'Tải về', defaultPath: join(app.getPath('downloads'), n) });
      return pick.canceled || !pick.filePath ? null : pick.filePath;
    }),
  );

  // Image edits (CHAT-03). The edit turn itself goes through turn/start from the renderer after the user confirmed.
  ipcMain.handle('image:chain', (_e, sessionId: unknown, p: unknown): ImageChain | null => {
    try {
      const c = imageVersions.chain(sessionId, p);
      if (!c || typeof sessionId !== 'string') return null;
      return {
        original: imageNode(sessionId, c.original, c.versions),
        versions: c.versions.map((v) => ({ version: v, result: v.status === 'done' && v.resultPath ? imageNode(sessionId, v.resultPath, c.versions) : null })),
      };
    } catch {
      return null;
    }
  });
  ipcMain.handle('image:editBegin', async (_e, sessionId: unknown, p: unknown, prompt: unknown) => {
    const r = await imageVersions.begin(sessionId, p, prompt);
    audit(
      { action: 'ảnh: sửa ảnh (dùng model)', risk: 'write', target: typeof p === 'string' ? p.slice(0, 300) : '', details: r.ok ? [`yêu cầu: ${r.version.prompt.slice(0, 200)}`] : undefined },
      r.ok,
      r.ok ? undefined : r.error,
    );
    if (!r.ok) return r;
    return { ok: true, version: r.version, part: { type: 'image', mediaType: r.mime, base64Data: r.base64 }, text: r.text };
  });
  ipcMain.handle('image:setRun', (_e, id: unknown, run: unknown) => imageVersions.setRun(id, run));
  ipcMain.handle('image:complete', (_e, id: unknown, candidates: unknown) => imageVersions.complete(id, candidates));
  ipcMain.handle('image:fail', (_e, id: unknown, error: unknown) => imageVersions.fail(id, error));
  ipcMain.handle('image:copySource', async (_e, id: unknown) => {
    const c = imageVersions.copy(id);
    if (!c) return { ok: false, error: 'Không còn bản sao của ảnh này.' };
    if (c.mime !== 'image/png' && c.mime !== 'image/jpeg') return { ok: false, error: 'Chỉ chép được ảnh PNG hoặc JPEG vào clipboard; dùng "Tải về".' };
    try {
      return (await writeClipboardImage(c.path)) ? { ok: true } : { ok: false, error: 'Không đọc được nội dung ảnh.' };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  });
  ipcMain.handle('image:saveSource', async (_e, id: unknown) => {
    const c = imageVersions.copy(id);
    const r = imageVersions.get(id);
    if (!c || !r) return { ok: false, error: 'Không còn bản sao của ảnh này.' };
    const pick = await dialog.showSaveDialog(win!, { title: 'Tải về', defaultPath: join(app.getPath('downloads'), basename(r.sourcePath)) });
    if (pick.canceled || !pick.filePath) return { ok: false, canceled: true };
    try {
      copyFileSync(c.path, pick.filePath);
      return { ok: true, path: pick.filePath };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  });
  ipcMain.handle('app:version', () => app.getVersion());
}

// Verification only: isolated profile so tests never touch the real desktop prefs.
if (process.env.MUSE_DESKTOP_USER_DATA) app.setPath('userData', process.env.MUSE_DESKTOP_USER_DATA);

const single = app.requestSingleInstanceLock();
if (!single) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(async () => {
    restrictPermissions();
    protocol.handle(SCHEME, (req) => serveMedia(host, req, { blob: (id) => library.blob(id), thumb: (id) => library.thumbFile(id) }, { copy: (id) => imageVersions.copy(id) }));
    // Never throws: a broken database shows the recovery screen instead (DbErrorScreen).
    await store.open(dataPath('db'));
    // An analysis or image edit left `running` by an earlier process can never finish.
    try {
      analysis.recover();
      imageVersions.recover();
    } catch {
      /* the database is not usable; DbErrorScreen handles it */
    }
    // Leftovers of earlier runs (released, expired, or of a process that is gone), then once an hour.
    try {
      mkdirSync(temp.root, { recursive: true });
      temp.cleanup();
    } catch {
      /* the schedule tries again */
    }
    temp.startSchedule();
    // Trash: finish a move a restart interrupted, purge what is past 7 days, then every 6 hours.
    try {
      trash.recover();
      auditPurged(trash.purgeExpired(Date.now(), sessionActive));
    } catch {
      /* the schedule tries again */
    }
    trash.startSchedule(sessionActive, auditPurged);
    registerIpc();
    createWindow();
    void host.start();
  });
  app.on('window-all-closed', () => {
    app.quit();
  });
  let quitting = false;
  app.on('before-quit', (e) => {
    if (quitting) return;
    quitting = true;
    e.preventDefault();
    // Let the CLI host close its sessions in an orderly way before exiting.
    host.stop().finally(() => {
      store.close();
      app.exit(0);
    });
  });
}
