import { describe, expect, it } from 'vitest';
import { buildCapabilities, noteMethodNotFound } from '../../src/shared/capabilities';
import { checkAttempt, collectWorkflows, currentAttempts, filterRuns, isStaleControl, standaloneSubagents, workflowAvailability } from '../../src/renderer/workflows';

type Views = Parameters<typeof collectWorkflows>[0];
type Sessions = Parameters<typeof collectWorkflows>[1];
type Children = Parameters<typeof currentAttempts>[0];

const item = (over: Record<string, unknown>) => ({ kind: 'workflow', status: 'inProgress', revision: 1, ...over });

// Partial MSP shapes: only the fields the selectors read.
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
} as unknown as Views;
const sessions = [{ sessionId: 's1', name: 'Thiết kế lại dashboard', workspaceRoot: 'C:\\p\\a' }] as unknown as Sessions;

describe('collectWorkflows', () => {
  const runs = collectWorkflows(views, sessions);
  const r1 = runs.find((r) => r.workflowRunId === 'run-1')!;
  const r2 = runs.find((r) => r.workflowRunId === 'run-2')!;

  it('finds both workflow runs', () => {
    expect(runs).toHaveLength(2);
    expect(r1).toBeDefined();
    expect(r2).toBeDefined();
  });

  it('computes progress, current step and subagents of run-1', () => {
    expect([r1.total, r1.done, r1.failed]).toEqual([4, 2, 0]);
    expect(r1.current).toBe(2);
    expect(r1.subagents.map((s) => s.subagentId)).toEqual(['sa1']);
    expect(r1.sessionTitle).toBe('Thiết kế lại dashboard');
    expect(r1.workspace).toBe('C:\\p\\a');
    expect(r1.steps.map((s) => s.state)).toEqual(['done', 'done', 'running', 'todo']);
  });

  it('counts completed + failureKind as failed and keeps a paused run active', () => {
    expect([r2.total, r2.done, r2.failed]).toEqual([3, 3, 1]);
    expect(r2.paused).toBe(true);
    expect(r2.active).toBe(true);
    expect(r2.steps[0].state).toBe('failed');
  });

  it('is memoized on views/sessions identity', () => {
    expect(collectWorkflows(views, sessions)).toBe(runs);
    expect(collectWorkflows({ ...views }, sessions)).not.toBe(runs);
  });

  it('filters runs for the Workflows screen', () => {
    expect(filterRuns(runs, 'all')).toHaveLength(2);
    expect(filterRuns(runs, 'running').map((r) => r.workflowRunId)).toEqual(['run-1']);
    expect(filterRuns(runs, 'paused').map((r) => r.workflowRunId)).toEqual(['run-2']);
    expect(filterRuns(runs, 'done')).toHaveLength(0);
    expect(filterRuns([{ ...r1, active: false, status: 'completed' }], 'done')).toHaveLength(1);
  });
});

describe('currentAttempts', () => {
  it('takes the highest attempt per child', () => {
    const att = currentAttempts([
      { childId: 'a', attempt: 1 },
      { childId: 'a', attempt: 2 },
      { childId: 'b', attempt: 1 },
    ] as unknown as Children);
    expect(att.get('a')).toBe(2);
    expect(att.get('b')).toBe(1);
  });
});

describe('standaloneSubagents', () => {
  it('skips workflow children', () => {
    const lone = standaloneSubagents(
      {
        s3: {
          sessionId: 's3',
          order: ['q', 'r'],
          items: {
            q: { itemId: 'q', kind: 'subagent', status: 'completed', revision: 1, role: 'explorer' },
            r: { itemId: 'r', kind: 'subagent', status: 'inProgress', revision: 1, workflowRunId: 'run-9' },
          },
        },
      } as unknown as Views,
      [],
    );
    expect(lone.map((s) => s.role)).toEqual(['explorer']);
  });
});

describe('controllable and unloaded runs', () => {
  const v = {
    s4: { sessionId: 's4', order: ['w4'], items: { w4: item({ itemId: 'w4', stopAvailable: true, children: [] }) } },
    s5: { sessionId: 's5', order: ['w5', 'w6'], items: { w5: item({ itemId: 'w5', workflowRunId: 'run-5' }), w6: item({ itemId: 'w6', workflowRunId: 'run-6', status: 'completed' }) } },
  } as unknown as Views;
  const rows = [
    { sessionId: 's4', status: 'idle' },
    { sessionId: 's5', status: 'notLoaded' },
  ] as unknown as Sessions;
  // Computed inside each test: collectWorkflows memoizes on identity (asserted above).
  const byItem = (id: string) => collectWorkflows(v, rows).find((r) => r.itemId === id)!;

  it('never controls a run without its own workflowRunId (the item id is display only)', () => {
    expect(byItem('w4')).toMatchObject({ workflowRunId: 'w4', controllable: false });
    expect(byItem('w5').controllable).toBe(true);
  });

  it('flags an open run of a session no host has loaded (after a crash or restart)', () => {
    expect(byItem('w5').unloaded).toBe(true);
    expect(byItem('w6').unloaded).toBe(false);
    expect(byItem('w4').unloaded).toBe(false);
    expect(collectWorkflows({ ...v }, []).find((r) => r.itemId === 'w5')!.unloaded).toBe(false);
  });
});

