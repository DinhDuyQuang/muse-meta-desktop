// End-to-end UI check without any model usage:
//  - isolated userData (real desktop prefs untouched)
//  - `muse serve --provider echo --no-session-log` (deterministic, memory-only)
//  - types a prompt, sends it, screenshots the streamed reply.
// Usage: node scripts/e2e-echo.mjs <out.png>
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const electron = require('electron');
const out = resolve(process.argv[2] || 'e2e.png');
const userData = mkdtempSync(join(tmpdir(), 'muse-desktop-e2e-'));
const project = join(userData, 'project');
mkdirSync(project);
writeFileSync(join(userData, 'desktop-prefs.json'), JSON.stringify({ lastProject: project, recentProjects: [project], cliDefaultsApplied: true, browserMcpPrompted: true }));

const js = `
  (function () {
    // The app opens on the Dashboard; the restored draft tab holds the chat.
    const tab = document.querySelector('.tabbar .tab:not(.dash)');
    if (tab) tab.click();
    setTimeout(() => {
      const ta = document.querySelector('.composer textarea');
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      set.call(ta, 'Xin chào từ bài kiểm tra Desktop **markdown**');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      setTimeout(() => document.querySelector('.composer-bar .btn.primary').click(), 400);
    }, 400);
  })();`;

const env = {
  ...process.env,
  MUSE_DESKTOP_USER_DATA: userData,
  MUSE_DESKTOP_TEST_ECHO: '1',
  MUSE_DESKTOP_SCREENSHOT: out,
  MUSE_DESKTOP_SCREENSHOT_DELAY: '12000',
  MUSE_DESKTOP_SCREENSHOT_JS: js,
};
delete env.ELECTRON_RUN_AS_NODE;
spawn(electron, ['.'], { stdio: 'inherit', env }).on('exit', (c) => {
  console.log(`exit ${c}; screenshot ${out}`);
  // Remove the throwaway profile; the echo host kept sessions in memory only.
  setTimeout(() => {
    rmSync(userData, { recursive: true, force: true });
    process.exit(c ?? 0);
  }, 1500);
});
