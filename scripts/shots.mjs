// Screenshot pass for the redesign, with no model usage and no effect on real data:
//  - one isolated desktop profile per run (MUSE_DESKTOP_USER_DATA), removed afterwards
//  - `muse serve --provider echo --no-session-log` (MUSE_DESKTOP_TEST_ECHO)
//  - cliDefaultsApplied/browserMcpPrompted pre-set so nothing is written to the CLI config
// Every scenario runs in light and dark mode; renderer console output goes to
// <outDir>/<name>-<mode>.log and the summary lists every [renderer:error] line.
// Usage: node scripts/shots.mjs <outDir> [scenario…]
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const electron = require('electron');
const outDir = resolve(process.argv[2] || 'shots');
mkdirSync(outDir, { recursive: true });

const helpers = `
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await sleep(150); } return null; };
  const byText = (sel, text) => [...document.querySelectorAll(sel)].find((e) => e.textContent.trim().includes(text));
  const typeInto = (el, text) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, text);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const openSettings = async (label) => {
    (await until(() => document.querySelector('.profile-card button[aria-label="Cài đặt"]'))).click();
    await sleep(400);
    if (label) (await until(() => byText('.settings-nav-item', label))).click();
  };`;

const wrap = (body) => `(async () => { ${helpers} ${body} })().catch((e) => console.error('scenario failed: ' + e));`;

const SCENARIOS = {
  dashboard: { delay: 9000, js: '' },
  chat: {
    delay: 15000,
    js: wrap(`
      const ta = await until(() => document.querySelector('.quick-start textarea'));
      typeInto(ta, 'Xin chào **Muse**');
      await sleep(300);
      document.querySelector('.quick-start .btn.primary').click();
      await until(() => [...document.querySelectorAll('.msg.agent')].some((m) => m.textContent.includes('Muse')));`),
  },
  'settings-appearance': { delay: 9000, js: wrap(`await openSettings('Giao diện');`) },
  'settings-model': { delay: 9000, js: wrap(`await openSettings('Model');`) },
  'settings-approval': { delay: 9000, js: wrap(`await openSettings('Phê duyệt');`) },
  'settings-skills': { delay: 12000, js: wrap(`await openSettings('Skills');`) },
  'settings-diagnostics': { delay: 9000, js: wrap(`await openSettings('Chẩn đoán');`) },
  profile: { delay: 9000, js: wrap(`(await until(() => document.querySelector('.profile-card .profile-main'))).click();`) },
};

// Light-only checks of the settings search and the light -> dark switch.
const EXTRA = {
  'settings-search': {
    modes: ['light'],
    delay: 9000,
    js: wrap(`
      await openSettings();
      const box = await until(() => document.querySelector('.settings-search input'));
      typeInto(box, 'tối');
      await sleep(300);
      const left = [...document.querySelectorAll('.settings-nav-item')].map((b) => b.textContent.trim());
      console.log('settings search "tối" -> ' + JSON.stringify(left));`),
  },
  // Appearance options applied together: blue theme, green accent, compact, large radius, 130 % text, wide chat.
  'options-mix': {
    modes: ['light', 'dark'],
    delay: 9000,
    seed: { theme: 'muse-sea-light', accent: 'emerald', density: 'compact', radius: 'lg', fontScale: 1.3, chatWidth: 'wide' },
    js: '',
  },
  'appearance-to-dark': {
    modes: ['light'],
    delay: 10000,
    js: wrap(`
      await openSettings('Giao diện');
      (await until(() => byText('.segmented button', 'Tối'))).click();`),
    after: (userData, log) => {
      const f = join(userData, 'userSettings.json');
      const s = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {};
      log.push(`userSettings.json after switch: colorMode=${s.colorMode} theme=${s.theme}`);
    },
  },
};

const names = process.argv.slice(3);
const runs = [];
for (const [name, sc] of Object.entries(SCENARIOS)) if (!names.length || names.includes(name)) for (const mode of ['light', 'dark']) runs.push({ name, mode, ...sc });
for (const [name, sc] of Object.entries(EXTRA)) if (!names.length || names.includes(name)) for (const mode of sc.modes) runs.push({ name, mode, ...sc });

