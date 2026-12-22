import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// TEMP-01: every temp file goes through src/main/temp-manager.ts.
const ROOT = resolve(__dirname, '../..');
const SRC = join(ROOT, 'src');
const ALLOWED = 'src/main/temp-manager.ts';
const FORBIDDEN: Array<[string, RegExp]> = [
  ['tmpdir(', /\btmpdir\s*\(/],
  ['mkdtemp', /\bmkdtemp/],
  ["'/tmp literal", /['"`]\/tmp\b/],
];

function files(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if (/\.(ts|tsx)$/.test(name) && !name.endsWith('.d.ts')) out.push(p);
  }
  return out;
}

describe('temp invariant', () => {
  it('no source file outside temp-manager.ts calls tmpdir(), mkdtemp or names /tmp', () => {
    const hits: string[] = [];
    for (const f of files(SRC)) {
      const rel = relative(ROOT, f).split('\\').join('/');
      if (rel === ALLOWED) continue;
      readFileSync(f, 'utf8')
        .split(/\r?\n/)
        .forEach((line, i) => {
          for (const [what, re] of FORBIDDEN) if (re.test(line)) hits.push(`${rel}:${i + 1}: ${what}`);
        });
    }
    expect(hits).toEqual([]);
  });

  it('the scan sees the source tree', () => {
    expect(files(SRC).length).toBeGreaterThan(20);
  });
});
