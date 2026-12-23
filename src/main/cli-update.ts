import { spawn } from 'node:child_process';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import type { CliInfo, CliUpdateCheck, CliUpdateResult } from '../shared/ipc';
import { locateCli } from './cli-locator';

/**
 * Update check / update for the official Muse Code CLI install.
 *
 * Check: reads the public channel manifest the official launcher reads
 * (`https://api.meta.ai/muse-code/channels/<channel>`). No auth, no write.
 *
 * Update: runs the installed `.muse-launcher.ps1` in its own background-update
 * mode (`MUSE_INTERNAL_UPDATE=1`), the same path the launcher takes on its
 * hourly check. The launcher downloads, verifies size + sha256, switches
 * `.muse-version`, and never prompts for login in this mode. The app itself
 * never downloads or writes CLI files.
 */

const CHANNELS = new Set(['muse-stable', 'muse-canary']);
const VERSION_RE = /^[0-9]+\.[0-9]+\.[0-9]+-R[0-9]+(\.[0-9]+)?$/;
const UPDATE_TIMEOUT_MS = 20 * 60_000;

function channelOf(cli: CliInfo): string {
  const c = (cli.channel || 'muse-stable').trim();
  return CHANNELS.has(c) ? c : 'muse-stable';
}

export function launcherScriptName(platform: NodeJS.Platform = process.platform): string[] {
  return platform === 'win32' ? ['.muse-launcher.ps1'] : ['.muse-launcher.sh', 'muse'];
}

function launcherScript(cli: CliInfo): string | null {
  if (!cli.installDir) return null;
  for (const name of launcherScriptName()) {
    const p = join(cli.installDir, name);
    try {
      if (statSync(p).isFile()) return p;
    } catch {
      /* continue */
    }
  }
  return null;
}

/** Splits `1.4.12-R6909.1` into comparable numbers. */
function versionKey(v: string): number[] {
  return v.split(/[.\-R]+/).filter(Boolean).map((x) => Number(x) || 0);
}

function newer(a: string, b: string): boolean {
  const x = versionKey(a);
  const y = versionKey(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d > 0;
  }
  return false;
}

export async function checkCliUpdate(cli: CliInfo, appVersion: string): Promise<CliUpdateCheck> {
  const channel = channelOf(cli);
  const base: CliUpdateCheck = { ok: false, channel, current: cli.version, checkedAt: Date.now(), canUpdate: !!launcherScript(cli) };
  if (!cli.found) return { ...base, error: 'Không tìm thấy Muse Code CLI.' };
  try {
    const res = await fetch(`https://api.meta.ai/muse-code/channels/${channel}`, {
      headers: { Accept: 'application/json', 'User-Agent': `muse-desktop/${appVersion}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return { ...base, error: `Máy chủ trả về HTTP ${res.status}.` };
    const doc = (await res.json()) as Record<string, unknown>;
    const latest = typeof doc.version === 'string' ? doc.version : '';
    if (doc.channel !== channel || !VERSION_RE.test(latest)) return { ...base, error: 'Manifest của kênh không hợp lệ.' };
    const urgency = typeof doc.urgency === 'string' ? doc.urgency : undefined;
    const notes = typeof doc.notification_text === 'string' && doc.notification_text.trim() ? doc.notification_text.trim().slice(0, 500) : undefined;
    const available = !cli.version || (latest !== cli.version && newer(latest, cli.version));
    return { ...base, ok: true, latest, updateAvailable: available, urgency, notes };
  } catch (e) {
    return { ...base, error: e instanceof Error ? e.message : String(e) };
  }
}

let running: Promise<CliUpdateResult> | null = null;

export function runCliUpdate(cli: CliInfo, override: string): Promise<CliUpdateResult> {
  if (running) return running;
  running = doUpdate(cli, override).finally(() => {
    running = null;
  });
  return running;
}

async function doUpdate(cli: CliInfo, override: string): Promise<CliUpdateResult> {
  const from = cli.version;
  const script = launcherScript(cli);
  if (!script) return { ok: false, from, error: 'Bản cài này không có launcher chính thức (.muse-launcher.ps1 / .muse-launcher.sh), nên không cập nhật tự động được.' };
  const isWin = process.platform === 'win32';
  const runner = isWin
    ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    : 'bash';
  const runnerArgs = isWin
    ? ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script]
    : [script];
  const env: NodeJS.ProcessEnv = { ...process.env, MUSE_INTERNAL_UPDATE: '1', MUSE_LOGIN: '0', MUSE_CHANNEL: channelOf(cli) };
  for (const k of Object.keys(env)) if (k.startsWith('ELECTRON_')) delete env[k];

  const outcome = await new Promise<{ code: number | null; output: string; error?: string }>((resolve) => {
    let output = '';
    const child = spawn(runner, runnerArgs, {
      cwd: cli.installDir,
      env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const take = (b: Buffer) => {
      output = (output + b.toString('utf8')).slice(-4000);
    };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    const timer = setTimeout(() => {
      child.kill();
      resolve({ code: null, output, error: 'Quá thời gian chờ cập nhật.' });
    }, UPDATE_TIMEOUT_MS);
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ code: null, output, error: e.message });
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });

  const after = await locateCli(override);
  const to = after.version;
  const tail = outcome.output.trim().split(/\r?\n/).slice(-6).join('\n');
  if (outcome.error || outcome.code !== 0) {
    return { ok: false, from, to, error: outcome.error || tail || `Launcher thoát với mã ${outcome.code}.` };
  }
  return { ok: true, from, to, changed: !!to && to !== from };
}
