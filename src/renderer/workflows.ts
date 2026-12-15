/**
 * Workflow runs across every session view the app holds (read or live).
 * Pure module (no store, no DOM) so scripts/check-units.mjs can test it.
 */
import type { Item, Session, WorkflowChild } from '../shared/msp/msp';
import { sessionTitle } from './format';

export type StepState = 'done' | 'failed' | 'running' | 'todo';

export interface WorkflowStep {
  childId: string;
  attempt: number;
  label: string;
  status: string;
  state: StepState;
  modelId?: string;
  durationMs?: number;
  failureReason?: string;
}

export interface WorkflowSubagent {
  itemId: string;
  subagentId?: string;
  role?: string;
  objective?: string;
  status: string;
}

export interface WorkflowRun {
  key: string;
  sessionId: string;
  sessionTitle: string;
  workspace: string;
  itemId: string;
  workflowRunId: string;
  entryId: string;
  scriptId: string;
  status: string;
  paused: boolean;
  stopAvailable: boolean;
  /** Still running or paused (not finished). */
  active: boolean;
  children: WorkflowChild[];
  steps: WorkflowStep[];
  done: number;
  failed: number;
  total: number;
  /** Index of the first unfinished step, or -1. */
  current: number;
  subagents: WorkflowSubagent[];
}

interface ViewLike {
  sessionId: string;
  order: string[];
  items: Record<string, Item>;
}

const DONE = new Set(['completed', 'succeeded', 'skipped']);
const RUNNING = new Set(['running', 'inProgress', 'started', 'active']);

export function stepState(c: WorkflowChild): StepState {
  if (c.failureKind || c.terminal === 'failed' || c.status === 'failed') return 'failed';
  if (c.terminal || DONE.has(c.status)) return 'done';
  if (RUNNING.has(c.status)) return 'running';
  return 'todo';
}

let memoViews: unknown = null;
let memoSessions: unknown = null;
let memo: WorkflowRun[] = [];

/** Every `workflow` item (any view mode), newest view order first. Memoized on input identity. */
export function collectWorkflows(views: Record<string, ViewLike>, sessions: Session[]): WorkflowRun[] {
  if (views === memoViews && sessions === memoSessions) return memo;
  const out: WorkflowRun[] = [];
  for (const v of Object.values(views)) {
    const items = v.order.map((k) => v.items[k]).filter((x): x is Item => !!x);
    const subs = items.filter((i) => i.kind === 'subagent');
    const row = sessions.find((s) => s.sessionId === v.sessionId);
    for (const it of items) {
      if (it.kind !== 'workflow') continue;
      const children = Array.isArray(it.children) ? it.children : [];
      const steps: WorkflowStep[] = children.map((c) => ({
        childId: c.childId,
        attempt: c.attempt,
        label: c.label || c.childId,
        status: c.status,
        state: stepState(c),
        modelId: c.modelId,
        durationMs: c.durationMs,
        failureReason: c.failureReason,
      }));
      const done = steps.filter((s) => s.state === 'done' || s.state === 'failed').length;
      const runId = it.workflowRunId || it.itemId;
      out.push({
        key: `${v.sessionId}|${runId}`,
        sessionId: v.sessionId,
        sessionTitle: sessionTitle(row),
        workspace: row?.workspaceRoot || '',
        itemId: it.itemId,
        workflowRunId: runId,
        entryId: it.entryId || '',
        scriptId: it.scriptId || '',
        status: it.status,
        paused: it.paused === true,
        stopAvailable: it.stopAvailable === true,
        active: it.status === 'inProgress' || it.paused === true,
        children,
        steps,
        done,
        failed: steps.filter((s) => s.state === 'failed').length,
        total: steps.length,
        current: steps.findIndex((s) => s.state === 'running' || s.state === 'todo'),
        subagents: subs
          .filter((s) => it.workflowRunId && s.workflowRunId === it.workflowRunId)
          .map((s) => ({ itemId: s.itemId, subagentId: s.subagentId, role: s.role, objective: s.objective, status: s.status })),
      });
    }
  }
  memoViews = views;
  memoSessions = sessions;
  memo = out;
  return out;
}
