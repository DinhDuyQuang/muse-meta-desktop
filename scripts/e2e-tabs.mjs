// End-to-end check of projects + tabs + delete, with no model usage and no
// effect on the user's real data:
//  - isolated desktop profile (userData) and isolated Muse data home (XDG_DATA_HOME)
//  - `muse serve --provider echo` (deterministic, no AI call), durable sessions
//    inside the throwaway data home so deletion can be exercised
// Scenario: two projects; send a prompt in project A; open a second tab in
// project B and send; screenshot; delete A's session via the sidebar; screenshot.
// Usage: node scripts/e2e-tabs.mjs <out.png>
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const electron = require('electron');
const out = resolve(process.argv[2] || 'e2e-tabs.png');
const root = mkdtempSync(join(tmpdir(), 'muse-desktop-e2e-'));
const userData = join(root, 'userData');
const dataHome = join(root, 'data');
const wsA = join(root, 'project-alpha');
const wsB = join(root, 'project-beta');
for (const d of [userData, dataHome, wsA, wsB]) mkdirSync(d, { recursive: true });
writeFileSync(
  join(userData, 'desktop-prefs.json'),
  JSON.stringify({ workspaces: [wsA, wsB], expandedProjects: [wsA, wsB], lastProject: wsA, openTabs: [{ kind: 'draft', workspace: wsA }], activeTabIndex: 0, cliDefaultsApplied: true, browserMcpPrompted: true }),
);

// Runs inside the renderer. Drives the real UI like a user would.
const js = `
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await sleep(150); } return null; };
  const type = (text) => {
    const ta = document.querySelector('.composer textarea');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(ta, text);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const send = async (text) => { type(text); await sleep(300); document.querySelector('.composer-bar .btn.primary').click(); };

  // The app opens on the Dashboard; open the restored draft tab first.
  (await until(() => document.querySelector('.tabbar .tab:not(.dash)'))).click();
  await until(() => document.querySelector('.composer textarea'));
  await send('Xin chào từ dự án **alpha**');
  await until(() => [...document.querySelectorAll('.msg.agent')].some((m) => m.textContent.includes('alpha')));

  // "+" on project beta's header -> new draft tab there.
  const groups = [...document.querySelectorAll('.ws-group')];
  groups[1].querySelector('.ws-head .icon-btn').click();
  await sleep(500);
  await send('Xin chào từ dự án **beta**');
  await until(() => [...document.querySelectorAll('.msg.agent')].some((m) => m.textContent.includes('beta')));
  await sleep(1500);

  // (screenshot 1 is taken here by the main process)
  await sleep(4000);

  // Delete alpha's session from the sidebar row menu.
  const alphaRow = await until(() => document.querySelectorAll('.ws-group')[0].querySelector('.session-row'));
  alphaRow.querySelector('.row-menu .dropdown-trigger').click();
  await sleep(300);
  [...document.querySelectorAll('.dropdown-item')].find((b) => b.textContent.includes('Xoá session')).click();
  await sleep(500);
  document.querySelector('.modal .btn.danger').click();
})();`;

const env = {
  ...process.env,
  MUSE_DESKTOP_USER_DATA: userData,
  MUSE_DESKTOP_TEST_ECHO: '1',
  MUSE_DESKTOP_TEST_DATA_HOME: dataHome,
  MUSE_DESKTOP_SCREENSHOT: out,
  MUSE_DESKTOP_SCREENSHOT_SERIES: '16000,32000',
  MUSE_DESKTOP_SCREENSHOT_JS: js,
};
delete env.ELECTRON_RUN_AS_NODE;

spawn(electron, ['.'], { stdio: 'inherit', env }).on('exit', (c) => {
  // Report what is left in the isolated session store, then clean up.
  const sessionsRoot = join(dataHome, 'muse', 'sessions');
  const ids = [];
  const walk = (d, depth) => {
    if (!existsSync(d)) return;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (!e.isDirectory() || e.name.startsWith('.')) continue;
      if (depth === 3) ids.push(e.name);
      else walk(join(d, e.name), depth + 1);
    }
  };
  walk(sessionsRoot, 0);
  writeFileSync(out.replace(/\.png$/i, '') + '-store.txt', `sessions left on disk: ${ids.length}\n${ids.join('\n')}\n`);
  console.log(`exit ${c}; sessions left on disk: ${ids.length}`);
  setTimeout(() => {
    rmSync(root, { recursive: true, force: true });
    process.exit(c ?? 0);
  }, 1500);
});
