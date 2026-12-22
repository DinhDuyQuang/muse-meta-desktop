/**
 * Workflow runs across every session view the app holds (read or live), and
 * the Workflows diagnostics (FLOW-01). Pure module (no store, no DOM), unit
 * tested in tests/unit/workflows.test.ts.
 */
import { methodSupport, type CapabilitySnapshot, type MethodUnavailable } from '../shared/capabilities';
import type { RpcErrorShape } from '../shared/ipc';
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
  /**
   * The item names its `workflowRunId`. `workflow/*` controls need it verbatim;
   * without it (`workflowRunId` above falls back to the item id for display) the
   * run is shown but never controlled.
   */
  controllable: boolean;
  /**
   * Open run of a session no Muse CLI host has loaded (`Session.status`
   * `notLoaded`, e.g. after a crash or restart): nothing drives it, so its
   * status is the last recorded one, not a live one.
   */
  unloaded: boolean;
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

export type RunFilter = 'running' | 'paused' | 'done' | 'all';

/** Workflows screen filter chips: running (not paused), paused, finished, all. */
export function filterRuns(runs: WorkflowRun[], f: RunFilter): WorkflowRun[] {
  if (f === 'all') return runs;
  if (f === 'paused') return runs.filter((r) => r.paused);
  if (f === 'running') return runs.filter((r) => r.active && !r.paused);
  return runs.filter((r) => !r.active);
}

/** Steps that may take skip/retry: the highest attempt of each child. */
export function currentAttempts(children: WorkflowChild[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const c of children) if (!m.has(c.childId) || (m.get(c.childId) as number) < c.attempt) m.set(c.childId, c.attempt);
  return m;
}

export interface StandaloneSubagent extends WorkflowSubagent {
  key: string;
  sessionId: string;
  sessionTitle: string;
  durationMs?: number;
}

/** Subagent items that belong to no workflow run, across every view. */
export function standaloneSubagents(views: Record<string, ViewLike>, sessions: Session[]): StandaloneSubagent[] {
  const out: StandaloneSubagent[] = [];
  for (const v of Object.values(views)) {
    const row = sessions.find((s) => s.sessionId === v.sessionId);
    for (const k of v.order) {
      const s = v.items[k];
      if (!s || s.kind !== 'subagent' || s.workflowRunId) continue;
      out.push({ key: `${v.sessionId}|${s.itemId}`, sessionId: v.sessionId, sessionTitle: sessionTitle(row), itemId: s.itemId, subagentId: s.subagentId, role: s.role, objective: s.objective, status: s.status, durationMs: s.durationMs });
    }
  }
  return out;
}

/**
 * A `workflow/childControl` (or `workflow/cancel`) refusal because the attempt
 * or revision the client keyed on is no longer current. The CLI says
 * `data.reason: "stale_attempt"` (childControl) or `data.stopRefusal:
 * "stale_revision"` (cancel); the message fallback covers older wording.
 */
export function isStaleControl(e: RpcErrorShape | null | undefined): boolean {
  if (!e) return false;
  const d = e.data as Record<string, unknown> | undefined;
  return d?.reason === 'stale_attempt' || d?.kind === 'stale_attempt' || d?.stopRefusal === 'stale_revision' || /stale_attempt|stale_revision/.test(e.message || '');
}

export type AttemptCheck = { ok: true } | { ok: false; reason: 'runGone' | 'runFinished' | 'stepGone' | 'attemptChanged'; current?: number };

/**
 * Re-keys a skip/retry against the latest runs right before it is sent (the
 * confirm dialog may have been open while the run moved on). Never picks a new
 * attempt for the user: anything but "same run, still open, same current
 * attempt" refuses, and the user decides again on the refreshed card.
 */
export function checkAttempt(runs: WorkflowRun[], runKey: string, childId: string, attempt: number): AttemptCheck {
  const run = runs.find((r) => r.key === runKey);
  if (!run) return { ok: false, reason: 'runGone' };
  if (!run.active) return { ok: false, reason: 'runFinished' };
  const current = currentAttempts(run.children).get(childId);
  if (current === undefined) return { ok: false, reason: 'stepGone' };
  if (current !== attempt) return { ok: false, reason: 'attemptChanged', current };
  return { ok: true };
}

