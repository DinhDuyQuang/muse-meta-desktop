import { app } from 'electron';
import { execFile } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import type { CliInfo, DockerState, DockerStatus, OpResult, TempRemote } from '../shared/ipc';
import { composeOverrideYaml, mapInboundValue, toHost } from '../shared/path-map';
import { CONTAINER_RE, defaultComposeDir, getPrefs } from './prefs';
import { CONTAINER_TEMP_ROOT, type TempTask } from './temp-manager';
import { dataPath } from './app-paths';

/**
 * Host folders bind-mounted into the container: every pinned project plus the
 * general chat folder (`<data>/general`), so a chat without a project works
 * on the Docker runtime too, and the folder of the hidden analysis sessions
 * (`<data>/analysis`, LIB-03).
 */
export function mountRoots(): string[] {
  return [...getPrefs().workspaces, dataPath('general'), dataPath('analysis')];
}

/**
 * "CLI trên Docker" runtime: the Muse CLI runs in a long-running container
 * (docker/docker-compose.yml) and Desktop reaches it with `docker exec`.
 *
 * Every argv here is fixed or built from validated prefs (container name,
 * compose folder) and main-generated strings; no renderer text reaches a
 * command line. No shell is involved (execFile on docker.exe).
 */

export const CONTAINER_HOME = '/home/muse';
export const CONTAINER_CONFIG_DIR = `${CONTAINER_HOME}/.config/muse`;
const COMPOSE_FILES = ['Dockerfile', 'docker-compose.yml', '.dockerignore'];
const OVERRIDE = 'docker-compose.override.yml';

export interface DockerRun {
  code: number | null;
  stdout: string;
  stderr: string;
  /** docker.exe could not be started at all. */
  missing?: boolean;
  error?: string;
}

let exePath: string | null = null;

/** docker.exe from PATH, else Docker Desktop's default install folder, else plain `docker`. */
export function dockerExe(): string {
  if (exePath) return exePath;
  const dirs = (process.env.PATH || process.env.Path || '').split(delimiter).filter(Boolean);
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  const fallbacks = [join(pf, 'Docker', 'Docker', 'resources', 'bin')];
  // Per-user Docker Desktop install (no admin rights).
  if (process.env.LOCALAPPDATA) fallbacks.push(join(process.env.LOCALAPPDATA, 'Programs', 'DockerDesktop', 'resources', 'bin'));
  for (const d of [...dirs, ...fallbacks]) {
    const p = join(d.trim(), 'docker.exe');
    try {
      if (statSync(p).isFile()) return (exePath = p);
    } catch {
      /* next */
    }
  }
  return 'docker';
}

function cleanEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('ELECTRON_')) delete env[k];
  return env;
}

export function runDocker(args: string[], opts: { cwd?: string; timeoutMs?: number } = {}): Promise<DockerRun> {
  return new Promise((resolve) => {
    execFile(
      dockerExe(),
      args,
      { cwd: opts.cwd || homedir(), env: cleanEnv(), windowsHide: true, timeout: opts.timeoutMs ?? 30_000, maxBuffer: 32 * 1024 * 1024 },
      (err, stdout, stderr) => {
        const e = err as (Error & { code?: unknown }) | null;
        const missing = !!e && e.code === 'ENOENT';
        const code = e ? (typeof e.code === 'number' ? e.code : null) : 0;
        resolve({ code, stdout: String(stdout ?? ''), stderr: String(stderr ?? ''), missing, error: e && code === null ? e.message : undefined });
      },
    );
  });
}

export function isDocker(): boolean {
  return getPrefs().runtime === 'docker';
}

export function containerName(): string {
  const c = getPrefs().docker.container;
  return CONTAINER_RE.test(c) ? c : 'muse-cli';
}

/** CliInfo for the Docker runtime (runMuse and friends branch on `source === 'docker'`). */
export function dockerCli(version?: string): CliInfo {
  return { found: true, source: 'docker', container: containerName(), version, notes: [] };
}

export function composeDir(): string {
  return getPrefs().docker.composeDir || defaultComposeDir();
}

function bundledDockerDir(): string {
  return app.isPackaged ? join(process.resourcesPath, 'docker') : join(__dirname, '../../docker');
}

