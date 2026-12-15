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
  const uuid7 = () => {
    const b = crypto.getRandomValues(new Uint8Array(16));
    const ts = Date.now();
    for (let i = 0; i < 6; i++) b[i] = Math.floor(ts / 2 ** (8 * (5 - i))) & 255;
    b[6] = (b[6] & 15) | 112;
    b[8] = (b[8] & 63) | 128;
    const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  };
  const nav = async (label) => (await until(() => byText('.nav-item', label))).click();
  const quick = async (text) => {
    const ta = await until(() => document.querySelector('.quick-start textarea'));
    typeInto(ta, text);
    await sleep(300);
    document.querySelector('.quick-start .btn.primary').click();
  };
  const pickFiles = async (names) => {
    await nav('File Explorer');
    await until(() => document.querySelectorAll('.fx-row').length > 2);
    for (const n of names) [...document.querySelectorAll('.fx-row')].find((r) => r.querySelector('.fx-name')?.textContent === n)?.querySelector('input[type=checkbox]').click();
    await sleep(300);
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
  // ---- Phase B ----
  // The echo provider launches no workflow, so this shows the empty state.
  workflows: { delay: 9000, js: wrap(`await nav('Workflows');`) },
  files: { delay: 11000, js: wrap(`await pickFiles(['src', 'README.md']);`) },
  'files-tagged': {
    delay: 12000,
    js: wrap(`
      await pickFiles(['src', 'README.md']);
      byText('.fx-toolbar .btn.primary', 'Tag vào chat').click();
      const chips = await until(() => document.querySelectorAll('.composer .att.mention').length === 2 && document.querySelectorAll('.composer .att.mention'));
      console.log('CHECK composer chips: ' + JSON.stringify(chips ? [...chips].map((c) => c.textContent.trim()) : null));`),
  },
  'voice-buttons': {
    delay: 15000,
    js: wrap(`
      await quick('Xin chào **Muse**');
      await until(() => [...document.querySelectorAll('.msg.agent')].some((m) => m.textContent.includes('Muse')));
      await sleep(400);
      const speaker = document.querySelector('.msg.agent .msg-actions button[aria-label="Đọc to"]');
      speaker?.focus();
      console.log('CHECK mic button: ' + !!document.querySelector('.composer .icon-btn.mic') + ', speaker button: ' + !!speaker);`),
  },
  'auto-model': {
    delay: 15000,
    seed: { autoModel: { enabled: true } },
    js: wrap(`
      await quick('Sửa lỗi build trong src/main.ts');
      const chip = await until(() => document.querySelector('.auto-chip'));
      console.log('CHECK auto chip: ' + (chip ? chip.textContent.trim() : 'missing') + ' | composer chip: ' + (document.querySelector('.composer .chip.auto')?.textContent.trim() || 'missing'));`),
  },
  'media-preview': {
    delay: 16000,
    js: wrap(`
      await quick('Đã render xong: out/demo.png');
      const img = await until(() => { const i = document.querySelector('.msg.agent .media-preview img'); return i && i.complete && i.naturalWidth > 0 && i; }, 9000);
      if (!img) console.log('CHECK session/read: ' + JSON.stringify((await window.muse.msp.activity()).filter((a) => a.method === 'session/read').map((a) => [a.ok, a.error || ''])));
      console.log('CHECK media preview: ' + (img ? img.naturalWidth + 'x' + img.naturalHeight + ' ' + img.src.slice(0, 40) + '…, button: ' + !!document.querySelector('.media-preview figcaption .btn') : 'missing'));`),
  },
};

// ---- Phase C ----
SCENARIOS['settings-runtime'] = {
  delay: 10000,
  js: wrap(`
    await openSettings('CLI/Runtime');
    await sleep(500);
    const seg = [...document.querySelectorAll('.segmented button')].map((b) => b.textContent.trim() + (b.getAttribute('aria-checked') === 'true' ? '*' : ''));
    console.log('CHECK runtime segmented: ' + JSON.stringify(seg) + ' | tab chip: ' + (document.querySelector('.tabbar-status .status-chip')?.textContent.trim() || 'missing'));`),
};
// Docker runtime selected while the engine is not running: startup error, then the Docker section of Settings.
SCENARIOS['docker-startup'] = {
  delay: 9000,
  seed: { runtime: 'docker' },
  js: wrap(`
    const msg = await until(() => document.querySelector('.startup-card .error-text'));
    console.log('CHECK docker startup error: ' + (msg ? msg.textContent.trim() : 'missing'));`),
};
SCENARIOS['docker-settings'] = {
  delay: 12000,
  seed: { runtime: 'docker' },
  js: wrap(`
    (await until(() => byText('.startup-card .btn', 'Cài đặt Docker'))).click();
    const chip = await until(() => byText('.settings-body .status-chip', 'Docker') || byText('.settings-body .status-chip', 'container'), 12000);
    console.log('CHECK docker status chip: ' + (chip ? chip.textContent.trim() : 'missing') + ' | mount rows: ' + document.querySelectorAll('.settings-body table.table tbody tr').length);`),
};

