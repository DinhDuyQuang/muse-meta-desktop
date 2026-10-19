// Screenshot after running a small UI script in an ISOLATED desktop profile
// against the real CLI host. Intended for read-only checks (clicking a session
// uses session/read, opening settings uses settings/read).
// Usage: node scripts/shot-js.mjs <out.png> "<js>" [delayMs]
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const electron = require('electron');
const userData = mkdtempSync(join(tmpdir(), 'muse-desktop-shot-'));
const env = {
  ...process.env,
  MUSE_DESKTOP_USER_DATA: userData,
  MUSE_DESKTOP_SCREENSHOT: resolve(process.argv[2]),
  MUSE_DESKTOP_SCREENSHOT_JS: process.argv[3],
  MUSE_DESKTOP_SCREENSHOT_DELAY: process.argv[4] || '12000',
};
delete env.ELECTRON_RUN_AS_NODE;
spawn(electron, ['.'], { stdio: 'inherit', env }).on('exit', (c) => {
  setTimeout(() => {
    rmSync(userData, { recursive: true, force: true });
    process.exit(c ?? 0);
  }, 1500);
});