describe('stale attempts', () => {
  it('recognises the CLI refusals for a stale attempt or revision', () => {
    expect(isStaleControl({ code: -32030, message: 'rejected', data: { kind: 'commandRejected', reason: 'stale_attempt' } })).toBe(true);
    expect(isStaleControl({ code: -32030, message: 'rejected', data: { kind: 'commandRejected', stopRefusal: 'stale_revision' } })).toBe(true);
    expect(isStaleControl({ code: -32030, message: 'attempt is stale_attempt' })).toBe(true);
    expect(isStaleControl({ code: -32030, message: 'rejected', data: { kind: 'commandRejected', reason: 'policy_rejected' } })).toBe(false);
    expect(isStaleControl(undefined)).toBe(false);
  });

  it('accepts the current attempt of an open run', () => {
    const runs = collectWorkflows(views, sessions);
    const r1 = runs.find((r) => r.workflowRunId === 'run-1')!;
    expect(checkAttempt(runs, r1.key, 'c3', 2)).toEqual({ ok: true });
  });

  it('refuses, without picking a new attempt, when the run moved on', () => {
    const runs = collectWorkflows(views, sessions);
    const r1 = runs.find((r) => r.workflowRunId === 'run-1')!;
    expect(checkAttempt(runs, r1.key, 'c3', 1)).toEqual({ ok: false, reason: 'attemptChanged', current: 2 });
    expect(checkAttempt(runs, r1.key, 'gone', 1)).toEqual({ ok: false, reason: 'stepGone' });
    expect(checkAttempt(runs, 's9|run-9', 'c3', 2)).toEqual({ ok: false, reason: 'runGone' });
    expect(checkAttempt([{ ...r1, active: false }], r1.key, 'c3', 2)).toEqual({ ok: false, reason: 'runFinished' });
  });
});

describe('workflowAvailability', () => {
  const caps = buildCapabilities({ cliVersion: '1.5.1-R11278.1', granted: [] });

  it('is unknown until a host is ready', () => {
    expect(workflowAvailability({ hostReady: false, caps, triggerMode: 'auto' }).state).toBe('unknown');
    expect(workflowAvailability({ hostReady: true, caps: null, triggerMode: 'auto' }).state).toBe('unknown');
  });

  it('follows run.workflow_trigger_mode', () => {
    const auto = workflowAvailability({ hostReady: true, caps, triggerMode: 'auto' });
    expect(auto).toMatchObject({ state: 'available', label: 'Khả dụng', mode: 'auto' });
    expect(auto.methods.map((m) => m.method)).toEqual(['workflow/pause', 'workflow/resume', 'workflow/cancel', 'workflow/childControl']);
    expect(auto.methods.every((m) => !m.off)).toBe(true);
    expect(workflowAvailability({ hostReady: true, caps, triggerMode: 'explicit' }).state).toBe('explicit');
    const off = workflowAvailability({ hostReady: true, caps, triggerMode: 'off' });
    expect(off.state).toBe('off');
    expect(off.reason).toContain('Kích hoạt workflow');
  });

  it('explains an unknown, missing or unreadable mode without calling it off', () => {
    expect(workflowAvailability({ hostReady: true, caps, triggerMode: 'turbo' })).toMatchObject({ state: 'available', mode: 'turbo' });
    expect(workflowAvailability({ hostReady: true, caps, triggerMode: 'turbo' }).reason).toContain('"turbo"');
    expect(workflowAvailability({ hostReady: true, caps, triggerMode: undefined }).reason).toContain('không ghi');
    const failed = workflowAvailability({ hostReady: true, caps, triggerMode: null, readError: 'hết giờ' });
    expect(failed).toMatchObject({ state: 'available', mode: null });
    expect(failed.reason).toContain('hết giờ');
  });

  it('is unavailable with the gate name when the CLI refuses every workflow method', () => {
    let gated = caps;
    for (const m of ['workflow/pause', 'workflow/resume', 'workflow/cancel', 'workflow/childControl'])
      gated = noteMethodNotFound(gated, m, { code: -32601, message: 'off', data: { kind: 'methodNotFound', gate: 'workflows' } });
    const a = workflowAvailability({ hostReady: true, caps: gated, triggerMode: 'auto' });
    expect(a.state).toBe('unavailable');
    expect(a.reason).toContain('"workflows"');
    expect(a.methods.every((m) => m.off?.source === 'runtime')).toBe(true);
  });

  it('is partial when only some methods are off, and names them', () => {
    const some = buildCapabilities({ cliVersion: '1.5.1', granted: [], forceDisabled: ['workflow/childControl'] });
    const a = workflowAvailability({ hostReady: true, caps: some, triggerMode: 'auto' });
    expect(a.state).toBe('partial');
    expect(a.reason).toContain('workflow/childControl');
    // `off` wins over a partial method set: nothing will run anyway.
    expect(workflowAvailability({ hostReady: true, caps: some, triggerMode: 'off' }).state).toBe('off');
  });
});
