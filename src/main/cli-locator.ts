import { execFile } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { delimiter, dirname, join, basename } from 'node:path';
import type { CliInfo } from '../shared/ipc';

/**
 * Locates the Muse Code CLI without running it.
 *
 * Order: explicit override -> PATH (process PATH plus the *current* User and
 * Machine PATH from the registry, so a CLI installed after this app started
 * is still found) -> the official default install dir
 * (%MUSE_INSTALL_DIR% or %LOCALAPPDATA%\Programs\muse).
 *
 * The official installer (dev.meta.ai/install.ps1) lays out:
 *   <dir>\muse.cmd               shim -> powershell .muse-launcher.ps1
 *   <dir>\.muse-version          active version
 *   <dir>\muse-bin-<ver>.exe     the real binary
 *   <dir>\.muse-release-info.json, .muse-channel
 */

const VERSION_RE = /^[0-9]+\.[0-9]+\.[0-9]+-R[0-9]+(\.[0-9]+)?$/;

function regQuery(key: string): Promise<string> {
  return new Promise((resolve) => {
    execFile('reg.exe', ['query', key, '/v', 'Path'], { windowsHide: true, timeout: 5000 }, (err, stdout) => {
      if (err) return resolve('');
      const m = /Path\s+REG_(?:EXPAND_)?SZ\s+(.*)/i.exec(String(stdout));
      resolve(m ? m[1].trim() : '');
    });
  });
}

function expandEnv(value: string): string {
  return value.replace(/%([^%]+)%/g, (whole, name: string) => {
    const hit = Object.keys(process.env).find((k) => k.toLowerCase() === name.toLowerCase());
    return hit ? (process.env[hit] as string) : whole;
  });
}

async function searchDirs(): Promise<string[]> {
  const parts: string[] = [];
  if (process.platform === 'win32') {
    const [user, machine] = await Promise.all([
      regQuery('HKCU\\Environment'),
      regQuery('HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'),
    ]);
    parts.push(...expandEnv(user).split(';'), ...expandEnv(machine).split(';'));
  }
  parts.push(...(process.env.PATH || process.env.Path || '').split(delimiter));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts) {
    const t = p.trim().replace(/[\\/]+$/, '');
    if (!t) continue;
    const k = t.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(t);
  }
  return out;
}

function isFile(p: string): boolean {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

function readTrim(p: string): string | undefined {
  try {
    return readFileSync(p, 'utf8').trim();
  } catch {
    return undefined;
  }
}

/** Fill in binary/version/channel from an official install directory. */
function describeInstallDir(dir: string, info: CliInfo): void {
  info.installDir = dir;
  const launcher = join(dir, 'muse.cmd');
  if (isFile(launcher)) info.launcherPath = launcher;
  const version = readTrim(join(dir, '.muse-version'));
  if (version && VERSION_RE.test(version)) {
    info.version = version;
    const bin = join(dir, `muse-bin-${version}.exe`);
    if (isFile(bin)) info.binaryPath = bin;
    else info.notes.push(`.muse-version trỏ tới ${basename(bin)} nhưng file không tồn tại (launcher sẽ tải lại khi chạy).`);
  } else if (info.launcherPath) {
    info.notes.push('Chưa có binary đang hoạt động (.muse-version). Lần chạy muse đầu tiên sẽ tải binary.');
  }
  info.channel = readTrim(join(dir, '.muse-channel')) || undefined;
}

function fromCandidate(path: string, source: CliInfo['source']): CliInfo | null {
  if (!isFile(path)) return null;
  const info: CliInfo = { found: true, source, notes: [] };
  const name = basename(path).toLowerCase();
  if (name === 'muse.cmd' || name === 'muse.bat') {
    describeInstallDir(dirname(path), info);
    info.launcherPath = path;
  } else if (name.endsWith('.exe')) {
    info.binaryPath = path;
    // A bare muse.exe next to launcher state files is still the official layout.
    if (existsSync(join(dirname(path), '.muse-version'))) describeInstallDir(dirname(path), info);
  } else {
    return null;
  }
  return info.launcherPath || info.binaryPath ? info : null;
}

export async function locateCli(override?: string): Promise<CliInfo> {
  if (override && override.trim()) {
    const hit = fromCandidate(override.trim(), 'override');
    if (hit) return hit;
    const asDir = fromCandidate(join(override.trim(), 'muse.cmd'), 'override');
    if (asDir) return asDir;
  }

  // Verification only (same variable as build/check-muse.ps1): search exactly
  // these folders, so the "no CLI on this machine" paths can be exercised on a
  // machine that has the CLI. Never set by the app itself.
  const testDirs = process.env.MUSE_DESKTOP_TEST_CLI_DIRS;
  const dirs = testDirs ? testDirs.split(';').filter(Boolean) : await searchDirs();
  for (const dir of dirs) {
    for (const name of ['muse.cmd', 'muse.exe', 'muse.bat']) {
      const hit = fromCandidate(join(dir, name), 'path');
      if (hit) return hit;
    }
  }

  const defaults = testDirs
    ? []
    : ([process.env.MUSE_INSTALL_DIR, process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs', 'muse')].filter(Boolean) as string[]);
  for (const dir of defaults) {
    const hit = fromCandidate(join(dir, 'muse.cmd'), 'default');
    if (hit) {
      hit.notes.push(`Tìm thấy tại thư mục cài đặt mặc định nhưng thư mục này chưa có trong PATH: ${dir}`);
      return hit;
    }
  }

  const notes = override ? [`Đường dẫn chỉ định không hợp lệ: ${override}`] : [];
  return { found: false, source: 'none', notes };
}

/** Release info the official launcher exports to the binary as MUSE_RELEASE_INFO. */
export function readReleaseInfo(info: CliInfo): string | undefined {
  if (!info.installDir || !info.version) return undefined;
  const raw = readTrim(join(info.installDir, '.muse-release-info.json'));
  if (!raw) return undefined;
  try {
    const doc = JSON.parse(raw);
    return doc && doc.version === info.version ? raw : undefined;
  } catch {
    return undefined;
  }
}

/** The official install command, shown as guidance only (never executed by the app). */
export const OFFICIAL_INSTALL_COMMAND = 'irm https://dev.meta.ai/install.ps1 | iex';