/** Copies the bundled docker/ files into Desktop's default compose folder when they are missing. */
export function ensureComposeDir(): OpResult & { dir: string } {
  const dir = composeDir();
  if (existsSync(join(dir, 'docker-compose.yml'))) return { ok: true, dir };
  if (getPrefs().docker.composeDir) return { ok: false, dir, error: `Thư mục ${dir} không có docker-compose.yml.` };
  const src = bundledDockerDir();
  try {
    mkdirSync(dir, { recursive: true });
    for (const f of COMPOSE_FILES) if (existsSync(join(src, f))) copyFileSync(join(src, f), join(dir, f));
  } catch (e) {
    return { ok: false, dir, error: e instanceof Error ? e.message : String(e) };
  }
  return existsSync(join(dir, 'docker-compose.yml')) ? { ok: true, dir } : { ok: false, dir, error: `Không tìm thấy thư mục docker/ đi kèm Desktop (${src}).` };
}

export function dockerMessage(state: DockerState, container: string, dir: string): string {
  switch (state) {
    case 'docker-missing':
      return 'Không tìm thấy Docker trên máy này. Cài Docker Desktop (WSL2), hoặc chuyển về "CLI trên máy tính" trong Cài đặt ▸ CLI/Runtime.';
    case 'engine-down':
      return 'Docker Desktop chưa chạy. Mở Docker Desktop, chờ đến khi Engine running, rồi bấm Thử lại.';
    case 'container-missing':
      return `Không thấy container ${container}. Chạy "docker compose up -d" trong ${dir} (hoặc bấm "Cập nhật mount theo dự án đã ghim" trong Cài đặt ▸ CLI/Runtime), rồi bấm Thử lại.`;
    case 'container-stopped':
      return `Container ${container} đang dừng. Chạy "docker compose up -d" trong ${dir} (hoặc "docker start ${container}"), rồi bấm Thử lại.`;
    default:
      return `Container ${container} đang chạy.`;
  }
}

/**
 * Windows folders mounted into the container, from `docker inspect`
 * (destinations under /host/<drive>/ mapped back). Returned in the spelling
 * of the matching pinned workspace so comparisons in the UI keep working.
 */
export async function dockerMounts(container = containerName()): Promise<string[]> {
  const r = await runDocker(['inspect', '-f', '{{json .Mounts}}', container]);
  if (r.code !== 0) return [];
  let list: Array<{ Destination?: unknown }> = [];
  try {
    const v = JSON.parse(r.stdout.trim() || '[]');
    if (Array.isArray(v)) list = v;
  } catch {
    return [];
  }
  const pinned = mountRoots();
  const out: string[] = [];
  for (const m of list) {
    if (typeof m?.Destination !== 'string') continue;
    const host = toHost(m.Destination);
    if (!host) continue;
    const same = pinned.find((w) => w.replace(/[\\/]+$/, '').toLowerCase() === host.replace(/[\\/]+$/, '').toLowerCase());
    out.push(same || host);
  }
  mountCache = { container, at: Date.now(), roots: out };
  return out;
}

let mountCache: { container: string; at: number; roots: string[] } | null = null;

/** Mounted roots, cached for a minute (one-shot commands map their paths with it). */
export async function knownMounts(): Promise<string[]> {
  const c = containerName();
  if (mountCache && mountCache.container === c && Date.now() - mountCache.at < 60_000) return mountCache.roots;
  return dockerMounts(c);
}

export function forgetMounts(): void {
  mountCache = null;
}

/** Docker runtime: maps container paths of mounted projects in a parsed CLI result back to Windows paths. */
export async function fromContainer<T>(value: T): Promise<T> {
  if (!isDocker()) return value;
  return mapInboundValue(value, await knownMounts());
}

