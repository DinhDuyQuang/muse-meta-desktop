import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { measure } from './storage';
import type { CacheScopeRow, ProjectSummary } from '../shared/cache';

/**
 * Scoped project & general-chat cache manager (CACHE-01, Task 33).
 * Stores deterministic project summaries strictly inside `<data>/cache/<scopeId>/`
 * and never writes anything into any project folder. No `electron` import.
 */

const SCOPE_ID_RE = /^[a-z0-9]{1,32}$/;
const SKIP_DIRS = new Set(['.git', 'node_modules', '.venv', 'dist', 'build', 'target']);
const MANIFEST_NAMES = ['package.json', 'pyproject.toml', 'Cargo.toml', 'go.mod'];

export function scopeIdFor(root: string, generalDir: string): string {
  const norm = (p: string) => resolve(p).replace(/[\\/]+$/, '').toLowerCase();
  if (!root || (generalDir && norm(root) === norm(generalDir))) return 'general';
  return createHash('sha256').update(norm(root)).digest('hex').slice(0, 16);
}

function computeInputs(root: string): {
  tree: string[];
  manifest: Record<string, unknown> | null;
  readmeExcerpt: string;
  inputHash: string;
} {
  let tree: string[] = [];
  if (existsSync(root)) {
    try {
      tree = readdirSync(root, { withFileTypes: true })
        .filter((d) => !SKIP_DIRS.has(d.name))
        .map((d) => (d.isDirectory() ? `${d.name}/` : d.name))
        .sort((a, b) => a.localeCompare(b))
        .slice(0, 80);
    } catch {
      tree = [];
    }
  }

  let manifest: Record<string, unknown> | null = null;
  let manifestRaw = '';
  for (const name of MANIFEST_NAMES) {
    const p = join(root, name);
    if (!existsSync(p)) continue;
    try {
      const raw = readFileSync(p, 'utf8').slice(0, 4000);
      manifestRaw = `${name}:${raw}`;
      if (name === 'package.json') {
        const j = JSON.parse(raw) as Record<string, unknown>;
        manifest = { file: name, name: j.name, version: j.version, scripts: j.scripts ? Object.keys(j.scripts as object) : [] };
      } else {
        manifest = { file: name, preview: raw.slice(0, 500) };
      }
      break;
    } catch {
      /* try next */
    }
  }

  let readmeExcerpt = '';
  for (const name of ['README.md', 'readme.md', 'README.txt']) {
    const p = join(root, name);
    if (!existsSync(p)) continue;
    try {
      readmeExcerpt = readFileSync(p, 'utf8').slice(0, 1500);
      break;
    } catch {
      /* ignore */
    }
  }

  const inputHash = createHash('sha256')
    .update(JSON.stringify({ tree, manifestRaw, readmeExcerpt }))
    .digest('hex')
    .slice(0, 24);

  return { tree, manifest, readmeExcerpt, inputHash };
}

export class CacheManager {
  constructor(private readonly cacheDir: string) {}

  private scopeDir(scopeId: string): string | null {
    if (!SCOPE_ID_RE.test(scopeId)) return null;
    return join(this.cacheDir, scopeId);
  }

  private readSummary(scopeId: string): ProjectSummary | null {
    const dir = this.scopeDir(scopeId);
    if (!dir) return null;
    const file = join(dir, 'summary.json');
    if (!existsSync(file)) return null;
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8')) as ProjectSummary;
      return parsed && typeof parsed.inputHash === 'string' ? parsed : null;
    } catch {
      return null;
    }
  }

  buildDeterministicSummary(
    root: string,
    label: string,
    generalDir: string,
    now = new Date().toISOString(),
  ): { ok: boolean; summary?: ProjectSummary; error?: string } {
    if (!root || !existsSync(root)) return { ok: false, error: 'Thư mục dự án không tồn tại.' };
    const scopeId = scopeIdFor(root, generalDir);
    const dir = this.scopeDir(scopeId);
    if (!dir) return { ok: false, error: 'Mã phạm vi cache không hợp lệ.' };

    const inputs = computeInputs(root);
    const summary: ProjectSummary = {
      scopeId,
      root,
      label,
      inputHash: inputs.inputHash,
      generatedAt: now,
      kind: 'deterministic',
      tree: inputs.tree,
      manifest: inputs.manifest,
      readmeExcerpt: inputs.readmeExcerpt,
    };

    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
      return { ok: true, summary };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }

  listScopes(workspaces: readonly string[], generalDir: string): CacheScopeRow[] {
    const targets: Array<{ root: string; label: string }> = [];
    if (generalDir) targets.push({ root: generalDir, label: 'Chat chung' });
    for (const w of workspaces) targets.push({ root: w, label: basename(w) || w });

    return targets.map((t) => {
      const scopeId = scopeIdFor(t.root, generalDir);
      const dir = this.scopeDir(scopeId)!;
      const tally = existsSync(dir) ? measure(dir) : { bytes: 0, files: 0 };
      const summary = this.readSummary(scopeId);
      let stale = false;
      if (summary && existsSync(t.root)) {
        stale = computeInputs(t.root).inputHash !== summary.inputHash;
      }
      return {
        scopeId,
        label: t.label,
        root: t.root,
        bytes: tally.bytes,
        files: tally.files,
        summary,
        stale,
      };
    });
  }

  clearScope(scopeId: unknown): { ok: boolean; error?: string } {
    if (typeof scopeId !== 'string' || !SCOPE_ID_RE.test(scopeId)) {
      return { ok: false, error: 'Mã phạm vi cache không hợp lệ.' };
    }
    const dir = this.scopeDir(scopeId)!;
    if (!existsSync(dir)) return { ok: true };
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
}
