import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listDir, rankPaths } from '../../src/main/files';

describe('rankPaths (File Explorer search)', () => {
  const files = ['src/main/index.ts', 'src/main/files.ts', 'src/renderer/components/FileExplorer.tsx', 'docs/index.md', 'README.md'];

  it('ranks name hits only', () => {
    const r = rankPaths(files, 'index');
    expect(r.total).toBe(2);
    expect(r.results.every((e) => e.name.startsWith('index'))).toBe(true);
  });

  it('requires every term to match', () => {
    const r = rankPaths(files, 'main index');
    expect(r.total).toBe(1);
    expect(r.results[0]?.rel).toBe('src/main/index.ts');
  });

  it('makes folders searchable', () => {
    expect(rankPaths(files, 'src/main').results.some((e) => e.dir && e.rel === 'src/main')).toBe(true);
  });

  it('treats a backslash like a slash', () => {
    expect(rankPaths(files, 'src\\renderer').results.some((e) => e.rel === 'src/renderer')).toBe(true);
  });

  it('falls back to in-order matching', () => {
    expect(rankPaths(files, 'flexp').results[0]?.rel).toBe('src/renderer/components/FileExplorer.tsx');
  });

  it('returns nothing for an empty query', () => {
    expect(rankPaths(files, '   ').total).toBe(0);
  });
});

describe('listDir (File Explorer listing)', () => {
  let base = '';
  let proj = '';
  let other = '';

  beforeAll(() => {
    base = mkdtempSync(join(tmpdir(), 'muse-files-check-'));
    proj = join(base, 'proj');
    other = join(base, 'other');
    mkdirSync(join(proj, 'src', 'nested'), { recursive: true });
    mkdirSync(join(proj, 'node_modules', 'pkg'), { recursive: true });
    mkdirSync(join(proj, '.git'), { recursive: true });
    mkdirSync(other);
    writeFileSync(join(proj, 'README.md'), '# hi');
    writeFileSync(join(proj, 'src', 'a.ts'), 'export {}');
    writeFileSync(join(proj, 'src', 'nested', 'b.ts'), 'export {}');
    writeFileSync(join(other, 'secret.txt'), 'x');
    symlinkSync(other, join(proj, 'link-out'), 'junction');
    symlinkSync(join(proj, 'src'), join(proj, 'link-in'), 'junction');
  });

  afterAll(() => {
    if (base) rmSync(base, { recursive: true, force: true });
  });

  it('lists the top level: folders first, node_modules/.git and outside junctions hidden', async () => {
    const top = await listDir(proj, '', [proj]);
    expect(top.ok, top.error).toBe(true);
    const names = top.entries.map((e) => e.name);
    expect(names).toContain('src');
    expect(names).toContain('README.md');
    expect(names).not.toContain('node_modules');
    expect(names).not.toContain('.git');
    expect(names).not.toContain('link-out');
    expect(top.entries.find((e) => e.name === 'link-in')?.dir).toBe(true);
    expect(top.entries[0].dir).toBe(true);
    expect(top.entries[top.entries.length - 1].dir).toBe(false);
  });

  it('lists nested folders with rel paths and sizes', async () => {
    const src = await listDir(proj, 'src', [proj]);
    expect(src.ok).toBe(true);
    expect(src.entries.some((e) => e.rel === 'src/a.ts' && !e.dir && e.size === 9)).toBe(true);
    expect(src.entries.some((e) => e.rel === 'src/nested' && e.dir)).toBe(true);
  });

  it.each([
    ['..', '../other'],
    ['nested ..', 'src/../..'],
    ['backslash rel', 'src\\nested'],
    ['junction target outside the project', 'link-out'],
  ])('rejects %s', async (_label, rel) => {
    expect((await listDir(proj, rel, [proj])).ok).toBe(false);
  });

  it('rejects an absolute rel', async () => {
    expect((await listDir(proj, other, [proj])).ok).toBe(false);
  });

  it('rejects an unpinned root', async () => {
    expect((await listDir(other, '', [proj])).ok).toBe(false);
  });

  it('matches the pinned root with a trailing slash (and case-insensitively on Windows)', async () => {
    const query = process.platform === 'win32' ? proj.toUpperCase() + '\\' : proj + '/';
    expect((await listDir(query, '', [proj])).ok).toBe(true);
  });

  let git = true;
  try {
    execFileSync('git', ['--version'], { stdio: 'ignore' });
  } catch {
    git = false;
  }

  it.skipIf(!git)('respects .gitignore', async () => {
    const repo = join(base, 'repo');
    mkdirSync(join(repo, 'dist'), { recursive: true });
    writeFileSync(join(repo, '.gitignore'), 'dist/\n*.log\n');
    writeFileSync(join(repo, 'dist', 'x.js'), '');
    writeFileSync(join(repo, 'a.log'), '');
    writeFileSync(join(repo, 'b.txt'), '');
    execFileSync('git', ['init', '-q'], { cwd: repo, stdio: 'ignore' });
    const g = await listDir(repo, '', [repo]);
    expect(g.entries.map((e) => e.name).sort()).toEqual(['.gitignore', 'b.txt']);
  });
});
