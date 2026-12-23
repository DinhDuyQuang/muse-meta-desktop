import type { Item } from './msp/msp';

/**
 * Pure Git porcelain-v2 parser, change grouping, and session-edited file
 * detection (DEV-01). No `electron` import so unit tests run in Node.
 */

export type GitFileKind = 'added' | 'modified' | 'deleted' | 'renamed' | 'copied' | 'untracked' | 'unmerged';

export interface GitChangeEntry {
  path: string;
  origPath?: string;
  xy: string;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
  conflict: boolean;
  stagedKind?: GitFileKind;
  unstagedKind?: GitFileKind;
}

export type GitStatusState = 'ok' | 'not-repo' | 'no-git' | 'unpinned' | 'error';

export interface GitStatusResult {
  state: GitStatusState;
  branch?: string;
  entries: GitChangeEntry[];
  error?: string;
}

export type GitGroupKey = 'staged' | 'unmerged' | 'modified' | 'added' | 'deleted' | 'renamed' | 'untracked';

export interface GitChangeItem {
  entry: GitChangeEntry;
  kind: GitFileKind;
  code: string;
}

export interface GitChangeGroup {
  key: GitGroupKey;
  label: string;
  items: GitChangeItem[];
}

function mapCode(c: string): GitFileKind | undefined {
  switch (c) {
    case 'A':
      return 'added';
    case 'M':
    case 'T':
      return 'modified';
    case 'D':
      return 'deleted';
    case 'R':
      return 'renamed';
    case 'C':
      return 'copied';
    default:
      return undefined;
  }
}

/** Substring after `spaces` single-space separators (preserves spaces inside the path). */
function afterSpaces(line: string, spaces: number): string {
  let pos = 0;
  for (let n = 0; n < spaces; n++) {
    const idx = line.indexOf(' ', pos);
    if (idx < 0) return '';
    pos = idx + 1;
  }
  return line.slice(pos);
}

/** Parses `git status --porcelain=v2 -z --untracked-files=all --branch` (branch header optional). */
export function parsePorcelainV2Output(raw: string): { branch?: string; entries: GitChangeEntry[] } {
  const tokens = raw.split('\0');
  const entries: GitChangeEntry[] = [];
  let branch: string | undefined;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!tok) continue;
    if (tok.startsWith('# ')) {
      if (tok.startsWith('# branch.head ')) {
        const b = tok.slice('# branch.head '.length).trim();
        if (b && b !== '(detached)') branch = b;
      }
      continue;
    }
    if (tok.startsWith('! ')) continue;

    if (tok.startsWith('? ')) {
      const p = tok.slice(2);
      if (p) {
        entries.push({
          path: p,
          xy: '??',
          staged: false,
          unstaged: false,
          untracked: true,
          conflict: false,
          unstagedKind: 'untracked',
        });
      }
      continue;
    }

    if (tok.startsWith('1 ')) {
      const xy = tok.slice(2, 4);
      const p = afterSpaces(tok, 8);
      if (!p) continue;
      const x = xy[0] ?? '.';
      const y = xy[1] ?? '.';
      const stagedKind = mapCode(x);
      const unstagedKind = mapCode(y);
      entries.push({
        path: p,
        xy,
        staged: !!stagedKind,
        unstaged: !!unstagedKind,
        untracked: false,
        conflict: false,
        stagedKind,
        unstagedKind,
      });
      continue;
    }

    if (tok.startsWith('2 ')) {
      const xy = tok.slice(2, 4);
      const p = afterSpaces(tok, 9);
      const origPath = tokens[++i] || '';
      if (!p) continue;
      const x = xy[0] ?? '.';
      const y = xy[1] ?? '.';
      const stagedKind = mapCode(x);
      const unstagedKind = mapCode(y);
      entries.push({
        path: p,
        origPath: origPath || undefined,
        xy,
        staged: !!stagedKind,
        unstaged: !!unstagedKind,
        untracked: false,
        conflict: false,
        stagedKind,
        unstagedKind,
      });
      continue;
    }

    if (tok.startsWith('u ')) {
      const xy = tok.slice(2, 4);
      const p = afterSpaces(tok, 10);
      if (!p) continue;
      entries.push({
        path: p,
        xy,
        staged: false,
        unstaged: false,
        untracked: false,
        conflict: true,
        unstagedKind: 'unmerged',
      });
    }
  }

  return { branch, entries };
}

export function parsePorcelainV2Z(raw: string): GitChangeEntry[] {
  return parsePorcelainV2Output(raw).entries;
}

