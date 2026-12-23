import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { groupGitChanges, parsePorcelainV2Output, parsePorcelainV2Z, sessionEditedFiles } from '../../src/shared/git';
import { gitDiff, gitStatus } from '../../src/main/git';
import type { Item } from '../../src/shared/msp/msp';

const temps: string[] = [];
afterEach(() => {
  while (temps.length) {
    const d = temps.pop()!;
    rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

function makeTempRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'muse-git-test-'));
  temps.push(dir);
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir, stdio: 'pipe' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'pipe' });
  execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: dir, stdio: 'pipe' });
  return dir;
}

describe('parsePorcelainV2Z & groupGitChanges', () => {
  it('parses ordinary, spaced, renamed, untracked, unmerged, and MM entries', () => {
    const h = '0'.repeat(40);
    const raw = [
      '# branch.oid ' + h,
      '# branch.head feat/test',
      `1 MM N... 100644 100644 100644 ${h} ${h} src/app main.ts`,
      `1 A. N... 000000 100644 100644 ${h} ${h} docs/Hướng dẫn mới.md`,
      `1 .D N... 100644 100644 000000 ${h} ${h} old.txt`,
      `2 R. N... 100644 100644 100644 ${h} ${h} R100 dir/new name.ts`,
      'dir/old name.ts',
      `u UU N... 100644 100644 100644 100644 ${h} ${h} ${h} merge conflict.ts`,
      '? untracked with spaces.txt',
      '! ignored.log',
      '',
    ].join('\0');

    const { branch, entries } = parsePorcelainV2Output(raw);
    expect(branch).toBe('feat/test');
    expect(entries).toHaveLength(6);

    const mm = entries[0];
    expect(mm.path).toBe('src/app main.ts');
    expect(mm.staged).toBe(true);
    expect(mm.unstaged).toBe(true);
    expect(mm.stagedKind).toBe('modified');
    expect(mm.unstagedKind).toBe('modified');

    const added = entries[1];
    expect(added.path).toBe('docs/Hướng dẫn mới.md');
    expect(added.stagedKind).toBe('added');

    const deleted = entries[2];
    expect(deleted.unstagedKind).toBe('deleted');

    const renamed = entries[3];
    expect(renamed.path).toBe('dir/new name.ts');
    expect(renamed.origPath).toBe('dir/old name.ts');
    expect(renamed.stagedKind).toBe('renamed');

    const conflict = entries[4];
    expect(conflict.conflict).toBe(true);
    expect(conflict.path).toBe('merge conflict.ts');

    const untracked = entries[5];
    expect(untracked.untracked).toBe(true);
    expect(untracked.path).toBe('untracked with spaces.txt');

    const groups = groupGitChanges(entries);
    expect(groups.map((g) => g.label)).toEqual(['Đã stage', 'Xung đột', 'Đã sửa', 'Đã xoá', 'Chưa theo dõi']);
    // MM appears in both Đã stage and Đã sửa
    expect(groups[0].items.map((x) => x.entry.path)).toEqual(['src/app main.ts', 'docs/Hướng dẫn mới.md', 'dir/new name.ts']);
    expect(groups[2].items.map((x) => x.entry.path)).toEqual(['src/app main.ts']);
  });

  it('parsePorcelainV2Z returns empty on empty input', () => {
    expect(parsePorcelainV2Z('')).toEqual([]);
  });
});

describe('sessionEditedFiles', () => {
  it('detects relative and absolute paths from edit/write tool calls only', () => {
    const items: Record<string, Item> = {
      a: {
        kind: 'toolCall',
        itemId: 'a',
        turnId: 't1',
        revision: 1,
        status: 'completed',
        tool: 'edit_file',
        args: JSON.stringify({ filePath: 'E:\\Repo\\MyApp\\src\\index.ts' }),
      },
      b: {
        kind: 'toolCall',
        itemId: 'b',
        turnId: 't1',
        revision: 1,
        status: 'completed',
        tool: 'write_file',
        args: JSON.stringify({ path: './README.md' }),
      },
      c: {
        kind: 'toolCall',
        itemId: 'c',
        turnId: 't1',
        revision: 1,
        status: 'completed',
        tool: 'read_file',
        args: JSON.stringify({ filePath: 'E:\\Repo\\MyApp\\secret.ts' }),
      },
    };
    const edited = sessionEditedFiles(items, 'E:\\Repo\\MyApp');
    expect(edited.has('src/index.ts')).toBe(true);
    expect(edited.has('readme.md')).toBe(true);
    expect(edited.has('secret.ts')).toBe(false);
  });
});

