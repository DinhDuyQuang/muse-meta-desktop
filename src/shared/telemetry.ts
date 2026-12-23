/**
 * Pure token telemetry aggregation, `muse exec --json` JSONL parser, and
 * benchmark report formatter (TOK-01). No `electron` import so unit tests and
 * `scripts/bench/run.mjs` can share or mirror this logic.
 */

export interface TurnTelemetryRow {
  id: string;
  sessionId: string;
  turnId: string;
  modelId: string | null;
  promptTokens: number;
  outputTokens: number;
  cachedTokens: number;
  reasoningTokens: number;
  calls: number;
  retries: number;
  durationMs: number | null;
  ttftMs: number | null;
  terminal: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TelemetrySummary {
  turns: number;
  calls: number;
  retries: number;
  promptTokens: number;
  outputTokens: number;
  cachedTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  avgDurationMs: number | null;
  avgTtftMs: number | null;
  failedTurns: number;
}

export interface TelemetrySnapshot {
  summary: TelemetrySummary;
  recent: TurnTelemetryRow[];
}

export interface BenchPromptSpec {
  id: string;
  category: 'chat' | 'code' | 'debug' | 'media';
  title: string;
  prompt: string;
  runTestGate?: boolean;
}

export interface BenchCaseResult {
  id: string;
  category: string;
  title: string;
  exitCode: number | null;
  promptTokens: number;
  outputTokens: number;
  cachedTokens: number;
  calls: number;
  durationMs: number;
  terminal: string | null;
  testPass: boolean | null;
}

export interface BenchReport {
  generatedAt: string;
  provider: 'echo' | 'real';
  cliVersion: string;
  cases: BenchCaseResult[];
}

export function aggregateTelemetry(rows: readonly TurnTelemetryRow[]): TelemetrySummary {
  let calls = 0;
  let retries = 0;
  let promptTokens = 0;
  let outputTokens = 0;
  let cachedTokens = 0;
  let reasoningTokens = 0;
  let durSum = 0;
  let durCount = 0;
  let ttftSum = 0;
  let ttftCount = 0;
  let failedTurns = 0;

  for (const r of rows) {
    calls += r.calls;
    retries += r.retries;
    promptTokens += r.promptTokens;
    outputTokens += r.outputTokens;
    cachedTokens += r.cachedTokens;
    reasoningTokens += r.reasoningTokens;
    if (typeof r.durationMs === 'number' && Number.isFinite(r.durationMs)) {
      durSum += r.durationMs;
      durCount++;
    }
    if (typeof r.ttftMs === 'number' && Number.isFinite(r.ttftMs)) {
      ttftSum += r.ttftMs;
      ttftCount++;
    }
    if (r.terminal && r.terminal !== 'completed' && r.terminal !== 'succeeded') {
      failedTurns++;
    }
  }

  return {
    turns: rows.length,
    calls,
    retries,
    promptTokens,
    outputTokens,
    cachedTokens,
    reasoningTokens,
    totalTokens: promptTokens + outputTokens,
    avgDurationMs: durCount > 0 ? Math.round(durSum / durCount) : null,
    avgTtftMs: ttftCount > 0 ? Math.round(ttftSum / ttftCount) : null,
    failedTurns,
  };
}

export interface ParsedExecJsonl {
  promptTokens: number;
  outputTokens: number;
  cachedTokens: number;
  calls: number;
  durationMs: number | null;
  terminal: string | null;
  text: string;
}

/** Parses line-by-line JSONL output of `muse exec --json`, ignoring non-JSON lines. */
export function parseExecJsonl(raw: string): ParsedExecJsonl {
  let promptTokens = 0;
  let outputTokens = 0;
  let cachedTokens = 0;
  let calls = 0;
  let durationMs: number | null = null;
  let terminal: string | null = null;
  const textParts: string[] = [];

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{')) continue;
    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      continue;
    }
    if (!obj || typeof obj !== 'object') continue;

    const method = typeof obj.method === 'string' ? obj.method : typeof obj.type === 'string' ? obj.type : '';
    const params = (obj.params && typeof obj.params === 'object' ? obj.params : obj) as Record<string, unknown>;

    if (method === 'session/tokenUsage' || method === 'tokenUsage' || (params.usage && typeof params.usage === 'object')) {
      calls++;
      const usage = (params.usage && typeof params.usage === 'object' ? params.usage : {}) as Record<string, unknown>;
      const pt = typeof params.promptTokens === 'number' ? params.promptTokens : typeof usage.inputTokens === 'number' ? usage.inputTokens : 0;
      const ot = typeof usage.outputTokens === 'number' ? usage.outputTokens : 0;
      const ct =
        typeof usage.cachedTokens === 'number'
          ? usage.cachedTokens
          : typeof usage.cacheReadTokens === 'number'
            ? usage.cacheReadTokens
            : 0;
      promptTokens += pt;
      outputTokens += ot;
      cachedTokens += ct;
    }

    if (method === 'turn/completed' || method === 'result' || typeof params.terminal === 'string') {
      if (typeof params.terminal === 'string') terminal = params.terminal;
      if (typeof params.durationMs === 'number') durationMs = params.durationMs;
    }

    if (typeof params.delta === 'string') {
      textParts.push(params.delta);
    } else if (typeof params.text === 'string' && method !== 'userMessage') {
      textParts.push(params.text);
    }
  }

  return {
    promptTokens,
    outputTokens,
    cachedTokens,
    calls,
    durationMs,
    terminal,
    text: textParts.join(''),
  };
}

export function formatBenchMarkdown(report: BenchReport): string {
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
