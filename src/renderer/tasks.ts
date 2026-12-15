/**
 * Background work across every session open in Desktop, not just the active
 * tab. Two sources are merged: the host's inventory (`task/list`, sessions
 * loaded here) and backgrounded `toolCall` items in any transcript the app
 * has (which also covers sessions open read-only).
 */
import type { Item, Session, TaskListEntry } from '../shared/msp/msp';
import { read } from './api';
import { errorText, getState, NO_TASKS, setState, type SessionView } from './store';

export interface TaskRow {
  sessionId: string;
  taskId: string;
  label: string;
  detail: string;
  startedAt?: string;
  /** Only rows the host lists (task/list) can be stopped. */
  stoppable: boolean;
}

export function toolSummary(it: Item): string {
  try {
    const a = JSON.parse(it.args || '{}');
    const v = a.command ?? a.cmd ?? a.path ?? a.url ?? a.query;
    if (typeof v === 'string') return v.replace(/\s+/g, ' ').slice(0, 160);
  } catch {
    /* not JSON */
  }
  return it.statusLine || '';
}

export function collectTasks(listed: Record<string, TaskListEntry[]>, views: Record<string, SessionView>): TaskRow[] {
  const rows: TaskRow[] = [];
  const seen = new Set<string>();
  for (const [sid, tasks] of Object.entries(listed)) {
    for (const t of tasks) {
      const it = views[sid]?.items[t.taskId];
      rows.push({ sessionId: sid, taskId: t.taskId, label: (t as { tool?: string }).tool || it?.tool || t.kind, detail: it ? toolSummary(it) : t.command || '', startedAt: t.startedAt, stoppable: true });
      seen.add(`${sid}|${t.taskId}`);
    }
  }
  for (const v of Object.values(views)) {
    for (const k of v.order) {
      const it = v.items[k];
      if (!it || it.kind !== 'toolCall' || it.status !== 'inProgress' || !(it.background || it.backgroundStatus)) continue;
      if (seen.has(`${v.sessionId}|${it.itemId}`)) continue;
      rows.push({ sessionId: v.sessionId, taskId: it.itemId, label: it.tool || 'tool', detail: toolSummary(it), stoppable: false });
    }
  }
  return rows;
}

export function taskSessionTitle(sessions: Session[], id: string): string {
  const row = sessions.find((x) => x.sessionId === id);
  const t = row?.name || row?.title || row?.firstUserPrompt || id.slice(0, 8);
  return t.length > 48 ? t.slice(0, 46) + '…' : t;
}

let listed: Record<string, TaskListEntry[]> = {};
let lastKey = '';
let running = false;

/** One read-only pass: `task/list` for each live view, then merge. */
export async function refreshTasks(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const s = getState();
    const liveIds = Object.values(s.views)
      .filter((v) => v.mode === 'live')
      .map((v) => v.sessionId);
    const out: Record<string, TaskListEntry[]> = {};
    let firstErr = '';
    if (s.host.status === 'ready') {
      await Promise.all(
        liveIds.map(async (id) => {
          const r = await read<{ tasks: TaskListEntry[] }>('task/list', { sessionId: id });
          if (r.ok) out[id] = r.result.tasks;
          else if (!firstErr) firstErr = errorText(r.error);
        }),
      );
    }
    listed = out;
    const rows = collectTasks(listed, getState().views);
    const key = JSON.stringify(rows);
    if (key !== lastKey || getState().taskError !== firstErr) {
      lastKey = key;
      setState({ taskRows: rows.length ? rows : NO_TASKS, taskError: firstErr });
    }
  } finally {
    running = false;
  }
}

let timer: ReturnType<typeof setInterval> | null = null;

/** Polls every 5 s while the window is visible (read-only, no model call). */
export function startTaskPolling(): void {
  if (timer) return;
  timer = setInterval(() => {
    if (document.visibilityState === 'visible') void refreshTasks();
  }, 5000);
}
