import { describe, expect, it } from 'vitest';
import { collectWorkflows, currentAttempts, filterRuns, standaloneSubagents } from '../../src/renderer/workflows';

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
