// Unit checks for pure TypeScript modules (no test framework needed):
// each module is bundled with esbuild in memory and imported via a data: URL.
// Exits non-zero when an assertion fails.
// Usage: node scripts/check-units.mjs
import { build } from 'esbuild';

let failures = 0;
const ok = (cond, msg) => {
  if (!cond) {
    failures++;
    console.log(`FAIL ${msg}`);
  }
};

async function load(entry) {
  const r = await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'silent' });
  return import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));
}

// ---- WCAG contrast -----------------------------------------------------------
const lum = (h) => {
  const n = parseInt(h.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};
const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const themes = await load('src/shared/themes.ts');
const PAIRS = [
  ['fg', 'bg'],
  ['fg', 'surface'],
  ['muted', 'bg'],
  ['muted', 'surface'],
  ['accentFg', 'accent'],
  ['accent', 'bg'],
  ['accent', 'surface'],
  ['green', 'surface'],
  ['yellow', 'surface'],
  ['red', 'surface'],
  ['blue', 'surface'],
];
const fmt = (v) => v.toFixed(2).padStart(5);
console.log('Contrast (WCAG 2.x), Muse themes are enforced at >= 4.5:1');
console.log('theme'.padEnd(22) + PAIRS.map(([a, b]) => `${a}/${b}`.padStart(17)).join(''));
for (const id of themes.THEME_IDS) {
  const p = themes.THEMES[id];
  const enforced = themes.MUSE_THEME_IDS.includes(id);
  const vals = PAIRS.map(([a, b]) => contrast(p[a], p[b]));
  const row = vals.map((v) => (v < 4.5 ? '*' : ' ') + fmt(v)).map((s) => s.padStart(17)).join('');
  console.log((enforced ? id : `${id} (tui)`).padEnd(22) + row);
  if (enforced) PAIRS.forEach(([a, b], i) => ok(vals[i] >= 4.5, `${id}: ${a}/${b} = ${vals[i].toFixed(2)}`));
}

console.log('\nAccents on the Muse light and dark base');
const baseL = themes.THEMES['muse-light'];
const baseD = themes.THEMES['muse-dark'];
for (const a of themes.ACCENTS) {
  const checks = [
    ['light accentFg/accent', contrast(a.light.accentFg, a.light.accent)],
    ['light accent/bg', contrast(a.light.accent, baseL.bg)],
    ['light accent/surface', contrast(a.light.accent, baseL.surface)],
    ['dark accentFg/accent', contrast(a.dark.accentFg, a.dark.accent)],
    ['dark accent/bg', contrast(a.dark.accent, baseD.bg)],
    ['dark accent/surface', contrast(a.dark.accent, baseD.surface)],
  ];
  console.log(a.id.padEnd(10) + checks.map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' · '));
  for (const [k, v] of checks) ok(v >= 4.5, `accent ${a.id}: ${k} = ${v.toFixed(2)}`);
}

// ---- resolveTheme ------------------------------------------------------------
const { resolveTheme, THEME_PAIRS, MUSE_FAMILIES } = themes;
ok(resolveTheme({ theme: 'muse-light', colorMode: 'dark' }).id === 'muse-dark', 'paired theme follows colorMode=dark');
ok(resolveTheme({ theme: 'muse-dark', colorMode: 'light' }).id === 'muse-light', 'paired theme follows colorMode=light');
ok(resolveTheme({ theme: 'muse-sea-light', colorMode: 'system', systemDark: true }).id === 'muse-sea-dark', 'system + dark OS picks the dark variant');
ok(resolveTheme({ theme: 'dracula', colorMode: 'light' }).id === 'dracula', 'unpaired theme ignores colorMode');
ok(resolveTheme({ theme: 'cli', colorMode: 'light', tuiTheme: 'tokyo-night' }).id === 'tokyo-night', 'cli follows tui.theme and ignores colorMode');
ok(resolveTheme({ theme: 'cli', tuiTheme: 'nope' }).id === 'muse-light', 'cli with unknown tui.theme falls back to muse-light');
ok(resolveTheme({ theme: 'muse-light', colorMode: 'light', accent: 'emerald' }).palette.accent === themes.ACCENTS.find((a) => a.id === 'emerald').light.accent, 'accent override (light)');
ok(resolveTheme({ theme: 'muse-light', colorMode: 'dark', accent: 'sky' }).palette.accent === themes.ACCENTS.find((a) => a.id === 'sky').dark.accent, 'accent override (dark)');
ok(MUSE_FAMILIES.length === 7 && MUSE_FAMILIES.every((f) => THEME_PAIRS[f.lightId] === f.darkId && THEME_PAIRS[f.darkId] === f.lightId), 'every Muse family is paired');
ok(themes.TUI_THEME_IDS.length === 24, `24 TUI themes (got ${themes.TUI_THEME_IDS.length})`);

