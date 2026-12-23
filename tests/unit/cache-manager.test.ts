import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CacheManager, scopeIdFor } from '../../src/main/cache-manager';

const temps: string[] = [];
afterEach(() => {
  while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('CacheManager', () => {
  it('builds deterministic summaries outside project, detects stale changes, and clears per scope', () => {
    const root = mkdtempSync(join(tmpdir(), 'muse-cache-test-'));
    temps.push(root);
    const cacheDir = join(root, 'cache');
    const generalDir = join(root, 'general');
    const projA = join(root, 'projA');
    const projB = join(root, 'projB');
    mkdirSync(generalDir, { recursive: true });
    mkdirSync(projA, { recursive: true });
    mkdirSync(projB, { recursive: true });

    execFileSync('git', ['init'], { cwd: projA, stdio: 'pipe' });
    writeFileSync(join(projA, 'package.json'), JSON.stringify({ name: 'proj-a', version: '1.0.0' }));
    writeFileSync(join(projA, 'README.md'), '# Project A');
    execFileSync('git', ['add', '.'], { cwd: projA, stdio: 'pipe' });
    execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-m', 'init'], { cwd: projA, stdio: 'pipe' });

    writeFileSync(join(projB, 'package.json'), JSON.stringify({ name: 'proj-b', version: '2.0.0' }));

    const mgr = new CacheManager(cacheDir);
    const rA = mgr.buildDeterministicSummary(projA, 'projA', generalDir);
    const rB = mgr.buildDeterministicSummary(projB, 'projB', generalDir);
    expect(rA.ok).toBe(true);
    expect(rB.ok).toBe(true);
    expect(rA.summary?.manifest?.name).toBe('proj-a');

    // Never writes anything inside the project
    const st = execFileSync('git', ['status', '--porcelain'], { cwd: projA, encoding: 'utf8' });
    expect(st.trim()).toBe('');

    // Stale detection when README changes
    let scopes = mgr.listScopes([projA, projB], generalDir);
    expect(scopes.find((s) => s.label === 'projA')?.stale).toBe(false);
    writeFileSync(join(projA, 'README.md'), '# Project A updated');
    scopes = mgr.listScopes([projA, projB], generalDir);
    expect(scopes.find((s) => s.label === 'projA')?.stale).toBe(true);

    // Clearing projA leaves projB intact
    const idA = scopeIdFor(projA, generalDir);
    const idB = scopeIdFor(projB, generalDir);
    expect(mgr.clearScope(idA).ok).toBe(true);
    scopes = mgr.listScopes([projA, projB], generalDir);
    expect(scopes.find((s) => s.scopeId === idA)?.files).toBe(0);
    expect(scopes.find((s) => s.scopeId === idB)?.files).toBe(1);

    // Rejects invalid scopeId
    expect(mgr.clearScope('../escape').ok).toBe(false);
  });
});
