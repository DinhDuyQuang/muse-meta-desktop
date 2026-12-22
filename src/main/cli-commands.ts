import { execFile, spawn } from 'node:child_process';
import { statSync } from 'node:fs';
import { homedir } from 'node:os';
import type { CliInfo } from '../shared/ipc';
import { isCmdSafe, isMounted, toContainer } from '../shared/path-map';
import { UUID_RE } from '../shared/uuid';
import { containerName, dockerExe, knownMounts, runDocker } from './docker';
import { CONTAINER_TEMP_ROOT, type TempFileManager } from './temp-manager';

/**
 * One-shot CLI subcommands and the "open in terminal" escape hatch.
 * Every argument list is validated against an allow-list; no free text from
 * the renderer ever reaches a command line.
 */

const ALLOWED_TERMINAL_ARGS: Array<(a: string[]) => boolean> = [
  (a) => a.length === 0,
  (a) => a.length === 2 && a[0] === 'resume' && (UUID_RE.test(a[1]) || a[1] === '--last'),
  (a) => a.length === 1 && (a[0] === 'login' || a[0] === 'logout' || a[0] === 'init'),
  (a) => a.length === 3 && a[0] === 'sandbox' && a[1] === 'windows' && (a[2] === 'setup' || a[2] === 'check'),
  (a) => a.length === 1 && a[0] === '--help',
];

