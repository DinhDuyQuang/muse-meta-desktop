/**
 * Pure unified-diff parser, side-by-side row builder, and language mapper
 * (DEV-02). No `electron` import so unit tests run in Node.
 */

export type DiffBase = 'working' | 'index' | 'head';
export type DiffLineKind = 'context' | 'add' | 'del' | 'meta';

export interface GitDiffRequest {
  path: string;
  origPath?: string;
  base: DiffBase;
  untracked?: boolean;
}

export interface GitDiffResult {
  ok: boolean;
  binary?: boolean;
  size?: number;
  raw?: string;
  truncated?: boolean;
  error?: string;
}

export interface DiffLineItem {
  kind: DiffLineKind;
  text: string;
  oldLine: number | null;
  newLine: number | null;
}

export interface DiffHunk {
  header: string;
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  lines: DiffLineItem[];
}

export interface ParsedDiff {
  binary: boolean;
  hunks: DiffHunk[];
  additions: number;
  deletions: number;
  oldPath?: string;
  newPath?: string;
  empty: boolean;
}

export interface SideBySideRow {
  left: DiffLineItem | null;
  right: DiffLineItem | null;
}

const HUNK_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/;

export function parseUnifiedDiff(raw: string): ParsedDiff {
  if (!raw || !raw.trim()) {
    return { binary: false, hunks: [], additions: 0, deletions: 0, empty: true };
  }

  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const hunks: DiffHunk[] = [];
  let current: DiffHunk | null = null;
  let oldLine = 0;
  let newLine = 0;
  let additions = 0;
  let deletions = 0;
  let binary = false;
  let oldPath: string | undefined;
  let newPath: string | undefined;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (i === lines.length - 1 && line === '') continue;

    if (!current) {
      if (line.startsWith('Binary files ') && line.endsWith(' differ')) {
        binary = true;
        continue;
      }
      if (line === 'GIT binary patch') {
        binary = true;
        continue;
      }
      if (line.startsWith('--- ')) {
        oldPath = line.slice(4);
        continue;
      }
      if (line.startsWith('+++ ')) {
        newPath = line.slice(4);
        continue;
      }
    }

    const m = HUNK_RE.exec(line);
    if (m) {
      const oldStart = Number(m[1]);
      const oldCount = m[2] !== undefined ? Number(m[2]) : 1;
      const newStart = Number(m[3]);
      const newCount = m[4] !== undefined ? Number(m[4]) : 1;
      current = { header: line, oldStart, oldCount, newStart, newCount, lines: [] };
      hunks.push(current);
      oldLine = oldStart;
      newLine = newStart;
      continue;
    }

    if (!current) {
      if (line.startsWith('Binary files ') && line.endsWith(' differ')) binary = true;
      continue;
    }

    if (line.startsWith('+')) {
      additions++;
      current.lines.push({ kind: 'add', text: line.slice(1), oldLine: null, newLine: newLine++ });
    } else if (line.startsWith('-')) {
      deletions++;
      current.lines.push({ kind: 'del', text: line.slice(1), oldLine: oldLine++, newLine: null });
    } else if (line.startsWith(' ')) {
      current.lines.push({ kind: 'context', text: line.slice(1), oldLine: oldLine++, newLine: newLine++ });
    } else if (line.startsWith('\\')) {
      current.lines.push({ kind: 'meta', text: line, oldLine: null, newLine: null });
    }
  }

  return {
    binary,
    hunks,
    additions,
    deletions,
    oldPath,
    newPath,
    empty: !binary && hunks.length === 0,
  };
}

/** Pairs contiguous deletion and addition blocks into aligned side-by-side rows. */
export function buildSideBySide(hunks: DiffHunk[]): Array<{ header: string; rows: SideBySideRow[] }> {
  return hunks.map((h) => {
    const rows: SideBySideRow[] = [];
    const lines = h.lines;
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (line.kind === 'context') {
        rows.push({ left: line, right: line });
        i++;
        continue;
      }
      if (line.kind === 'meta') {
        rows.push({ left: line, right: null });
        i++;
        continue;
      }
      const dels: DiffLineItem[] = [];
      const adds: DiffLineItem[] = [];
      while (i < lines.length && lines[i].kind === 'del') {
        dels.push(lines[i]);
        i++;
      }
      while (i < lines.length && lines[i].kind === 'add') {
        adds.push(lines[i]);
        i++;
      }
      const max = Math.max(dels.length, adds.length);
      for (let j = 0; j < max; j++) {
        rows.push({ left: dels[j] ?? null, right: adds[j] ?? null });
      }
    }
    return { header: h.header, rows };
  });
}

const EXT_LANG: Record<string, string> = {
  ts: 'typescript',
  tsx: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  json: 'json',
  css: 'css',
  scss: 'scss',
  html: 'xml',
  htm: 'xml',
  xml: 'xml',
  svg: 'xml',
  md: 'markdown',
  py: 'python',
  rs: 'rust',
  go: 'go',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  ps1: 'powershell',
  psm1: 'powershell',
  yml: 'yaml',
  yaml: 'yaml',
  sql: 'sql',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  hpp: 'cpp',
  cc: 'cpp',
  java: 'java',
  rb: 'ruby',
  php: 'php',
  ini: 'ini',
  toml: 'ini',
};

export function langForPath(relPath: string): string | null {
  const name = relPath.split('/').pop() || '';
  if (name === 'Dockerfile' || name.startsWith('Dockerfile.')) return 'dockerfile';
  const dot = name.lastIndexOf('.');
  if (dot < 0) return null;
  const ext = name.slice(dot + 1).toLowerCase();
  return EXT_LANG[ext] ?? null;
}