describe('gitStatus integration', () => {
  it('refuses unpinned workspaces and detects non-repo folders', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'muse-nogit-'));
    temps.push(dir);
    expect((await gitStatus([], dir)).state).toBe('unpinned');
    expect((await gitStatus([dir], dir)).state).toBe('not-repo');
  });

  it('reports staged, modified, deleted, renamed, untracked, and spaced files in a real repo', async () => {
    const repo = makeTempRepo();
    mkdirSync(join(repo, 'sub'));
    writeFileSync(join(repo, 'keep.txt'), 'v1\n');
    writeFileSync(join(repo, 'to delete.txt'), 'bye\n');
    writeFileSync(join(repo, 'sub', 'old name.txt'), 'rename me\n');
    execFileSync('git', ['add', '.'], { cwd: repo, stdio: 'pipe' });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: repo, stdio: 'pipe' });

    // Staged add
    writeFileSync(join(repo, 'staged new.txt'), 'new\n');
    execFileSync('git', ['add', 'staged new.txt'], { cwd: repo, stdio: 'pipe' });

    // Staged rename
    renameSync(join(repo, 'sub', 'old name.txt'), join(repo, 'sub', 'new name.txt'));
    execFileSync('git', ['add', '-A', 'sub'], { cwd: repo, stdio: 'pipe' });

    // Unstaged modify
    writeFileSync(join(repo, 'keep.txt'), 'v2\n');

    // Unstaged delete
    unlinkSync(join(repo, 'to delete.txt'));

    // Untracked with space
    writeFileSync(join(repo, 'fresh file.txt'), 'hello\n');

    const res = await gitStatus([repo], repo);
    expect(res.state).toBe('ok');
    expect(res.branch).toBe('main');

    const byPath = new Map(res.entries.map((e) => [e.path, e]));
    expect(byPath.get('staged new.txt')?.stagedKind).toBe('added');
    expect(byPath.get('sub/new name.txt')?.stagedKind).toBe('renamed');
    expect(byPath.get('sub/new name.txt')?.origPath).toBe('sub/old name.txt');
    expect(byPath.get('keep.txt')?.unstagedKind).toBe('modified');
    expect(byPath.get('to delete.txt')?.unstagedKind).toBe('deleted');
    expect(byPath.get('fresh file.txt')?.untracked).toBe(true);
  });
});

describe('gitDiff integration', () => {
  it('computes working, index, HEAD, untracked, rename, and binary diffs and rejects traversal', async () => {
    const repo = makeTempRepo();
    writeFileSync(join(repo, 'code.ts'), 'const a = 1;\nconst b = 2;\n');
    writeFileSync(join(repo, 'old.txt'), 'hello\n');
    execFileSync('git', ['add', '.'], { cwd: repo, stdio: 'pipe' });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: repo, stdio: 'pipe' });

    // Modify and stage partial, then modify working tree further
    writeFileSync(join(repo, 'code.ts'), 'const a = 10;\nconst b = 2;\n');
    execFileSync('git', ['add', 'code.ts'], { cwd: repo, stdio: 'pipe' });
    writeFileSync(join(repo, 'code.ts'), 'const a = 10;\nconst b = 20;\n');

    const working = await gitDiff([repo], repo, { path: 'code.ts', base: 'working' });
    expect(working.ok).toBe(true);
    expect(working.raw).toContain('-const b = 2;');
    expect(working.raw).toContain('+const b = 20;');

    const index = await gitDiff([repo], repo, { path: 'code.ts', base: 'index' });
    expect(index.ok).toBe(true);
    expect(index.raw).toContain('-const a = 1;');
    expect(index.raw).toContain('+const a = 10;');

    const head = await gitDiff([repo], repo, { path: 'code.ts', base: 'head' });
    expect(head.ok).toBe(true);
    expect(head.raw).toContain('+const a = 10;');
    expect(head.raw).toContain('+const b = 20;');

    // Rename
    renameSync(join(repo, 'old.txt'), join(repo, 'new.txt'));
    execFileSync('git', ['add', '-A'], { cwd: repo, stdio: 'pipe' });
    const ren = await gitDiff([repo], repo, { path: 'new.txt', origPath: 'old.txt', base: 'index' });
    expect(ren.ok).toBe(true);

    // Untracked text
    writeFileSync(join(repo, 'untracked.txt'), 'line 1\nline 2\n');
    const untracked = await gitDiff([repo], repo, { path: 'untracked.txt', base: 'working', untracked: true });
    expect(untracked.ok).toBe(true);
    expect(untracked.binary).toBe(false);
    expect(untracked.raw).toContain('+line 1');

    // Untracked binary (contains NUL)
    writeFileSync(join(repo, 'bin.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01, 0x02]));
    const bin = await gitDiff([repo], repo, { path: 'bin.png', base: 'working', untracked: true });
    expect(bin.ok).toBe(true);
    expect(bin.binary).toBe(true);

    // Traversal & unpinned rejected
    const bad = await gitDiff([repo], repo, { path: '../secret.txt', base: 'working' });
    expect(bad.ok).toBe(false);
    const unpinned = await gitDiff([], repo, { path: 'code.ts', base: 'working' });
    expect(unpinned.ok).toBe(false);
  });
});