function isDir(p: string): boolean {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Opens a new console window running the real CLI (launcher preferred).
 * Docker runtime: `docker exec -it [-w <mapped cwd>] <container> muse <args>`
 * (same allow-list; the container name is validated in prefs).
 */
export async function openTerminal(cli: CliInfo, args: string[], cwd?: string): Promise<{ ok: boolean; error?: string }> {
  if (!ALLOWED_TERMINAL_ARGS.some((ok) => ok(args))) return { ok: false, error: 'Tham số không được phép.' };
  const comspec = process.env.ComSpec || 'cmd.exe';
  let inner: string;
  let dir = cwd && isDir(cwd) ? cwd : homedir();
  let title = 'Muse Code';
  if (cli.source === 'docker') {
    if (args[0] === 'sandbox') return { ok: false, error: 'Sandbox Windows không áp dụng cho CLI trên Docker.' };
    const docker = dockerExe();
    const roots = await knownMounts();
    const work = cwd && isDir(cwd) && isMounted(cwd, roots) ? toContainer(cwd) : null;
    // `docker` and `work` end up outside quotes on the outer cmd.exe line.
    if (!isCmdSafe(docker)) return { ok: false, error: 'Đường dẫn Docker chứa ký tự không hỗ trợ.' };
    if (work && !isCmdSafe(work)) {
      return { ok: false, error: 'Thư mục dự án chứa ký tự không hỗ trợ khi mở terminal Docker (" % ! & | < > ^ ( )).' };
    }
    inner = `""${docker}" exec -it${work ? ` -w "${work}"` : ''} ${containerName()} muse${args.length ? ' ' + args.join(' ') : ''}"`;
    dir = homedir();
    title = 'Muse Code (Docker)';
  } else {
    const exe = cli.launcherPath || cli.binaryPath;
    if (!exe) return { ok: false, error: 'Không tìm thấy Muse Code CLI.' };
    if (/["%]/.test(exe)) return { ok: false, error: 'Đường dẫn chứa ký tự không hỗ trợ.' };
    inner = `""${exe}"${args.length ? ' ' + args.join(' ') : ''}"`;
  }
  if (/["%]/.test(dir)) return { ok: false, error: 'Đường dẫn chứa ký tự không hỗ trợ.' };
  const line = `/d /s /c "start "${title}" /D "${dir}" "${comspec}" /k ${inner}"`;
  try {
    const child = spawn(comspec, [line], { windowsVerbatimArguments: true, detached: true, stdio: 'ignore', windowsHide: true });
    child.unref();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** `muse export --session <id> --out <file>` — offline, reads local files only. */
export function exportSession(cli: CliInfo, sessionId: string, outFile: string, redacted: boolean, temp: TempFileManager): Promise<{ ok: boolean; path?: string; error?: string }> {
  if (!UUID_RE.test(sessionId)) return Promise.resolve({ ok: false, error: 'Session id không hợp lệ.' });
  if (/["%]/.test(outFile)) return Promise.resolve({ ok: false, error: 'Đường dẫn chứa ký tự không hỗ trợ.' });
  if (cli.source === 'docker') return exportFromDocker(sessionId, outFile, redacted, temp);
  const args = ['export', '--session', sessionId, '--out', outFile];
  if (redacted) args.push('--redacted');
  return new Promise((resolve) => {
    const done = (err: Error | null, stdout: string, stderr: string) => {
      if (err) return resolve({ ok: false, error: (stderr || err.message).trim().slice(0, 800) });
      const path = stdout.trim().split(/\r?\n/).pop() || outFile;
      resolve({ ok: true, path });
    };
    if (cli.binaryPath) {
      execFile(cli.binaryPath, args, { windowsHide: true, timeout: 120_000, cwd: homedir() }, (e, o, s) => done(e, String(o), String(s)));
    } else if (cli.launcherPath) {
      const quoted = args.map((a) => (a === outFile ? `"${a}"` : a)).join(' ');
      const comspec = process.env.ComSpec || 'cmd.exe';
      execFile(comspec, [`/d /s /c ""${cli.launcherPath}" ${quoted}"`], { windowsHide: true, windowsVerbatimArguments: true, timeout: 600_000, cwd: homedir() }, (e, o, s) =>
        done(e, String(o), String(s)),
      );
    } else {
      resolve({ ok: false, error: 'Không tìm thấy Muse Code CLI.' });
    }
  });
}

/**
 * Docker runtime: export into `${CONTAINER_TEMP_ROOT}/<task-id>/export.json`
 * (an `export` temp task records the folder), `docker cp` the file out, remove
 * the folder there.
 */
async function exportFromDocker(sessionId: string, outFile: string, redacted: boolean, temp: TempFileManager): Promise<{ ok: boolean; path?: string; error?: string }> {
  const c = containerName();
  const task = temp.createTask({ kind: 'export', sessionId });
  const dir = `${CONTAINER_TEMP_ROOT}/${task.id}`;
  const file = `${dir}/export.json`;
  try {
    const mk = await runDocker(['exec', c, 'mkdir', '-p', dir]);
    if (mk.code !== 0) return { ok: false, error: (mk.error || mk.stderr).trim().slice(0, 800) || 'Không tạo được thư mục tạm trong container.' };
    task.setRemote({ runtime: 'docker', container: c, path: dir });
    const args = ['exec', c, 'muse', 'export', '--session', sessionId, '--out', file, ...(redacted ? ['--redacted'] : [])];
    const r = await runDocker(args, { timeoutMs: 120_000 });
    if (r.code !== 0) return { ok: false, error: (r.error || r.stderr || r.stdout).trim().slice(0, 800) || 'muse export thất bại.' };
    const cp = await runDocker(['cp', `${c}:${file}`, outFile], { timeoutMs: 120_000 });
    if (cp.code !== 0) return { ok: false, error: (cp.error || cp.stderr).trim().slice(0, 800) || 'docker cp thất bại.' };
    return { ok: true, path: outFile };
  } finally {
    await runDocker(['exec', '-u', 'root', c, 'rm', '-rf', dir]);
    task.release();
    temp.remove(task.id);
  }
}

/** Branch name for the header, read with `git` (read-only). */
export function gitBranch(dir: string): Promise<string | null> {
  if (!isDir(dir)) return Promise.resolve(null);
  return new Promise((resolve) => {
    execFile('git', ['-C', dir, 'rev-parse', '--abbrev-ref', 'HEAD'], { windowsHide: true, timeout: 4000 }, (err, stdout) => {
      if (err) return resolve(null);
      const b = String(stdout).trim();
      resolve(b && b !== 'HEAD' ? b : b === 'HEAD' ? '(detached)' : null);
    });
  });
}
