import { execFile } from 'node:child_process';
import { closeSync, existsSync, openSync, readSync, realpathSync, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import type { GitDiffRequest, GitDiffResult } from '../shared/diff';
import { parsePorcelainV2Output, type GitStatusResult } from '../shared/git';
import { validRel } from './files';

/**
 * GitService for the Right Sidebar (DEV-01). No `electron` import so Vitest
 * can run integration tests against real temp repos.
 */

const norm = (p: string) => resolve(p).replace(/[\\/]+$/, '').toLowerCase();

function runGit(args: string[]): Promise<{ code: number | null; enoent: boolean; stdout: string; stderr: string }> {
  return new Promise((done) => {
    const child = execFile('git', args, { windowsHide: true, timeout: 8000, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      const enoent = (err as NodeJS.ErrnoException | null)?.code === 'ENOENT';
      const code = err ? (typeof (err as { code?: unknown }).code === 'number' ? (err as { code: number }).code : null) : 0;
      done({ code, enoent, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') });
    });
    child.on('error', (err) => {
      const enoent = (err as NodeJS.ErrnoException).code === 'ENOENT';
      done({ code: null, enoent, stdout: '', stderr: err.message });
    });
  });
}

export function isPinnedWorkspace(workspaces: string[], root: unknown): root is string {
  if (typeof root !== 'string' || !root.trim()) return false;
  const target = norm(root);
  return workspaces.some((w) => norm(w) === target);
}

/**
 * Reads `git status --porcelain=v2 -z --untracked-files=all --branch` for a
 * pinned workspace. Never touches folders outside `workspaces`.
 */
export async function gitStatus(workspaces: string[], root: unknown): Promise<GitStatusResult> {
  if (!isPinnedWorkspace(workspaces, root)) {
    return { state: 'unpinned', entries: [] };
  }

  const check = await runGit(['-C', root, 'rev-parse', '--is-inside-work-tree']);
  if (check.enoent) return { state: 'no-git', entries: [] };
  if (check.code !== 0 || check.stdout.trim() !== 'true') {
    return { state: 'not-repo', entries: [] };
  }

  const res = await runGit(['-C', root, 'status', '--porcelain=v2', '-z', '--untracked-files=all', '--branch']);
  if (res.enoent) return { state: 'no-git', entries: [] };
  if (res.code !== 0) {
    return { state: 'error', entries: [], error: res.stderr.trim() || 'Không đọc được trạng thái Git.' };
  }

  const parsed = parsePorcelainV2Output(res.stdout);
  return { state: 'ok', branch: parsed.branch, entries: parsed.entries };
}

const MAX_DIFF_BYTES = 2 * 1024 * 1024;

function insideRoot(realRoot: string, realTarget: string): boolean {
  const r = realRoot.toLowerCase();
  const t = realTarget.toLowerCase();
  return t === r || t.startsWith(r.endsWith(sep) ? r : r + sep);
}

function isBinaryFile(absPath: string): { binary: boolean; size: number } {
  const st = statSync(absPath);
  const size = st.size;
  if (size === 0) return { binary: false, size: 0 };
  const fd = openSync(absPath, 'r');
  try {
    const buf = Buffer.alloc(Math.min(8192, size));
    const n = readSync(fd, buf, 0, buf.length, 0);
    for (let i = 0; i < n; i++) {
      if (buf[i] === 0) return { binary: true, size };
    }
    return { binary: false, size };
  } finally {
    closeSync(fd);
  }
}

/**
 * Computes a read-only unified diff for a file inside a pinned workspace
 * (DEV-02). Rejects traversal, symlinks escaping the workspace, and unpinned roots.
 */
export async function gitDiff(workspaces: string[], root: unknown, req: GitDiffRequest): Promise<GitDiffResult> {
  if (!isPinnedWorkspace(workspaces, root)) {
    return { ok: false, error: 'Thư mục chưa được ghim.' };
  }
  if (!req || typeof req.path !== 'string' || !req.path || !validRel(req.path)) {
    return { ok: false, error: 'Đường dẫn file không hợp lệ.' };
  }
  if (req.origPath !== undefined && (typeof req.origPath !== 'string' || !validRel(req.origPath))) {
    return { ok: false, error: 'Đường dẫn gốc không hợp lệ.' };
  }

  let realRoot: string;
  try {
    realRoot = realpathSync(root);
  } catch {
    return { ok: false, error: 'Không truy cập được thư mục dự án.' };
  }

  const absPath = resolve(realRoot, req.path);
  let size: number | undefined;
  if (existsSync(absPath)) {
    try {
      const realFile = realpathSync(absPath);
      if (!insideRoot(realRoot, realFile)) {
        return { ok: false, error: 'File nằm ngoài phạm vi dự án.' };
      }
      const st = statSync(realFile);
      size = st.size;
    } catch {
      return { ok: false, error: 'Không đọc được thông tin file.' };
    }
  }

  if (req.untracked) {
    if (!existsSync(absPath)) return { ok: false, error: 'File chưa theo dõi không còn tồn tại.' };
    try {
      const probe = isBinaryFile(absPath);
      size = probe.size;
      if (probe.binary) return { ok: true, binary: true, size, raw: '', truncated: false };
    } catch {
      return { ok: false, error: 'Không đọc được file.' };
    }
    const res = await runGit(['-C', root, 'diff', '--no-index', '--no-color', '--unified=3', '--', '/dev/null', req.path]);
    if (res.enoent) return { ok: false, error: 'Không tìm thấy Git trên máy.' };
    if (res.code !== 0 && res.code !== 1) {
      return { ok: false, error: res.stderr.trim() || 'Không tạo được diff.' };
    }
    const bin = /Binary files .+ differ/m.test(res.stdout) || /^GIT binary patch$/m.test(res.stdout);
    if (bin) return { ok: true, binary: true, size, raw: '', truncated: false };
    const truncated = res.stdout.length > MAX_DIFF_BYTES;
    return { ok: true, binary: false, size, raw: truncated ? res.stdout.slice(0, MAX_DIFF_BYTES) : res.stdout, truncated };
  }

  const pathArgs = req.origPath ? [req.origPath, req.path] : [req.path];
  let args: string[];
  if (req.base === 'index') {
    args = ['-C', root, 'diff', '--cached', '--no-color', '--unified=3', '-M', '--', ...pathArgs];
  } else if (req.base === 'working') {
    args = ['-C', root, 'diff', '--no-color', '--unified=3', '-M', '--', req.path];
  } else {
    const headCheck = await runGit(['-C', root, 'rev-parse', '--verify', 'HEAD']);
    if (headCheck.enoent) return { ok: false, error: 'Không tìm thấy Git trên máy.' };
    args = headCheck.code === 0
      ? ['-C', root, 'diff', 'HEAD', '--no-color', '--unified=3', '-M', '--', ...pathArgs]
      : ['-C', root, 'diff', '--cached', '--no-color', '--unified=3', '-M', '--', ...pathArgs];
  }

  const res = await runGit(args);
  if (res.enoent) return { ok: false, error: 'Không tìm thấy Git trên máy.' };
  if (res.code !== 0) {
    return { ok: false, error: res.stderr.trim() || 'Không tạo được diff.' };
  }

  const bin = /Binary files .+ differ/m.test(res.stdout) || /^GIT binary patch$/m.test(res.stdout);
  if (bin) return { ok: true, binary: true, size, raw: '', truncated: false };
  const truncated = res.stdout.length > MAX_DIFF_BYTES;
  return { ok: true, binary: false, size, raw: truncated ? res.stdout.slice(0, MAX_DIFF_BYTES) : res.stdout, truncated };
}
