import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { HostState, MuseApi } from '../../src/shared/ipc';

const ROOT = resolve(__dirname, '../..');

export interface LaunchOptions {
  /** Extra desktop prefs written to the isolated desktop-prefs.json. */
  prefs?: Record<string, unknown>;
  /** Extra environment variables for the app. */
  env?: Record<string, string>;
  /** Runs after the folders exist and before the app starts (e.g. to plant files under userData). */
  setup?: (dirs: { userData: string; project: string }) => void;
  /** Starts again on the folders of an earlier run closed with `close({ keep: true })` (prefs, DB and sessions kept). */
  reuse?: string;
}

export interface Launched {
  app: ElectronApplication;
  page: Page;
  /** Isolated Electron userData (desktop-prefs.json, userSettings.json, state). */
  userData: string;
  /** XDG_DATA_HOME handed to `muse serve` (durable echo sessions, outside the real store). */
  dataHome: string;
  /** Empty project folder pinned in the prefs. */
  project: string;
  /** Closes the app; `keep` leaves the folders for a relaunch with `reuse`. */
  close(opts?: { keep?: boolean }): Promise<void>;
}

/**
 * Starts the built app (dist/) with every verification hook pointed at a fresh
 * temp folder: MUSE_DESKTOP_USER_DATA, MUSE_DESKTOP_TEST_DATA_HOME and the
 * `echo` provider (MUSE_DESKTOP_TEST_ECHO=1), so no model is used and the real
 * profile and session store stay untouched.
 */
export async function launchApp(opts: LaunchOptions = {}): Promise<Launched> {
  const userData = opts.reuse ?? mkdtempSync(join(tmpdir(), 'muse-desktop-e2e-'));
  const dataHome = join(userData, 'data-home');
  const project = join(userData, 'project');
  if (!opts.reuse) {
    mkdirSync(dataHome);
    mkdirSync(project);
    // cliDefaultsApplied/browserMcpPrompted: never write the real CLI settings or prompt on first run.
    writeFileSync(
      join(userData, 'desktop-prefs.json'),
      JSON.stringify({ lastProject: project, recentProjects: [project], cliDefaultsApplied: true, browserMcpPrompted: true, ...opts.prefs }),
    );
  }
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && k !== 'ELECTRON_RUN_AS_NODE') env[k] = v;
  Object.assign(env, {
    MUSE_DESKTOP_USER_DATA: userData,
    MUSE_DESKTOP_TEST_ECHO: '1',
    MUSE_DESKTOP_TEST_DATA_HOME: dataHome,
    ...opts.env,
  });
  const cleanup = () => rmSync(userData, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  let app: ElectronApplication;
  try {
    opts.setup?.({ userData, project });
    app = await electron.launch({ args: [ROOT], cwd: ROOT, env });
  } catch (e) {
    cleanup();
    throw e;
  }
  const page = await app.firstWindow();
  return {
    app,
    page,
    userData,
    dataHome,
    project,
    async close(closeOpts) {
      try {
        await app.close();
      } finally {
        if (!closeOpts?.keep) cleanup();
      }
    },
  };
}

/** Makes the next native open dialogs of the app return `paths` (replaces dialog.showOpenDialog in main). */
export async function stubOpenDialog(app: ElectronApplication, paths: string[]): Promise<void> {
  await app.evaluate(({ dialog }, filePaths) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths })) as typeof dialog.showOpenDialog;
  }, paths);
}

/** A 1×1 PNG, for Library and attachment specs. */
export const PIXEL_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

/** Host state as the renderer sees it (`window.muse.host.state()`). */
export function hostState(page: Page): Promise<HostState> {
  return page.evaluate(() => (window as unknown as { muse: MuseApi }).muse.host.state());
}

/** Waits until the host reports `ready`; fails early on `error`/`cli-missing`. */
export async function waitForHostReady(page: Page, timeoutMs = 60_000): Promise<Extract<HostState, { status: 'ready' }>> {
  const end = Date.now() + timeoutMs;
  let last: HostState = { status: 'idle' };
  while (Date.now() < end) {
    last = await hostState(page);
    if (last.status === 'ready') return last;
    if (last.status === 'error' || last.status === 'cli-missing') break;
    await page.waitForTimeout(250);
  }
  throw new Error(`host not ready: ${JSON.stringify(last).slice(0, 2000)}`);
}

/** Command lines of the direct child processes of `pid` (the app's main process spawns `muse serve`). */
export function childCommandLines(pid: number): string[] {
  const out =
    process.platform === 'win32'
      ? execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Get-CimInstance Win32_Process -Filter 'ParentProcessId=${pid}' | ForEach-Object { $_.CommandLine }`], {
          encoding: 'utf8',
          windowsHide: true,
        })
      : execFileSync('ps', ['-o', 'args=', '--ppid', String(pid)], { encoding: 'utf8' });
  return out
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

/** Pid of the `muse serve` child of the app's main process (direct launch mode), or null. */
export function servePid(mainPid: number): number | null {
  const out =
    process.platform === 'win32'
      ? execFileSync(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-Command', `Get-CimInstance Win32_Process -Filter 'ParentProcessId=${mainPid}' | ForEach-Object { [string]$_.ProcessId + ' ' + $_.CommandLine }`],
          { encoding: 'utf8', windowsHide: true },
        )
      : execFileSync('ps', ['-o', 'pid=,args=', '--ppid', String(mainPid)], { encoding: 'utf8' });
  for (const line of out.split(/\r?\n/)) {
    const m = /^\s*(\d+)\s+(.*)$/.exec(line);
    if (m && /\bserve\b/.test(m[2])) return Number(m[1]);
  }
  return null;
}

/** Ends a process the hard way, as a crash would. */
export function killPid(pid: number): void {
  if (process.platform !== 'win32') {
    process.kill(pid, 'SIGKILL');
    return;
  }
  try {
    execFileSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  } catch (e) {
    // taskkill /T exits non-zero when a process of the tree ends while it walks it
    // (launcher mode: cmd -> powershell -> muse-bin). Only a root still alive is a failure.
    if (pidAlive(pid)) throw e;
  }
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Policy-checked read call through the preload bridge, exactly like the renderer. */
export function mspRead<T = unknown>(page: Page, method: string, params: unknown): Promise<{ ok: true; result: T } | { ok: false; error: { message: string } }> {
  return page.evaluate(
    ([m, p]) => (window as unknown as { muse: MuseApi }).muse.msp.call(m as string, p),
    [method, params] as const,
  ) as Promise<{ ok: true; result: T } | { ok: false; error: { message: string } }>;
}
