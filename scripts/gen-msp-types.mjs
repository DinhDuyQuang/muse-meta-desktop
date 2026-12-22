// Regenerates src/shared/msp/msp.d.ts from the INSTALLED Muse Code CLI.
// `muse schema generate-ts` is offline and exact for that binary, so the
// desktop types always follow the CLI rather than a hand-written copy.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = process.env.MUSE_INSTALL_DIR || join(process.env.LOCALAPPDATA || '', 'Programs', 'muse');
const versionFile = join(dir, '.muse-version');
if (!existsSync(versionFile)) {
  console.error(`Muse Code CLI not found in ${dir}`);
  process.exit(1);
}
const version = readFileSync(versionFile, 'utf8').trim();
const bin = join(dir, `muse-bin-${version}.exe`);
const out = mkdtempSync(join(tmpdir(), 'msp-'));
try {
  execFileSync(bin, ['schema', 'generate-ts', '--experimental', '--out', out], { stdio: 'inherit' });
  // The header names the CLI build the file came from (read by scripts/msp-diff.mjs).
  const header = `// Muse CLI: ${version} (muse schema generate-ts --experimental, via npm run gen:msp)\n`;
  writeFileSync('src/shared/msp/msp.d.ts', header + readFileSync(join(out, 'msp.d.ts'), 'utf8'));
  console.log(`src/shared/msp/msp.d.ts regenerated from muse ${version} (experimental surface)`);
} finally {
  rmSync(out, { recursive: true, force: true });
}
