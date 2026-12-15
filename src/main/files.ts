import { execFile } from 'node:child_process';
import { readdirSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, join, resolve, sep } from 'node:path';
import type { DirEntry, DirListing } from '../shared/ipc';

/**
 * File Explorer listing for a pinned project folder. No `electron` import, so
 * scripts/check-units.mjs can test it.
 *
 * Rules: the root must be one of the pinned workspaces; `rel` is a relative,
 * `/`-separated path without `..`; the real path (symlinks and junctions
 * resolved) must stay inside the real root. `.git` and `node_modules` are
 * always hidden; inside a git work tree, paths `git check-ignore` reports are
 * hidden too.
 */

export const MAX_ENTRIES = 2000;
const ALWAYS_SKIP = new Set(['.git', 'node_modules']);

const norm = (p: string) => resolve(p).replace(/[\\/]+$/, '').toLowerCase();

function inside(realRoot: string, real: string): boolean {
  const r = realRoot.toLowerCase();
  const p = real.toLowerCase();
  return p === r || p.startsWith(r.endsWith(sep) ? r : r + sep);
}

/** `rel` checks: relative, `/`-separated, no `..`, no drive or backslash. */
export function validRel(rel: string): boolean {
  if (rel === '') return true;
  if (isAbsolute(rel) || rel.startsWith('/') || rel.includes('\\') || rel.includes(':') || rel.includes('\0')) return false;
  return rel.split('/').every((seg) => seg !== '..' && seg !== '.' && seg !== '');
}

const gitRepo = new Map<string, { at: number; repo: boolean }>();

function run(args: string[], input?: string): Promise<{ code: number | null; stdout: string }> {
  return new Promise((done) => {
    const child = execFile('git', args, { windowsHide: true, timeout: 8000, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => {
      const code = err ? (typeof (err as { code?: unknown }).code === 'number' ? ((err as { code: number }).code) : null) : 0;
      done({ code, stdout: String(stdout ?? '') });
    });
    child.on('error', () => undefined);
    if (input !== undefined) {
      child.stdin?.on('error', () => undefined);
      child.stdin?.end(input);
    }
  });
}

async function isRepo(root: string): Promise<boolean> {
  const hit = gitRepo.get(root);
  if (hit && Date.now() - hit.at < 60_000) return hit.repo;
  const r = await run(['-C', root, 'rev-parse', '--is-inside-work-tree']);
  const repo = r.code === 0 && r.stdout.trim() === 'true';
  gitRepo.set(root, { at: Date.now(), repo });
  return repo;
}

/** Paths (relative to root) git ignores; empty when git is missing or the folder is not a repo. */
async function ignored(root: string, rels: string[]): Promise<Set<string>> {
  if (!rels.length || !(await isRepo(root))) return new Set();
  // Paths travel through stdin (NUL-separated), never through the command line.
  const r = await run(['-C', root, 'check-ignore', '--stdin', '-z'], rels.join('\0') + '\0');
  // Exit 1 = nothing ignored; anything else but 0 = git could not answer.
  if (r.code !== 0) return new Set();
  return new Set(r.stdout.split('\0').filter(Boolean).map((p) => p.replace(/\\/g, '/').replace(/\/$/, '')));
}

export async function listDir(root: string, rel: string, pinned: string[]): Promise<DirListing> {
  const bad = (error: string): DirListing => ({ ok: false, entries: [], error });
  if (typeof root !== 'string' || !root || typeof rel !== 'string') return bad('Tham số không hợp lệ.');
  if (!isAbsolute(root) || !pinned.some((p) => typeof p === 'string' && p && norm(p) === norm(root))) return bad('Thư mục này không phải dự án đã ghim.');
  if (!validRel(rel)) return bad('Đường dẫn không hợp lệ.');
  let realRoot: string;
  let real: string;
  try {
    realRoot = realpathSync(root);
    real = realpathSync(rel ? join(root, ...rel.split('/')) : root);
  } catch {
    return bad('Không tìm thấy thư mục.');
  }
  if (!inside(realRoot, real)) return bad('Đường dẫn nằm ngoài dự án.');

  let dirents;
  try {
    dirents = readdirSync(real, { withFileTypes: true });
  } catch (e) {
    return bad(`Không đọc được thư mục: ${e instanceof Error ? e.message : String(e)}`);
  }
  const entries: DirEntry[] = [];
  for (const d of dirents) {
    if (ALWAYS_SKIP.has(d.name)) continue;
    const full = join(real, d.name);
    let dir = d.isDirectory();
    let size: number | undefined;
    try {
      if (d.isSymbolicLink()) {
        // Links and junctions are shown only when their target stays inside the project.
        const target = realpathSync(full);
        if (!inside(realRoot, target)) continue;
        dir = statSync(target).isDirectory();
      }
      if (!dir) size = statSync(full).size;
    } catch {
      continue;
    }
    if (!dir && !d.isFile() && !d.isSymbolicLink()) continue;
    entries.push({ name: d.name, rel: rel ? `${rel}/${d.name}` : d.name, dir, size });
  }

  const hidden = await ignored(root, entries.map((e) => e.rel));
  const shown = hidden.size ? entries.filter((e) => !hidden.has(e.rel)) : entries;
  shown.sort((a, b) => (a.dir !== b.dir ? (a.dir ? -1 : 1) : a.name.localeCompare(b.name, 'vi', { numeric: true, sensitivity: 'base' })));
  const truncated = shown.length > MAX_ENTRIES;
  return { ok: true, entries: truncated ? shown.slice(0, MAX_ENTRIES) : shown, ...(truncated ? { truncated } : {}) };
}
