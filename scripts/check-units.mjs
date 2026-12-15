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

// ---- settings/writeMany: `model` needs `provider` (muse 1.4.28) -------------
{
  const { withProvider } = await load('src/shared/cli-settings.ts');
  const a = withProvider([{ keyPath: 'model', value: 'muse-spark-1.3' }, { keyPath: 'reasoning_effort', value: 'medium' }], 'meta');
  ok(a[0].keyPath === 'provider' && a[0].value === 'meta' && a.length === 3, 'withProvider adds provider before model');
  ok(withProvider([{ keyPath: 'reasoning_effort', value: 'low' }], 'meta').length === 1, 'withProvider leaves edits without model alone');
  ok(withProvider([{ keyPath: 'provider', value: 'x' }, { keyPath: 'model', value: 'm' }], 'meta').length === 2, 'withProvider keeps an explicit provider');
  ok(withProvider([{ keyPath: 'model', value: 'm' }], null)[0].value === 'meta', 'withProvider falls back to meta');
}

// ---- File Explorer search ranking ----------------------------------------
{
  const { rankPaths } = await load('src/main/files.ts');
  const files = ['src/main/index.ts', 'src/main/files.ts', 'src/renderer/components/FileExplorer.tsx', 'docs/index.md', 'README.md'];
  const r1 = rankPaths(files, 'index');
  ok(r1.total === 2 && r1.results.every((e) => e.name.startsWith('index')), 'rankPaths: name hits only');
  const r2 = rankPaths(files, 'main index');
  ok(r2.results[0]?.rel === 'src/main/index.ts' && r2.total === 1, 'rankPaths: every term must match');
  const r3 = rankPaths(files, 'src/main');
  ok(r3.results.some((e) => e.dir && e.rel === 'src/main'), 'rankPaths: folders are searchable');
  const r4 = rankPaths(files, 'src\\renderer');
  ok(r4.results.some((e) => e.rel === 'src/renderer'), 'rankPaths: backslash works like slash');
  const r5 = rankPaths(files, 'flexp');
  ok(r5.results[0]?.rel === 'src/renderer/components/FileExplorer.tsx', 'rankPaths: in-order fallback');
  ok(rankPaths(files, '   ').total === 0, 'rankPaths: empty query');
}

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

// Workflows screen filters and current attempts.
ok(wf.filterRuns(runs, 'all').length === 2, 'filter all');
ok(wf.filterRuns(runs, 'running').map((r) => r.workflowRunId).join() === 'run-1', 'filter running excludes the paused run');
ok(wf.filterRuns(runs, 'paused').map((r) => r.workflowRunId).join() === 'run-2', 'filter paused');
ok(wf.filterRuns(runs, 'done').length === 0, 'filter done (both runs still active)');
ok(wf.filterRuns([{ ...r1, active: false, status: 'completed' }], 'done').length === 1, 'filter done keeps finished runs');
const att = wf.currentAttempts([{ childId: 'a', attempt: 1 }, { childId: 'a', attempt: 2 }, { childId: 'b', attempt: 1 }]);
ok(att.get('a') === 2 && att.get('b') === 1, 'current attempt is the highest per child');
const lone = wf.standaloneSubagents({ s3: { sessionId: 's3', order: ['q', 'r'], items: { q: { itemId: 'q', kind: 'subagent', status: 'completed', revision: 1, role: 'explorer' }, r: { itemId: 'r', kind: 'subagent', status: 'inProgress', revision: 1, workflowRunId: 'run-9' } } } }, []);
ok(lone.length === 1 && lone[0].role === 'explorer', 'standalone subagents skip workflow children');

