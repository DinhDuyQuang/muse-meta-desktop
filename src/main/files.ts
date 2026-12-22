import { execFile } from 'node:child_process';
import { readdirSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, join, resolve, sep } from 'node:path';
import type { DirEntry, DirListing, FileSearch } from '../shared/ipc';
import { detectProjectIcon, type ProjectIcon } from '../shared/project-icon';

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

// ---------------------------------------------------------------------------
// Search (file name / path) across the whole project
// ---------------------------------------------------------------------------

export const MAX_INDEX = 60_000;
export const MAX_RESULTS = 200;
const INDEX_TTL = 20_000;
const index = new Map<string, { at: number; files: string[]; capped: boolean }>();

/** Every file path (relative, `/`-separated) of the project, honoring .gitignore when it is a git repo. */
async function projectFiles(root: string, realRoot: string, force: boolean): Promise<{ files: string[]; capped: boolean }> {
  const key = norm(root);
  const hit = index.get(key);
  if (hit && !force && Date.now() - hit.at < INDEX_TTL) return hit;
  let files: string[] = [];
  let capped = false;
  if (await isRepo(root)) {
    // Tracked + untracked-but-not-ignored, the same set `git status` considers.
    const r = await run(['-C', root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard']);
    if (r.code === 0) files = [...new Set(r.stdout.split('\0').filter(Boolean))].filter((p) => !p.split('/').some((s) => ALWAYS_SKIP.has(s)));
  }
  if (!files.length) {
    // Not a repo (or git missing): bounded walk, links that leave the project skipped.
    const walk = (dir: string, rel: string, depth: number) => {
      if (files.length >= MAX_INDEX || depth > 24) return;
      let ents;
      try {
        ents = readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const d of ents) {
        if (files.length >= MAX_INDEX) {
          capped = true;
          return;
        }
        if (ALWAYS_SKIP.has(d.name)) continue;
        const full = join(dir, d.name);
        const r2 = rel ? `${rel}/${d.name}` : d.name;
        if (d.isSymbolicLink()) {
          try {
            if (!inside(realRoot, realpathSync(full))) continue;
          } catch {
            continue;
          }
        }
        if (d.isDirectory()) walk(full, r2, depth + 1);
        else files.push(r2);
      }
    };
    walk(realRoot, '', 0);
  }
  if (files.length > MAX_INDEX) {
    files = files.slice(0, MAX_INDEX);
    capped = true;
  }
  const out = { at: Date.now(), files, capped };
  index.set(key, out);
  return out;
}

/**
 * Ranks project paths against a query. Each whitespace-separated term must
 * occur in the path (case-insensitive, `\` treated as `/`); a single term
 * with no substring hit falls back to an in-order character match. Folders
 * (derived from the file paths) are included, so `src/main` finds the folder.
 */
export function rankPaths(files: string[], query: string, limit = MAX_RESULTS): { results: DirEntry[]; total: number } {
  const terms = query.toLowerCase().replace(/\\/g, '/').split(/\s+/).filter(Boolean);
  if (!terms.length) return { results: [], total: 0 };
  const dirs = new Set<string>();
  for (const f of files) {
    let i = f.lastIndexOf('/');
    while (i > 0) {
      const d = f.slice(0, i);
      if (dirs.has(d)) break;
      dirs.add(d);
      i = d.lastIndexOf('/');
    }
  }
  const all: Array<{ rel: string; dir: boolean }> = [...[...dirs].map((rel) => ({ rel, dir: true })), ...files.map((rel) => ({ rel, dir: false }))];
  const score = (rel: string): number => {
    const p = rel.toLowerCase();
    const base = p.slice(p.lastIndexOf('/') + 1);
    let s = 0;
    for (const t of terms) {
      const at = p.indexOf(t.replace(/\/+$/, ''));
      if (at < 0) return -1;
      if (base === t) s += 100;
      else if (base.startsWith(t)) s += 60;
      else if (base.includes(t)) s += 35;
      else s += 10;
    }
    return s - p.length / 200;
  };
  let hits = all.map((e) => ({ ...e, s: score(e.rel) })).filter((e) => e.s >= 0);
  if (!hits.length && terms.length === 1) {
    const t = terms[0];
    const fuzzy = (p: string) => {
      let j = 0;
      for (let i = 0; i < p.length && j < t.length; i++) if (p[i] === t[j]) j++;
      return j === t.length;
    };
    hits = all.filter((e) => fuzzy(e.rel.toLowerCase())).map((e) => ({ ...e, s: 1 - e.rel.length / 200 }));
  }
  hits.sort((a, b) => b.s - a.s || a.rel.length - b.rel.length || a.rel.localeCompare(b.rel));
  const results = hits.slice(0, limit).map((e) => ({ name: e.rel.slice(e.rel.lastIndexOf('/') + 1), rel: e.rel, dir: e.dir }));
  return { results, total: hits.length };
}

export async function searchFiles(root: string, query: string, pinned: string[], force = false): Promise<FileSearch> {
  const bad = (error: string): FileSearch => ({ ok: false, results: [], total: 0, error });
  if (typeof root !== 'string' || !root || typeof query !== 'string') return bad('Tham số không hợp lệ.');
  if (!isAbsolute(root) || !pinned.some((p) => typeof p === 'string' && p && norm(p) === norm(root))) return bad('Thư mục này không phải dự án đã ghim.');
  let realRoot: string;
  try {
    realRoot = realpathSync(root);
  } catch {
    return bad('Không tìm thấy thư mục.');
  }
  const q = query.slice(0, 200);
  const { files, capped } = await projectFiles(root, realRoot, force);
  const { results, total } = rankPaths(files, q);
  return { ok: true, results, total, ...(capped ? { capped } : {}) };
}

/** At most this many top-level names are read to guess a project's icon. */
export const MAX_ICON_NAMES = 1000;

/**
 * Icon of a pinned project from its top-level names (src/shared/project-icon.ts).
 * Only a pinned root is read, one level, names only; anything else is `folder`.
 */
export function projectIcon(root: string, pinned: string[]): ProjectIcon {
  if (typeof root !== 'string' || !root || !isAbsolute(root) || !pinned.some((p) => typeof p === 'string' && p && norm(p) === norm(root))) return 'folder';
  try {
    return detectProjectIcon(readdirSync(root).slice(0, MAX_ICON_NAMES));
  } catch {
    return 'folder';
  }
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