export async function dockerStatus(): Promise<DockerStatus> {
  const container = containerName();
  const dir = composeDir();
  const base = { container, composeDir: dir, overrideFile: join(dir, OVERRIDE), mounts: [] as string[] };
  const v = await runDocker(['version', '--format', '{{.Server.Version}}'], { timeoutMs: 20_000 });
  if (v.missing) return { ...base, state: 'docker-missing', message: dockerMessage('docker-missing', container, dir) };
  const serverVersion = v.stdout.trim();
  if (v.code !== 0 || !serverVersion) return { ...base, state: 'engine-down', message: dockerMessage('engine-down', container, dir) };
  const i = await runDocker(['inspect', '-f', '{{.State.Running}}', container]);
  if (i.code !== 0) return { ...base, serverVersion, state: 'container-missing', message: dockerMessage('container-missing', container, dir) };
  if (i.stdout.trim() !== 'true') return { ...base, serverVersion, state: 'container-stopped', message: dockerMessage('container-stopped', container, dir) };
  return { ...base, serverVersion, state: 'running', mounts: await dockerMounts(container), message: dockerMessage('running', container, dir) };
}

/** Writes docker-compose.override.yml (one bind mount per pinned project + the general chat folder) and runs `docker compose up -d`. */
export async function applyMounts(): Promise<OpResult> {
  const d = ensureComposeDir();
  if (!d.ok) return d;
  const yaml = composeOverrideYaml(mountRoots(), containerName());
  try {
    // Docker would create a missing bind source itself (root-owned); create it as the user first.
    mkdirSync(dataPath('general'), { recursive: true });
    mkdirSync(dataPath('analysis'), { recursive: true });
    writeFileSync(join(d.dir, OVERRIDE), yaml, 'utf8');
  } catch (e) {
    return { ok: false, error: `Không ghi được ${OVERRIDE}: ${e instanceof Error ? e.message : String(e)}` };
  }
  // First run builds the image (downloads the CLI, ~470 MB): allow a long time.
  forgetMounts();
  const r = await runDocker(['compose', 'up', '-d'], { cwd: d.dir, timeoutMs: 30 * 60_000 });
  if (r.missing) return { ok: false, error: dockerMessage('docker-missing', containerName(), d.dir) };
  if (r.code !== 0) return { ok: false, error: (r.error || r.stderr.trim() || r.stdout.trim() || `docker compose thoát với mã ${r.code}`).slice(-1500) };
  return { ok: true, details: [`Đã ghi ${join(d.dir, OVERRIDE)}.`, 'docker compose up -d: xong.'] };
}

/** Removes a temp task's folder inside the container (best effort, as root: `docker cp` files are root-owned). */
export async function removeContainerTemp(remote: TempRemote): Promise<void> {
  if (remote.runtime !== 'docker' || !remote.path.startsWith(`${CONTAINER_TEMP_ROOT}/`) || remote.container !== containerName()) return;
  await runDocker(['exec', '-u', 'root', remote.container, 'rm', '-rf', remote.path]);
}

/**
 * Copies a host file or folder into `${CONTAINER_TEMP_ROOT}/<task-id>` for a
 * one-shot command (voice WAV, downloaded skill) and returns its path there
 * plus a cleanup. The folder is recorded in the task's manifest, so a cleanup
 * after a crash removes it too. `docker cp` creates root-owned files, readable
 * by the CLI user; the cleanup therefore runs as root.
 */
export async function copyIntoContainer(hostPath: string, name: string, task: TempTask): Promise<{ ok: true; path: string; cleanup: () => Promise<void> } | { ok: false; error: string }> {
  const container = containerName();
  const dir = `${CONTAINER_TEMP_ROOT}/${task.id}`;
  const mk = await runDocker(['exec', container, 'mkdir', '-p', dir]);
  if (mk.code !== 0) return { ok: false, error: mk.error || mk.stderr.trim() || 'Không tạo được thư mục tạm trong container.' };
  task.setRemote({ runtime: 'docker', container, path: dir });
  const target = `${dir}/${name.replace(/[^A-Za-z0-9_.-]/g, '_') || 'item'}`;
  const cp = await runDocker(['cp', hostPath, `${container}:${target}`], { timeoutMs: 120_000 });
  const cleanup = async () => {
    await runDocker(['exec', '-u', 'root', container, 'rm', '-rf', dir]);
  };
  if (cp.code !== 0) {
    await cleanup();
    return { ok: false, error: cp.error || cp.stderr.trim() || 'docker cp thất bại.' };
  }
  return { ok: true, path: target, cleanup };
}
