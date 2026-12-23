#!/usr/bin/env node
/**
 * Benchmark harness for Muse Code CLI (`muse exec --json`) on a clean copy of
 * `scripts/bench/fixture/` (TOK-01).
 *
 * Usage:
 *   node scripts/bench/run.mjs --echo [--out <dir>]
 *   node scripts/bench/run.mjs --real [--out <dir>]   (uses model/quota!)
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(HERE, 'fixture');
const PROMPTS_PATH = join(HERE, 'prompts.json');

const args = process.argv.slice(2);
const useEcho = args.includes('--echo') || !args.includes('--real');
const outIdx = args.indexOf('--out');
const outDir = outIdx >= 0 && args[outIdx + 1] ? resolve(args[outIdx + 1]) : null;

function resolveCli() {
  if (process.env.MUSE_CLI_PATH) return process.env.MUSE_CLI_PATH;
  return process.platform === 'win32' ? 'muse.cmd' : 'muse';
}

function parseJsonl(raw) {
  let promptTokens = 0;
  let outputTokens = 0;
  let cachedTokens = 0;
  let calls = 0;
  let durationMs = null;
  let terminal = null;
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim();
    if (!t.startsWith('{')) continue;
    let obj;
    try {
      obj = JSON.parse(t);
    } catch {
      continue;
    }
    const method = typeof obj.method === 'string' ? obj.method : typeof obj.type === 'string' ? obj.type : '';
    const params = obj.params && typeof obj.params === 'object' ? obj.params : obj;
    if (method === 'session/tokenUsage' || method === 'tokenUsage' || (params.usage && typeof params.usage === 'object')) {
      calls++;
      const u = params.usage && typeof params.usage === 'object' ? params.usage : {};
      promptTokens += typeof params.promptTokens === 'number' ? params.promptTokens : typeof u.inputTokens === 'number' ? u.inputTokens : 0;
      outputTokens += typeof u.outputTokens === 'number' ? u.outputTokens : 0;
      cachedTokens += typeof u.cachedTokens === 'number' ? u.cachedTokens : typeof u.cacheReadTokens === 'number' ? u.cacheReadTokens : 0;
    }
    if (method === 'turn/completed' || method === 'result' || typeof params.terminal === 'string') {
      if (typeof params.terminal === 'string') terminal = params.terminal;
      if (typeof params.durationMs === 'number') durationMs = params.durationMs;
    }
  }
  return { promptTokens, outputTokens, cachedTokens, calls, durationMs, terminal };
}

function formatMd(report) {
  const lines = [
    `# Báo cáo Benchmark Muse CLI (${report.provider})`,
    '',
    `- **Thời điểm:** ${report.generatedAt}`,
    `- **Phiên bản CLI:** ${report.cliVersion}`,
    '',
    '| Kịch bản | Nhóm | Exit | Calls | Prompt tokens | Output tokens | Cached | Thời gian (ms) | Trạng thái | Test gate |',
    '|---|---|---:|---:|---:|---:|---:|---:|---|---|',
  ];
  for (const c of report.cases) {
    const gate = c.testPass === null ? '—' : c.testPass ? 'PASS' : 'FAIL';
    lines.push(
      `| ${c.id} | ${c.category} | ${c.exitCode ?? '—'} | ${c.calls} | ${c.promptTokens} | ${c.outputTokens} | ${c.cachedTokens} | ${c.durationMs} | ${c.terminal ?? '—'} | ${gate} |`,
    );
  }
  return lines.join('\n') + '\n';
}

const cli = resolveCli();
let cliVersion = 'unknown';
try {
  cliVersion = execFileSync(cli, ['--version'], { encoding: 'utf8', shell: process.platform === 'win32' && cli.endsWith('.cmd') }).trim();
} catch {
  /* keep unknown */
}

const prompts = JSON.parse(readFileSync(PROMPTS_PATH, 'utf8'));
const workRoot = mkdtempSync(join(tmpdir(), 'muse-bench-'));
const cases = [];

try {
  for (const p of prompts) {
    const dir = join(workRoot, p.id);
    cpSync(FIXTURE, dir, { recursive: true });
    const promptFile = join(workRoot, `${p.id}.prompt.txt`);
    writeFileSync(promptFile, p.prompt, 'utf8');

    const execArgs = ['exec', '--json', '--prompt-file', promptFile, '--workspace', dir, '--max-model-steps', '12', '--no-session-log'];
    if (useEcho) execArgs.push('--provider', 'echo');

    const t0 = Date.now();
    const res = spawnSync(cli, execArgs, {
      cwd: dir,
      encoding: 'utf8',
      shell: process.platform === 'win32' && cli.endsWith('.cmd'),
      timeout: 180_000,
    });
    const wallMs = Date.now() - t0;
    const parsed = parseJsonl(res.stdout || '');

    let testPass = null;
    if (p.runTestGate) {
      const gate = spawnSync(process.execPath, ['test.mjs'], { cwd: dir, encoding: 'utf8', timeout: 15_000 });
      testPass = gate.status === 0;
    }

    cases.push({
      id: p.id,
      category: p.category,
      title: p.title,
      exitCode: res.status,
      promptTokens: parsed.promptTokens,
      outputTokens: parsed.outputTokens,
      cachedTokens: parsed.cachedTokens,
      calls: parsed.calls,
      durationMs: parsed.durationMs ?? wallMs,
      terminal: parsed.terminal,
      testPass,
    });
  }
} finally {
  rmSync(workRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

const report = {
  generatedAt: new Date().toISOString(),
  provider: useEcho ? 'echo' : 'real',
  cliVersion,
  cases,
};

const md = formatMd(report);
if (outDir) {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, `bench-${report.provider}.json`), JSON.stringify(report, null, 2) + '\n', 'utf8');
  writeFileSync(join(outDir, `bench-${report.provider}.md`), md, 'utf8');
}
console.log(md);