export const WORKFLOW_METHODS = ['workflow/pause', 'workflow/resume', 'workflow/cancel', 'workflow/childControl'] as const;

/** `run.workflow_trigger_mode` values of CLI 1.5.1 (`settings/readSchema` enum, no description). */
export type TriggerMode = 'auto' | 'explicit' | 'off';

export type WorkflowEngineState = 'available' | 'explicit' | 'off' | 'unavailable' | 'partial' | 'unknown';

export interface WorkflowAvailabilityInput {
  hostReady: boolean;
  caps: CapabilitySnapshot | null | undefined;
  /** `settings/read` value: a string when read, `undefined` while not read or absent, `null` when the read failed. */
  triggerMode: string | null | undefined;
  /** Why `settings/read` failed, when it did. */
  readError?: string;
}

export interface WorkflowAvailability {
  state: WorkflowEngineState;
  /** Short label for the status chip. */
  label: string;
  /** Why, in one or two sentences (Vietnamese UI text). */
  reason: string;
  mode: string | null;
  methods: Array<{ method: string; off?: MethodUnavailable }>;
}

const MODE_TEXT: Record<TriggerMode, string> = {
  auto: 'Muse CLI tự quyết định khi nào chạy workflow trong một lượt chat.',
  explicit: 'Muse CLI chỉ chạy workflow khi được yêu cầu rõ ràng.',
  off: 'Muse CLI đang tắt workflow, nên sẽ không có workflow nào được chạy.',
};

/**
 * Whether the CLI's workflow engine can run and be controlled, and why not.
 * Sources (docs/cli-compat.md §4): `initialize` has no workflow capability or
 * rollout flag, so the signals are the `run.workflow_trigger_mode` setting and
 * the capability registry for `workflow/*` (version, `-32601` with `data.gate`).
 * Nothing here can tell in advance whether a model will start a workflow.
 */
export function workflowAvailability({ hostReady, caps, triggerMode, readError }: WorkflowAvailabilityInput): WorkflowAvailability {
  const methods = WORKFLOW_METHODS.map((method) => {
    const s = methodSupport(caps, method);
    return s.available ? { method } : { method, off: s };
  });
  const mode = typeof triggerMode === 'string' ? triggerMode : null;
  if (!hostReady || !caps) return { state: 'unknown', label: 'Chưa rõ', reason: 'Chưa kết nối Muse CLI, nên chưa biết workflow có khả dụng không.', mode, methods };
  const off = methods.filter((m) => m.off);
  if (off.length === methods.length) {
    const gate = off.map((m) => m.off?.gate).find(Boolean);
    const why = gate ? `tính năng "${gate}" đang tắt trên Muse CLI này` : off[0].off?.reason || 'Muse CLI không hỗ trợ các phương thức workflow';
    return { state: 'unavailable', label: 'Không khả dụng', reason: `Không điều khiển được workflow: ${why.replace(/\.$/, '')}.`, mode, methods };
  }
  if (mode === 'off') return { state: 'off', label: 'Đang tắt', reason: `${MODE_TEXT.off} Bật lại ở Cài đặt ▸ Cấu hình Muse CLI ▸ Kích hoạt workflow.`, mode, methods };
  const modeText = mode && mode in MODE_TEXT ? MODE_TEXT[mode as TriggerMode] : mode ? `Chế độ kích hoạt "${mode}" chưa được Desktop kiểm thử.` : readError ? `Không đọc được run.workflow_trigger_mode: ${readError}.` : 'Muse CLI không ghi chế độ kích hoạt workflow.';
  if (off.length) {
    return { state: 'partial', label: 'Khả dụng một phần', reason: `${modeText} Một số thao tác bị tắt: ${off.map((m) => m.method).join(', ')}.`, mode, methods };
  }
  return { state: mode === 'explicit' ? 'explicit' : 'available', label: mode === 'explicit' ? 'Khi được yêu cầu' : 'Khả dụng', reason: modeText, mode, methods };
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
      const active = it.status === 'inProgress' || it.paused === true;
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
        active,
        controllable: typeof it.workflowRunId === 'string' && it.workflowRunId.length > 0,
        unloaded: active && row?.status === 'notLoaded',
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
