import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import type { CliInfo } from '../shared/ipc';
import { isMounted, toContainer } from '../shared/path-map';
import { CONTAINER_HOME, containerName, knownMounts, runDocker } from './docker';

/**
 * Runs one-shot Muse CLI subcommands (`muse skills …`, `muse mcp …`, …).
 *
 * The real binary is executed directly (no shell), so argument values such
 * as a pasted MCP JSON object reach the CLI verbatim. Installs that only have
 * the `muse.cmd` launcher go through cmd.exe; there every argument must match
 * a conservative character set, and JSON arguments are refused.
 */

export interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
  error?: string;
}

const SAFE_CMD_ARG = /^[A-Za-z0-9_@:.,=+\\/-]+$/;

function cleanEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('ELECTRON_')) delete env[k];
  if (process.env.MUSE_DESKTOP_TEST_DATA_HOME) env.XDG_DATA_HOME = process.env.MUSE_DESKTOP_TEST_DATA_HOME;
  return env;
}

const WIN_ABS = /^[A-Za-z]:[\\/]/;

/**
 * Docker runtime: `docker exec -w <dir> <container> muse <args…>` (no shell).
 * The working folder and every argument that is a Windows path are mapped to
 * the container (`E:\x` -> `/host/e/x`); a path outside the mounted projects
 * is refused instead of silently pointing at a folder that does not exist.
 */
async function runInDocker(cli: CliInfo, args: string[], opts: { cwd?: string; timeoutMs?: number }): Promise<RunResult> {
  const roots = await knownMounts();
  const unmounted = (p: string) => ({
    code: null,
    stdout: '',
    stderr: '',
    error: `Thư mục ${p} chưa được mount vào container ${cli.container}. Mở Cài đặt ▸ CLI/Runtime và bấm "Cập nhật mount theo dự án đã ghim".`,
  });
  let workdir = CONTAINER_HOME;
  if (opts.cwd) {
    if (!isMounted(opts.cwd, roots)) return unmounted(opts.cwd);
    workdir = toContainer(opts.cwd)!;
  }
  const mapped: string[] = [];
  for (const a of args) {
    if (!WIN_ABS.test(a)) {
      mapped.push(a);
      continue;
    }
    if (!isMounted(a, roots)) return unmounted(a);
    mapped.push(toContainer(a)!);
  }
  const r = await runDocker(['exec', '-w', workdir, containerName(), 'muse', ...mapped], { timeoutMs: opts.timeoutMs ?? 120_000 });
  if (r.missing) return { code: null, stdout: '', stderr: '', error: 'Không tìm thấy Docker trên máy này.' };
  // stdout is often JSON: callers map container paths after parsing (docker.ts fromContainer).
  return { code: r.code, stdout: r.stdout, stderr: r.stderr, error: r.error };
}

export function runMuse(cli: CliInfo, args: string[], opts: { cwd?: string; timeoutMs?: number } = {}): Promise<RunResult> {
  if (cli.source === 'docker') return runInDocker(cli, args, opts);
  const cwd = opts.cwd || homedir();
  const timeout = opts.timeoutMs ?? 120_000;
  return new Promise((resolve) => {
    const done = (err: (Error & { code?: unknown }) | null, stdout: string | Buffer, stderr: string | Buffer) => {
      const code = err ? (typeof err.code === 'number' ? err.code : null) : 0;
      resolve({ code, stdout: String(stdout ?? ''), stderr: String(stderr ?? ''), error: err && code === null ? err.message : undefined });
    };
    const base = { cwd, env: cleanEnv(), windowsHide: true, timeout, maxBuffer: 32 * 1024 * 1024 };
    if (cli.binaryPath) {
      execFile(cli.binaryPath, args, base, done);
      return;
    }
    if (!cli.launcherPath) {
      resolve({ code: null, stdout: '', stderr: '', error: 'Không tìm thấy Muse Code CLI.' });
      return;
    }
    const bad = args.find((a) => !SAFE_CMD_ARG.test(a) && !/^[A-Za-z]:\\[^"%&|<>^]*$/.test(a));
    if (bad !== undefined) {
      resolve({ code: null, stdout: '', stderr: '', error: 'Bản cài chỉ có launcher muse.cmd: tham số này cần binary muse-bin (hãy chạy muse một lần trong terminal để launcher tải binary).' });
      return;
    }
    const quoted = args.map((a) => (/[\s]/.test(a) ? `"${a}"` : a)).join(' ');
    const comspec = process.env.ComSpec || 'cmd.exe';
    execFile(comspec, [`/d /s /c ""${cli.launcherPath}" ${quoted}"`], { ...base, windowsVerbatimArguments: true, timeout: Math.max(timeout, 600_000) }, done);
  });
}

/** Parses the JSON document a `--json` subcommand printed (tolerates log lines before it). */
export function parseJsonOut<T>(r: RunResult): T | null {
  const text = r.stdout.trim();
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    const i = text.indexOf('{');
    if (i < 0) return null;
    try {
      return JSON.parse(text.slice(i)) as T;
    } catch {
      return null;
    }
  }
}

/** Best error text for a failed run. */
export function failText(r: RunResult): string {
  const j = parseJsonOut<{ error?: unknown; message?: unknown }>(r);
  const fromJson = j && (typeof j.error === 'string' ? j.error : typeof j.message === 'string' ? j.message : '');
  return (r.error || fromJson || r.stderr.trim() || r.stdout.trim() || `muse thoát với mã ${r.code}`).slice(0, 1200);
}
