import { execFile, spawn } from 'node:child_process';
import { statSync } from 'node:fs';
import { homedir } from 'node:os';
import type { CliInfo } from '../shared/ipc';
import { UUID_RE } from '../shared/uuid';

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

/** Opens a new console window running the real CLI (launcher preferred). */
export function openTerminal(cli: CliInfo, args: string[], cwd?: string): { ok: boolean; error?: string } {
  if (!ALLOWED_TERMINAL_ARGS.some((ok) => ok(args))) return { ok: false, error: 'Tham số không được phép.' };
  const exe = cli.launcherPath || cli.binaryPath;
  if (!exe) return { ok: false, error: 'Không tìm thấy Muse Code CLI.' };
  const dir = cwd && isDir(cwd) ? cwd : homedir();
  if (/["%]/.test(dir) || /["%]/.test(exe)) return { ok: false, error: 'Đường dẫn chứa ký tự không hỗ trợ.' };
  const comspec = process.env.ComSpec || 'cmd.exe';
  const inner = `""${exe}"${args.length ? ' ' + args.join(' ') : ''}"`;
  const line = `/d /s /c "start "Muse Code" /D "${dir}" "${comspec}" /k ${inner}"`;
  try {
    const child = spawn(comspec, [line], { windowsVerbatimArguments: true, detached: true, stdio: 'ignore', windowsHide: true });
    child.unref();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** `muse export --session <id> --out <file>` — offline, reads local files only. */
export function exportSession(cli: CliInfo, sessionId: string, outFile: string, redacted: boolean): Promise<{ ok: boolean; path?: string; error?: string }> {
  if (!UUID_RE.test(sessionId)) return Promise.resolve({ ok: false, error: 'Session id không hợp lệ.' });
  if (/["%]/.test(outFile)) return Promise.resolve({ ok: false, error: 'Đường dẫn chứa ký tự không hỗ trợ.' });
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
