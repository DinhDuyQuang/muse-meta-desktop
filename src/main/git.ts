import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { parsePorcelainV2Output, type GitStatusResult } from '../shared/git';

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