// ---- workflows ---------------------------------------------------------------
const wf = await load('src/renderer/workflows.ts');
const item = (over) => ({ itemId: over.itemId, kind: 'workflow', status: 'inProgress', revision: 1, ...over });
const views = {
  s1: {
    sessionId: 's1',
    mode: 'live',
    order: ['w1', 'a1', 'x'],
    items: {
      w1: item({
        itemId: 'w1',
        workflowRunId: 'run-1',
        entryId: 'feature-pipeline',
        stopAvailable: true,
        children: [
          { childId: 'c1', attempt: 1, status: 'completed' },
          { childId: 'c2', attempt: 1, status: 'succeeded' },
          { childId: 'c3', attempt: 2, status: 'running' },
          { childId: 'c4', attempt: 1, status: 'pending' },
        ],
      }),
      a1: { itemId: 'a1', kind: 'subagent', status: 'inProgress', revision: 1, workflowRunId: 'run-1', subagentId: 'sa1', role: 'reviewer' },
      x: { itemId: 'x', kind: 'agentMessage', status: 'completed', revision: 1, text: 'hi' },
    },
  },
  s2: {
    sessionId: 's2',
    mode: 'read',
    order: ['w2'],
    items: {
      w2: item({
        itemId: 'w2',
        workflowRunId: 'run-2',
        entryId: 'review',
        paused: true,
        children: [
          { childId: 'c1', attempt: 1, status: 'completed', failureKind: 'tool_error' },
          { childId: 'c2', attempt: 1, status: 'skipped' },
          { childId: 'c3', attempt: 1, status: 'pending', terminal: 'completed' },
        ],
      }),
    },
  },
};
const sessions = [{ sessionId: 's1', name: 'Thiết kế lại dashboard', workspaceRoot: 'C:\\p\\a' }];
const runs = wf.collectWorkflows(views, sessions);
ok(runs.length === 2, `two workflow runs (got ${runs.length})`);
const r1 = runs.find((r) => r.workflowRunId === 'run-1');
const r2 = runs.find((r) => r.workflowRunId === 'run-2');
ok(r1 && r1.total === 4 && r1.done === 2 && r1.failed === 0, `run-1 progress 2/4 (got ${r1?.done}/${r1?.total})`);
ok(r1 && r1.current === 2, `run-1 current step index 2 (got ${r1?.current})`);
ok(r1 && r1.subagents.length === 1 && r1.subagents[0].subagentId === 'sa1', 'run-1 groups its subagent');
ok(r1 && r1.sessionTitle === 'Thiết kế lại dashboard' && r1.workspace === 'C:\\p\\a', 'run-1 carries session title and workspace');
ok(r2 && r2.total === 3 && r2.done === 3 && r2.failed === 1, `run-2 progress 3/3 with 1 failed (got ${r2?.done}/${r2?.total}, failed ${r2?.failed})`);
ok(r2 && r2.paused === true && r2.active === true, 'run-2 is paused and still active');
ok(r1 && r1.steps.map((s) => s.state).join(',') === 'done,done,running,todo', `run-1 step states (got ${r1?.steps.map((s) => s.state).join(',')})`);
ok(r2 && r2.steps[0].state === 'failed', 'completed + failureKind counts as failed');
ok(wf.collectWorkflows(views, sessions) === runs, 'memoized on views/sessions identity');
ok(wf.collectWorkflows({ ...views }, sessions) !== runs, 'recomputed when views change');

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nall unit checks passed');
