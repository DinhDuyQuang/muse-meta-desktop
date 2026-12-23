import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDataStore } from '../../src/main/db';
import { TelemetryStore } from '../../src/main/telemetry-store';
import { aggregateTelemetry, formatBenchMarkdown, parseExecJsonl, type TurnTelemetryRow } from '../../src/shared/telemetry';

const temps: string[] = [];
const stores: AppDataStore[] = [];

afterEach(() => {
  while (stores.length) stores.pop()!.close();
  while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('telemetry pure helpers', () => {
  it('aggregates totals, averages, and failed turns', () => {
    const rows: TurnTelemetryRow[] = [
      {
        id: 's1:t1',
        sessionId: 's1',
        turnId: 't1',
        modelId: 'muse-1',
        promptTokens: 100,
        outputTokens: 50,
        cachedTokens: 20,
        reasoningTokens: 10,
        calls: 2,
        retries: 0,
        durationMs: 1000,
        ttftMs: 200,
        terminal: 'completed',
        createdAt: '2026-12-23T00:00:00Z',
        updatedAt: '2026-12-23T00:00:01Z',
      },
      {
        id: 's1:t2',
        sessionId: 's1',
        turnId: 't2',
        modelId: 'muse-1',
        promptTokens: 200,
        outputTokens: 30,
        cachedTokens: 40,
        reasoningTokens: 0,
        calls: 1,
        retries: 1,
        durationMs: 2000,
        ttftMs: 400,
        terminal: 'failed',
        createdAt: '2026-12-23T00:01:00Z',
        updatedAt: '2026-12-23T00:01:02Z',
      },
    ];
    const sum = aggregateTelemetry(rows);
    expect(sum.turns).toBe(2);
    expect(sum.calls).toBe(3);
    expect(sum.retries).toBe(1);
    expect(sum.promptTokens).toBe(300);
    expect(sum.outputTokens).toBe(80);
    expect(sum.cachedTokens).toBe(60);
    expect(sum.reasoningTokens).toBe(10);
    expect(sum.totalTokens).toBe(380);
    expect(sum.avgDurationMs).toBe(1500);
    expect(sum.avgTtftMs).toBe(300);
    expect(sum.failedTurns).toBe(1);
  });

  it('parses muse exec --json JSONL safely and ignores malformed lines', () => {
    const raw = [
      'not json at all',
      '{broken json',
      JSON.stringify({ method: 'session/tokenUsage', params: { promptTokens: 120, usage: { outputTokens: 45, cachedTokens: 30 } } }),
      JSON.stringify({ method: 'session/tokenUsage', params: { promptTokens: 80, usage: { outputTokens: 15, cacheReadTokens: 10 } } }),
      JSON.stringify({ method: 'turn/completed', params: { terminal: 'completed', durationMs: 950 } }),
    ].join('\n');

    const parsed = parseExecJsonl(raw);
    expect(parsed.calls).toBe(2);
    expect(parsed.promptTokens).toBe(200);
    expect(parsed.outputTokens).toBe(60);
    expect(parsed.cachedTokens).toBe(40);
    expect(parsed.durationMs).toBe(950);
    expect(parsed.terminal).toBe('completed');
  });

  it('formats benchmark Markdown table', () => {
    const md = formatBenchMarkdown({
      generatedAt: '2026-12-23T00:00:00Z',
      provider: 'echo',
      cliVersion: '1.5.1',
      cases: [
        {
          id: 'code-multiply',
          category: 'code',
          title: 'Add multiply',
          exitCode: 0,
          promptTokens: 10,
          outputTokens: 5,
          cachedTokens: 0,
          calls: 1,
          durationMs: 120,
          terminal: 'completed',
          testPass: true,
        },
      ],
    });
    expect(md).toContain('| code-multiply | code | 0 | 1 | 10 | 5 | 0 | 120 | completed | PASS |');
  });
});

describe('TelemetryStore with AppDataStore', () => {
  it('records turn/started, sums multiple session/tokenUsage calls, records turn/completed, and clears', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'muse-tele-'));
    temps.push(dir);
    const dbStore = new AppDataStore();
    stores.push(dbStore);
    expect((await dbStore.open(dir)).state).toBe('ok');

    const tele = new TelemetryStore(() => dbStore.db);
    tele.onNotification('turn/started', { sessionId: 's1', turnId: 't1' });
    tele.onNotification('session/tokenUsage', {
      sessionId: 's1',
      turnId: 't1',
      modelId: 'muse-code',
      promptTokens: 100,
      usage: { inputTokens: 100, outputTokens: 25, cachedTokens: 10, reasoningTokens: 5 },
    });
    tele.onNotification('session/tokenUsage', {
      sessionId: 's1',
      turnId: 't1',
      reportedModelId: 'muse-code-2',
      promptTokens: 150,
      usage: { inputTokens: 150, outputTokens: 35, cacheReadTokens: 20 },
    });
    tele.onNotification('turn/completed', {
      sessionId: 's1',
      turnId: 't1',
      durationMs: 1234,
      timeToFirstTokenMs: 321,
      terminal: 'completed',
    });

    const snap = tele.snapshot();
    expect(snap.summary.turns).toBe(1);
    expect(snap.summary.calls).toBe(2);
    expect(snap.summary.promptTokens).toBe(250);
    expect(snap.summary.outputTokens).toBe(60);
    expect(snap.summary.cachedTokens).toBe(30);
    expect(snap.summary.reasoningTokens).toBe(5);
    expect(snap.summary.avgDurationMs).toBe(1234);
    expect(snap.recent[0].modelId).toBe('muse-code-2');
    expect(snap.recent[0].terminal).toBe('completed');

    expect(tele.clear().ok).toBe(true);
    expect(tele.snapshot().summary.turns).toBe(0);
  });

  it('never throws when database is unavailable', () => {
    const tele = new TelemetryStore(() => null);
    tele.onNotification('session/tokenUsage', { sessionId: 's1', turnId: 't1', promptTokens: 10 });
    expect(tele.snapshot().summary.turns).toBe(0);
    expect(tele.clear().ok).toBe(false);
  });
});