const GROUP_META: Array<{ key: GitGroupKey; label: string }> = [
  { key: 'staged', label: 'Đã stage' },
  { key: 'unmerged', label: 'Xung đột' },
  { key: 'modified', label: 'Đã sửa' },
  { key: 'added', label: 'Thêm mới' },
  { key: 'deleted', label: 'Đã xoá' },
  { key: 'renamed', label: 'Đổi tên' },
  { key: 'untracked', label: 'Chưa theo dõi' },
];

export function kindCode(kind: GitFileKind): string {
  switch (kind) {
    case 'added':
      return 'A';
    case 'modified':
      return 'M';
    case 'deleted':
      return 'D';
    case 'renamed':
      return 'R';
    case 'copied':
      return 'C';
    case 'untracked':
      return '?';
    case 'unmerged':
      return 'U';
  }
}

export function groupGitChanges(entries: GitChangeEntry[]): GitChangeGroup[] {
  const buckets: Record<GitGroupKey, GitChangeItem[]> = {
    staged: [],
    unmerged: [],
    modified: [],
    added: [],
    deleted: [],
    renamed: [],
    untracked: [],
  };

  for (const e of entries) {
    if (e.conflict) {
      buckets.unmerged.push({ entry: e, kind: 'unmerged', code: 'U' });
      continue;
    }
    if (e.untracked) {
      buckets.untracked.push({ entry: e, kind: 'untracked', code: '?' });
      continue;
    }
    if (e.staged && e.stagedKind) {
      buckets.staged.push({ entry: e, kind: e.stagedKind, code: kindCode(e.stagedKind) });
    }
    if (e.unstaged && e.unstagedKind) {
      const k = e.unstagedKind;
      const target: GitGroupKey = k === 'copied' ? 'added' : k;
      buckets[target].push({ entry: e, kind: k, code: kindCode(k) });
    }
  }

  return GROUP_META.filter((g) => buckets[g.key].length > 0).map((g) => ({
    key: g.key,
    label: g.label,
    items: buckets[g.key],
  }));
}

const EDIT_TOOL_RE = /(write|edit|patch|replace|create|delete|remove|rename|move|touch|save|insert|append|mkdir)/i;
const PATH_KEYS = ['filePath', 'file_path', 'path', 'targetFile', 'target_file', 'destination', 'newPath', 'new_path'];

function toRelLower(rawPath: string, workspaceRoot: string): string | null {
  const clean = rawPath.trim().replace(/^["']|["']$/g, '').replace(/\\/g, '/');
  if (!clean) return null;
  const root = workspaceRoot.replace(/\\/g, '/').replace(/\/+$/, '');
  if (/^[A-Za-z]:\//.test(clean) || clean.startsWith('/')) {
    const lowClean = clean.toLowerCase();
    const lowRoot = root.toLowerCase();
    if (!lowRoot) return null;
    if (lowClean === lowRoot) return null;
    if (lowClean.startsWith(lowRoot + '/')) return lowClean.slice(lowRoot.length + 1);
    return null;
  }
  return clean.replace(/^\.\//, '').replace(/\/+$/, '').toLowerCase();
}

/**
 * Workspace-relative lowercase paths touched by write/edit tool calls in the
 * active session view, so the Changes tab can highlight "Session này".
 */
export function sessionEditedFiles(items: Record<string, Item>, workspaceRoot: string): Set<string> {
  const out = new Set<string>();
  for (const item of Object.values(items)) {
    if (item.kind !== 'toolCall') continue;
    const tool = item.tool || '';
    const argsText = item.args || '';
    if (!EDIT_TOOL_RE.test(tool)) continue;
    // Try JSON args first
    let matched = false;
    try {
      const parsed = JSON.parse(argsText) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        for (const k of PATH_KEYS) {
          const val = parsed[k];
          if (typeof val === 'string') {
            const rel = toRelLower(val, workspaceRoot);
            if (rel) {
              out.add(rel);
              matched = true;
            }
          }
        }
      }
    } catch {
      /* fallback regex below */
    }
    if (!matched && argsText) {
      const re = /"(?:filePath|file_path|path|targetFile|target_file|destination|newPath|new_path)"\s*:\s*"([^"]+)"/g;
      for (const m of argsText.matchAll(re)) {
        const rel = toRelLower(m[1], workspaceRoot);
        if (rel) out.add(rel);
      }
    }
  }
  return out;
}