// Light-only checks of the settings search and the light -> dark switch.
const EXTRA = {
  // Docker runtime end to end (needs the engine and the muse-desktop-cli image; echo provider, no model call):
  // mounts the temp project (recreates container muse-cli), then a quick start whose prompt holds a Windows path.
  'docker-echo': {
    modes: ['light'],
    delay: 60000,
    seed: { runtime: 'docker' },
    js: (project) =>
      wrap(`
      await until(() => document.querySelector('.startup-card .error-text') || document.querySelector('.quick-start textarea'), 20000);
      const m = await window.muse.docker.applyMounts();
      console.log('CHECK applyMounts: ' + JSON.stringify(m));
      const ta = await until(() => document.querySelector('.quick-start textarea'), 40000);
      console.log('CHECK host ready in Docker: ' + !!ta + ' | tab chip: ' + (document.querySelector('.tabbar-status .status-chip')?.textContent.trim() || 'missing'));
      const st = await window.muse.docker.status();
      console.log('CHECK docker status: ' + st.state + ' mounts=' + JSON.stringify(st.mounts));
      const sk = await window.muse.admin.skillsList(${JSON.stringify(project)});
      console.log('CHECK skills list via docker exec: ok=' + sk.ok + ' count=' + sk.skills.length + (sk.error ? ' error=' + sk.error : ''));
      const proj = ${JSON.stringify(project)};
      await quick('Đã render xong: out/demo.png, đọc ' + proj + '\\\\README.md');
      const reply = await until(() => [...document.querySelectorAll('.msg.agent')].find((x) => x.textContent.includes('README')), 15000);
      console.log('CHECK echo reply: ' + (reply ? reply.textContent.trim().slice(0, 300) : 'missing'));
      const act = (await window.muse.msp.activity()).filter((a) => ['session/start', 'turn/start'].includes(a.method));
      console.log('CHECK activity: ' + JSON.stringify(act.map((a) => [a.method, a.ok, a.error || ''])));
      const img = await until(() => { const i = document.querySelector('.msg.agent .media-preview img'); return i && i.complete && i.naturalWidth > 0 && i; }, 8000);
      console.log('CHECK media preview: ' + (img ? img.naturalWidth + 'x' + img.naturalHeight : 'missing'));`),
  },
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
  // media/upload against `muse serve --provider echo` with a fixture .mp4 (not a playable video).
  'video-upload': {
    modes: ['light'],
    delay: 20000,
    // Durable sessions in a throwaway data home (the video store lives in the session folder).
    env: (userData) => ({ MUSE_DESKTOP_TEST_DATA_HOME: join(userData, 'data-home') }),
    js: (project) =>
      wrap(`
      const call = (m, p) => window.muse.msp.call(m, p, { userGesture: true });
      const st = await call('session/start', { commandId: uuid7(), workspaceRoot: ${JSON.stringify(project)} });
      console.log('CHECK session/start: ' + st.ok);
      const sid = st.ok ? st.result.session.sessionId : '';
      const reg = await window.muse.media.registerVideo(${JSON.stringify(project + '\\out\\clip.mp4')});
      console.log('CHECK registerVideo: ' + JSON.stringify(reg));
      const up = await window.muse.media.uploadVideo(reg.token, sid);
      console.log('CHECK media/upload: ' + JSON.stringify(up));
      if (up.ok) {
        const t = await call('turn/start', { commandId: uuid7(), sessionId: sid, input: [{ type: 'text', text: 'Mô tả video' }, { type: 'video', uploadId: up.uploadId, sourcePath: up.sourcePath }] });
        console.log('CHECK turn/start with video part: ' + JSON.stringify(t.ok ? t.result : t.error));
      }
      const act = (await window.muse.msp.activity()).filter((a) => a.method === 'media/upload' || a.method === 'turn/start');
      console.log('CHECK activity: ' + JSON.stringify(act.map((a) => [a.method, a.cls, a.ok, a.error || ''])));
      await openSettings('Chẩn đoán');`),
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
    // Small project tree for File Explorer and media previews.
    for (const d of ['src/components', 'docs', 'out', 'node_modules/pkg']) mkdirSync(join(project, d), { recursive: true });
    writeFileSync(join(project, 'README.md'), '# Demo\n');
    writeFileSync(join(project, 'package.json'), '{ "name": "demo" }\n');
    writeFileSync(join(project, 'src', 'main.ts'), 'export const x = 1;\n');
    writeFileSync(join(project, 'src', 'components', 'App.tsx'), 'export {};\n');
    writeFileSync(join(project, 'docs', 'guide.md'), '# Guide\n');
    if (existsSync('build/icon.png')) writeFileSync(join(project, 'out', 'demo.png'), readFileSync('build/icon.png'));
    // Fixture "video": an ftyp box followed by 1.5 MB of filler (two media/upload chunks).
    writeFileSync(join(project, 'out', 'clip.mp4'), Buffer.concat([Buffer.from('000000206674797069736f6d0000020069736f6d69736f32617663316d703431', 'hex'), Buffer.alloc(1536 * 1024, 7)]));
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
      ...(r.js ? { MUSE_DESKTOP_SCREENSHOT_JS: typeof r.js === 'function' ? r.js(project) : r.js } : {}),
      ...(r.env ? r.env(userData) : {}),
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
  for (const line of text.split(/\r?\n/)) if (line.includes('settings search') || line.includes('userSettings.json after') || line.includes('CHECK ')) console.log(`${r.name}-${r.mode}: ${line.replace(/^.*?\] /, '')}`);
}
const missing = results.filter((r) => r.size < 20000);
console.log(`\nsummary: ${results.length} screenshots in ${outDir}`);
console.log(missing.length ? `small or missing PNGs: ${missing.map((r) => r.name + '-' + r.mode).join(', ')}` : 'all PNGs present');
console.log(errors.length ? `renderer errors:\n${errors.join('\n')}` : 'renderer errors: none');
process.exit(errors.length || missing.length ? 1 : 0);