function runOne(r) {
  return new Promise((done) => {
    const userData = mkdtempSync(join(tmpdir(), 'muse-desktop-shots-'));
    const project = join(userData, 'muse-meta-desktop');
    mkdirSync(project);
    writeFileSync(
      join(userData, 'userSettings.json'),
      // reduceMotion: an occluded/background window does not advance CSS transitions, so
      // captures would freeze mid-transition (e.g. the previous nav item still highlighted).
      JSON.stringify({ schema_version: 1, colorMode: r.mode, theme: r.mode === 'dark' ? 'muse-dark' : 'muse-light', displayName: 'Quang', workspaces: [project], reduceMotion: true, ...(r.seed || {}) }, null, 2),
    );
    writeFileSync(
      join(userData, 'state.json'),
      JSON.stringify({
        expandedProjects: [project],
        openTabs: [{ kind: 'draft', workspace: project }],
        activeTabIndex: 0,
        cliDefaultsApplied: true,
        browserMcpPrompted: true,
        // Display cache fixture so the allowance tiles have numbers (shown only when the host reports none).
        lastUsage: {
          window: { usedPercent: 34, resetsAtMs: Date.now() + (2 * 60 + 14) * 60_000, windowDurationMins: 300 },
          weekly: { usedPercent: 42, resetsAtMs: Date.now() + 3 * 86_400_000 },
          tier: 'pro',
          observedAtMs: Date.now() - 120_000,
        },
      }),
    );
    const png = join(outDir, `${r.name}-${r.mode}.png`);
    const logFile = join(outDir, `${r.name}-${r.mode}.log`);
    const env = {
      ...process.env,
      MUSE_DESKTOP_USER_DATA: userData,
      MUSE_DESKTOP_TEST_ECHO: '1',
      MUSE_DESKTOP_DEBUG_CONSOLE: '1',
      MUSE_DESKTOP_SCREENSHOT: png,
      MUSE_DESKTOP_SCREENSHOT_DELAY: String(r.delay),
      ...(r.js ? { MUSE_DESKTOP_SCREENSHOT_JS: r.js } : {}),
    };
    delete env.ELECTRON_RUN_AS_NODE;
    const lines = [];
    const child = spawn(electron, ['.'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', (d) => lines.push(String(d)));
    child.stderr.on('data', (d) => lines.push(String(d)));
    child.on('exit', (code) => {
      const extra = [];
      try {
        r.after?.(userData, extra);
      } catch (e) {
        extra.push(`after-check failed: ${e}`);
      }
      writeFileSync(logFile, lines.join('') + (extra.length ? '\n' + extra.join('\n') + '\n' : ''));
      setTimeout(() => {
        rmSync(userData, { recursive: true, force: true });
        const size = existsSync(png) ? statSync(png).size : 0;
        console.log(`${r.name}-${r.mode}: exit ${code}, ${size} bytes${extra.length ? ' · ' + extra.join(' · ') : ''}`);
        done({ ...r, png, logFile, size });
      }, 1200);
    });
  });
}

const results = [];
for (const r of runs) results.push(await runOne(r));

const errors = [];
for (const r of results) {
  const text = readFileSync(r.logFile, 'utf8');
  for (const line of text.split(/\r?\n/)) if (line.includes('[renderer:error]') || line.includes('[renderer gone]') || line.includes('scenario failed')) errors.push(`${r.name}-${r.mode}: ${line}`);
  for (const line of text.split(/\r?\n/)) if (line.includes('settings search') || line.includes('userSettings.json after')) console.log(`${r.name}-${r.mode}: ${line.replace(/^.*?\] /, '')}`);
}
const missing = results.filter((r) => r.size < 20000);
console.log(`\nsummary: ${results.length} screenshots in ${outDir}`);
console.log(missing.length ? `small or missing PNGs: ${missing.map((r) => r.name + '-' + r.mode).join(', ')}` : 'all PNGs present');
console.log(errors.length ? `renderer errors:\n${errors.join('\n')}` : 'renderer errors: none');
process.exit(errors.length || missing.length ? 1 : 0);
