// Bundles the Electron main and preload processes with esbuild.
import { build } from 'esbuild';
import { rmSync } from 'node:fs';

rmSync('dist/main', { recursive: true, force: true });
rmSync('dist/preload', { recursive: true, force: true });
rmSync('dist/muse-host', { recursive: true, force: true });

const common = {
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  external: ['electron'],
  sourcemap: false,
  logLevel: 'info',
};

await build({ ...common, entryPoints: ['src/main/index.ts'], outfile: 'dist/main/index.js' });
await build({ ...common, entryPoints: ['src/preload/index.ts'], outfile: 'dist/preload/index.js' });
await build({ ...common, entryPoints: ['packages/muse-host/src/index.ts'], outfile: 'dist/muse-host/index.js' });
await build({ ...common, entryPoints: ['packages/muse-host/src/telegram-mcp.ts'], outfile: 'dist/muse-host/telegram-mcp.js' });
