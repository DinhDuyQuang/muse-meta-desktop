// Launches the built app, captures the window after a delay, then quits.
// Usage: node scripts/screenshot.mjs <out.png> [delayMs]
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
// Optional 3rd arg: path to a packaged exe (e.g. release\win-unpacked\MuseDesktop.exe)
const exe = process.argv[4] ? resolve(process.argv[4]) : null;
const electron = exe || require('electron');
const out = resolve(process.argv[2] || 'screenshot.png');
const delay = process.argv[3] || '9000';
const env = { ...process.env, MUSE_DESKTOP_SCREENSHOT: out, MUSE_DESKTOP_SCREENSHOT_DELAY: delay };
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(electron, exe ? [] : ['.'], { stdio: 'inherit', env });
child.on('exit', (code) => {
  console.log(`electron exited ${code}; screenshot: ${out}`);
  process.exit(code ?? 0);
});