// ---- File Explorer listing (src/main/files.ts) ---------------------------------
{
  const { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { execFileSync } = await import('node:child_process');
  const files = await load('src/main/files.ts');
  const base = mkdtempSync(join(tmpdir(), 'muse-files-check-'));
  try {
    const proj = join(base, 'proj');
    const other = join(base, 'other');
    mkdirSync(join(proj, 'src', 'nested'), { recursive: true });
    mkdirSync(join(proj, 'node_modules', 'pkg'), { recursive: true });
    mkdirSync(join(proj, '.git'), { recursive: true });
    mkdirSync(other);
    writeFileSync(join(proj, 'README.md'), '# hi');
    writeFileSync(join(proj, 'src', 'a.ts'), 'export {}');
    writeFileSync(join(proj, 'src', 'nested', 'b.ts'), 'export {}');
    writeFileSync(join(other, 'secret.txt'), 'x');
    symlinkSync(other, join(proj, 'link-out'), 'junction');
    symlinkSync(join(proj, 'src'), join(proj, 'link-in'), 'junction');
    const pinned = [proj];
    const top = await files.listDir(proj, '', pinned);
    const names = top.entries.map((e) => e.name);
    ok(top.ok, `listing works (${top.error || ''})`);
    ok(names.includes('src') && names.includes('README.md'), `top entries (got ${names.join(',')})`);
    ok(!names.includes('node_modules') && !names.includes('.git'), 'node_modules and .git hidden');
    ok(!names.includes('link-out'), 'junction to outside the project is hidden');
    ok(top.entries.find((e) => e.name === 'link-in')?.dir === true, 'junction inside the project is listed as a folder');
    ok(top.entries[0].dir && !top.entries[top.entries.length - 1].dir, 'folders first');
    const src = await files.listDir(proj, 'src', pinned);
    ok(src.ok && src.entries.some((e) => e.rel === 'src/a.ts' && !e.dir && e.size === 9) && src.entries.some((e) => e.rel === 'src/nested' && e.dir), 'nested listing with rel paths and sizes');
    ok(!(await files.listDir(proj, '../other', pinned)).ok, '.. rejected');
    ok(!(await files.listDir(proj, 'src/../..', pinned)).ok, 'nested .. rejected');
    ok(!(await files.listDir(proj, other, pinned)).ok, 'absolute rel rejected');
    ok(!(await files.listDir(proj, 'src\\nested', pinned)).ok, 'backslash rel rejected');
    ok(!(await files.listDir(proj, 'link-out', pinned)).ok, 'junction target outside the project rejected');
    ok(!(await files.listDir(other, '', pinned)).ok, 'unpinned root rejected');
    ok((await files.listDir(proj.toUpperCase() + '\\', '', pinned)).ok, 'pinned root matches case-insensitively with a trailing slash');

    // .gitignore (only when git is installed)
    let git = true;
    try {
      execFileSync('git', ['--version'], { stdio: 'ignore' });
    } catch {
      git = false;
    }
    if (git) {
      const repo = join(base, 'repo');
      mkdirSync(join(repo, 'dist'), { recursive: true });
      writeFileSync(join(repo, '.gitignore'), 'dist/\n*.log\n');
      writeFileSync(join(repo, 'dist', 'x.js'), '');
      writeFileSync(join(repo, 'a.log'), '');
      writeFileSync(join(repo, 'b.txt'), '');
      execFileSync('git', ['init', '-q'], { cwd: repo, stdio: 'ignore' });
      const g = await files.listDir(repo, '', [repo]);
      const gn = g.entries.map((e) => e.name).sort().join(',');
      ok(gn === '.gitignore,b.txt', `.gitignore respected (got ${gn})`);
    } else console.log('git not found: .gitignore check skipped');
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

// ---- media path candidates (src/renderer/media-paths.ts) -----------------------
{
  const { extractMediaPaths: x } = await load('src/renderer/media-paths.ts');
  const eq = (got, want, msg) => ok(JSON.stringify(got) === JSON.stringify(want), `${msg} (got ${JSON.stringify(got)})`);
  eq(x('Đã lưu ảnh vào out/demo.png.'), ['out/demo.png'], 'relative path with a trailing dot');
  eq(x('File: E:\\proj\\render\\clip.mp4 và `assets/logo.webp`'), ['E:\\proj\\render\\clip.mp4', 'assets/logo.webp'], 'absolute Windows path and backticked relative path');
  eq(x('C:/Users/q/a.GIF xong'), ['C:/Users/q/a.GIF'], 'forward-slash absolute path, upper-case extension');
  eq(x('xem https://example.com/a.png hoặc http://x.io/v.mp4'), [], 'URLs are not files');
  eq(x('![ảnh](./img/a.jpg) và ./img/a.jpg'), ['./img/a.jpg'], 'markdown image, duplicates removed');
  eq(x('render.mov, frame_01.jpeg'), ['render.mov', 'frame_01.jpeg'], 'bare file names');
  eq(x('notes.txt, main.ts, archive.zip'), [], 'non-media files ignored');
  eq(x('a.png b.png c.png d.png e.png f.png g.png').length, 6, 'at most 6 candidates');
  eq(x('{"path":"out\\\\shot.webp","to":"E:\\\\p\\\\a.mov"}'), ['E:\\p\\a.mov', 'out\\shot.webp'], 'JSON-escaped paths are unescaped');
}

// ---- auto model (src/renderer/auto-model.ts, src/shared/auto-model.ts) --------
{
  const am = await load('src/renderer/auto-model.ts');
  const sh = await load('src/shared/auto-model.ts');
  const base = { text: '', images: 0, videos: 0, mentions: 0, fromVoice: false };
  const c = (o) => am.classify({ ...base, ...o });
  ok(c({ text: 'Xin chào, hôm nay thế nào?' }) === 'text', 'short question -> text');
  ok(c({ text: 'Xin lỗi, cảm ơn bạn' }) === 'text', '"xin lỗi" is not code');
  ok(c({ text: 'Sửa lỗi build giúp tôi' }) === 'code', 'Vietnamese bug fix -> code');
  ok(c({ text: 'refactor the parser' }) === 'code', 'coding keyword -> code');
  ok(c({ text: 'xem file store.ts' }) === 'code', 'file name -> code');
  ok(c({ text: '```js\nx()\n```' }) === 'code', 'code fence -> code');
  ok(c({ text: 'TypeError: x is undefined' }) === 'code', 'stack trace -> code');
  ok(c({ text: 'a'.repeat(401) }) === 'code', 'long request -> code');
  ok(c({ text: 'tóm tắt', mentions: 1 }) === 'code', 'file mentions -> code');
  ok(c({ text: 'đây là gì?', images: 1 }) === 'image', 'image attached -> image');
  ok(c({ text: 'mô tả', images: 1, videos: 1 }) === 'video', 'video wins over image');
  ok(c({ text: 'sửa lỗi', fromVoice: true }) === 'voice', 'voice wins over code words');
  const rules = sh.defaultAutoModel().rules;
  const catalog = {
    models: [
      { modelId: 'muse-wonder-1.0', variants: ['low', 'medium', 'high'] },
      { modelId: 'muse-spark-1.3', variants: { unknown: true } },
    ],
  };
  const fb = { model: 'muse-spark-1.3', effort: 'medium' };
  const p1 = am.pick('code', rules, catalog, fb);
  ok(p1.modelId === 'muse-wonder-1.0' && p1.effort === 'high' && !p1.fallback, `code -> wonder/high (got ${p1.modelId}/${p1.effort})`);
  const p2 = am.pick('text', rules, catalog, fb);
  ok(p2.modelId === 'muse-spark-1.3' && p2.effort === 'medium', 'text -> spark/medium (non-array variants tolerated)');
  const p3 = am.pick('image', { ...rules, image: { model: 'gone-model', effort: 'high' } }, catalog, fb);
  ok(p3.modelId === 'muse-spark-1.3' && p3.effort === 'medium' && p3.fallback, 'missing model falls back to the Desktop default');
  const p4 = am.pick('image', { ...rules, image: { model: 'gone-model', effort: 'high' } }, { models: [{ modelId: 'echo' }] }, fb);
  ok(p4.modelId === null && p4.fallback, 'no usable model -> keep the session model');
  const p5 = am.pick('code', { ...rules, code: { model: 'muse-wonder-1.0', effort: 'ultra' } }, catalog, fb);
  ok(p5.effort === 'medium', 'effort outside the model variants is clamped');
  const p6 = am.pick('video', rules, null, fb);
  ok(p6.modelId === 'muse-wonder-1.0', 'no catalog yet: rule used as is');
  const s1 = sh.sanitizeAutoModel({ enabled: true, rules: { code: { model: 'x-1', effort: 'bogus' }, junk: { model: 'y', effort: 'low' } } });
  ok(s1.enabled === true && s1.rules.code.model === 'x-1' && s1.rules.code.effort === 'high' && !('junk' in s1.rules) && s1.rules.voice.model === 'muse-spark-1.3', 'sanitize: unknown kinds dropped, invalid effort and missing kinds from defaults');
  ok(sh.sanitizeAutoModel('nope').enabled === false && Object.keys(sh.sanitizeAutoModel(null).rules).length === 5, 'sanitize: non-object -> defaults');
}

// ---- Docker path mapping (src/shared/path-map.ts) -------------------------------
{
  const pm = await load('src/shared/path-map.ts');
  const eq = (got, want, msg) => ok(JSON.stringify(got) === JSON.stringify(want), `${msg} (got ${JSON.stringify(got)})`);
  const A = 'E:\\CaNhan\\Projects\\A';
  const S = 'D:\\My Projects\\Dự án 1';
  const roots = [A, S];
  eq(pm.toContainer(A), '/host/e/CaNhan/Projects/A', 'toContainer');
  eq(pm.toHost('/host/e/CaNhan/Projects/A'), A, 'toHost');
  eq(pm.toHost(pm.toContainer(S)), S, 'round trip with spaces and Vietnamese');
  eq(pm.toContainer('E:\\'), '/host/e', 'drive root');
  eq(pm.toContainer('E:/x/y/'), '/host/e/x/y', 'forward slashes, trailing slash');
  eq(pm.toContainer('\\\\server\\share\\x'), null, 'UNC path not mapped');
  eq(pm.toContainer('relative\\x'), null, 'relative path not mapped');
  eq(pm.toHost('/home/muse/.config'), null, 'non-/host path not mapped back');
  ok(pm.isMounted('e:\\canhan\\projects\\a\\src', roots), 'isMounted: case-insensitive child');
  ok(!pm.isMounted('E:\\CaNhan\\Projects\\AB', roots), 'isMounted: sibling with the same prefix is not mounted');
  eq(pm.topLevelRoots(['E:\\a', 'E:\\a\\b', 'e:\\A\\', 'C:\\c', '\\\\srv\\x']), ['E:\\a', 'C:\\c'], 'topLevelRoots dedupes and drops nested/UNC');
  eq(
    pm.mapOutboundText(`đọc ${A}\\src\\main.ts và "${S}\\docs\\a b.md", bỏ qua C:\\Windows\\x.txt và ${A}B\\x`, roots),
    `đọc /host/e/CaNhan/Projects/A/src/main.ts và "/host/d/My Projects/Dự án 1/docs/a b.md", bỏ qua C:\\Windows\\x.txt và ${A}B\\x`,
    'mapOutboundText: mounted roots mapped, others unchanged',
  );
  eq(pm.mapOutboundText('e:/canhan/projects/a/x.ts', roots), '/host/e/CaNhan/Projects/A/x.ts', 'mapOutboundText: other case and slash style');
  eq(pm.mapInboundText('Đã sửa /host/e/CaNhan/Projects/A/src/a.ts, xem /host/e/CaNhan/Projects/AB/x', roots), `Đã sửa ${A}\\src\\a.ts, xem /host/e/CaNhan/Projects/AB/x`, 'mapInboundText');
  const inbound = { session: { sessionId: 's', workspaceRoot: '/host/e/CaNhan/Projects/A', path: '/home/muse/.local/share/muse/sessions/x' }, items: [{ text: 'ảnh ở /host/d/My Projects/Dự án 1/out/demo.png' }], n: 3, keep: { a: 'x' } };
  const mappedIn = pm.mapInboundValue(inbound, roots);
  eq(mappedIn.session.workspaceRoot, A, 'mapInboundValue: workspaceRoot');
  eq(mappedIn.items[0].text, `ảnh ở ${S}\\out\\demo.png`, 'mapInboundValue: nested text');
  eq(mappedIn.session.path, inbound.session.path, 'mapInboundValue: container-only path unchanged');
  ok(mappedIn.keep === inbound.keep && mappedIn.n === 3, 'mapInboundValue: unchanged subtrees keep identity');
  ok(pm.mapInboundValue(inbound, []) === inbound, 'mapInboundValue: no roots -> same object');
  const out = pm.mapOutboundParams(
    'turn/start',
    { sessionId: 's', workspaceRoots: [A], input: [{ type: 'text', text: `@src/a.ts xem ${A}\\README.md` }, { type: 'image', mediaType: 'image/png', base64Data: 'E:\\notapath' }, { type: 'video', uploadId: 'u', sourcePath: 'C:\\v.mp4' }] },
    roots,
  );
  eq(out.params?.workspaceRoots, ['/host/e/CaNhan/Projects/A'], 'mapOutboundParams: workspaceRoots');
  eq(out.params?.input[0].text, '@src/a.ts xem /host/e/CaNhan/Projects/A/README.md', 'mapOutboundParams: text part (relative @mention untouched)');
  eq(out.params?.input[1].base64Data, 'E:\\notapath', 'mapOutboundParams: base64 payload not scanned');
  ok(out.params && !('sourcePath' in out.params.input[2]) && out.params.input[2].uploadId === 'u', 'mapOutboundParams: video sourcePath dropped');
  eq(pm.mapOutboundParams('session/start', { commandId: 'c', workspaceRoot: 'F:\\other' }, roots), { unmounted: 'F:\\other' }, 'mapOutboundParams: unmounted workspace reported');
  eq(pm.mapOutboundParams('session/start', { workspaceRoot: `${A}\\sub` }, roots).params, { workspaceRoot: '/host/e/CaNhan/Projects/A/sub' }, 'mapOutboundParams: workspace inside a mounted root');
  const y = pm.composeOverrideYaml([A, `${A}\\nested`, "E:\\it's", '\\\\srv\\x'], 'muse-cli');
  ok(y.includes(`source: '${A}'`) && y.includes(`target: '/host/e/CaNhan/Projects/A'`) && !y.includes('nested') && y.includes(`source: 'E:\\it''s'`) && !y.includes('srv'), `composeOverrideYaml (got ${y})`);
  ok(y.includes("container_name: 'muse-cli'"), 'composeOverrideYaml: container name');
  ok(pm.isCmdSafe(pm.toContainer(S)) && pm.isCmdSafe("/host/e/it's [x] {y} a+b,c=d @#~"), 'isCmdSafe: spaces, Vietnamese and harmless punctuation allowed');
  for (const bad of ['E:\\Projects\\R&D', 'E:\\a|b', 'E:\\a<b', 'E:\\a>b', 'E:\\a^b', 'E:\\a(b)', 'E:\\a!b', 'E:\\a"b', 'E:\\a%PATH%', 'E:\\a\nb']) {
    ok(!pm.isCmdSafe(pm.toContainer(bad) ?? bad), `isCmdSafe rejects ${JSON.stringify(bad)}`);
  }
}

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nall unit checks passed');
