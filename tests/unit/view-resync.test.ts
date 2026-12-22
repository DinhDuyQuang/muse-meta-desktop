// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionView } from '../../src/renderer/store';

// store.ts calls the host through `window.muse.msp.call` (api.ts); each test answers per method.
type Answer = (params: any) => unknown;
let answers: Record<string, Answer> = {};
const calls: string[] = [];

let store: typeof import('../../src/renderer/store');
beforeAll(async () => {
  (window as unknown as { muse: unknown }).muse = {
    msp: {
      call: async (method: string, params: unknown) => {
        calls.push(method);
        const a = answers[method];
        return a ? { ok: true, result: await a(params) } : { ok: false, error: { code: -32601, message: `no answer for ${method}` } };
      },
    },
  };
  store = await import('../../src/renderer/store');
});

beforeEach(() => {
  answers = {};
  calls.length = 0;
});

function view(over: Partial<SessionView> = {}): SessionView {
  return { sessionId: 's1', mode: 'live', loading: false, order: [], items: {}, activeTurnId: null, queued: [], approvals: {}, inputs: {}, ...over };
}

const approval = { sessionId: 's1', approvalId: 'a1', subject: { kind: 'command', command: 'npm test' } } as never;
const msg = (text: string, revision: number) => ({ itemId: 'm1', kind: 'agentMessage', text, revision }) as never;

function snapshotRead(items: unknown[], viewCursor: string) {
  return () => ({
    session: { sessionId: 's1', status: 'running' },
    history: { mode: 'snapshot', snapshot: { viewCursor, state: { items, pendingApprovals: [{ approvalId: 'a1' }] } } },
    viewCursor,
  });
}

describe('re-reading a live view (resyncView)', () => {
  it('keeps the pending approval card and refreshes it from approval/listPending', async () => {
    store.setState({ views: { s1: view({ approvals: { a1: approval }, viewCursor: 'c1' }) } });
    answers['session/read'] = snapshotRead([msg('Hello', 2)], 'c2');
    answers['approval/listPending'] = () => ({ approvals: [approval], userInputs: [] });
    await store.resyncView('s1');
    const v = store.getState().views.s1;
    expect(v.mode).toBe('live');
    expect(Object.keys(v.approvals)).toEqual(['a1']);
    expect(v.items.m1.text).toBe('Hello');
    expect(calls).toEqual(['session/read', 'approval/listPending']);
  });

  it('keeps the card when approval/listPending fails', async () => {
    store.setState({ views: { s1: view({ approvals: { a1: approval }, viewCursor: 'c1' }) } });
    answers['session/read'] = snapshotRead([msg('Hello', 2)], 'c2');
    await store.resyncView('s1');
    expect(Object.keys(store.getState().views.s1.approvals)).toEqual(['a1']);
  });

  it('does not pull pending approvals for a read-only view', async () => {
    store.setState({ views: { s1: view({ mode: 'read', viewCursor: 'c1' }) } });
    answers['session/read'] = snapshotRead([msg('Hello', 2)], 'c2');
    await store.resyncView('s1');
    expect(calls).toEqual(['session/read']);
  });
});

describe('view/gap re-read fallback', () => {
  it('does not append a buffered delta the re-read snapshot already contains', async () => {
    store.setState({ views: { s1: view({ order: ['m1'], items: { m1: msg('Hel', 1) }, viewCursor: 'c1' }) } });
    // No answer for view/page: the page fails, so the fill falls back to session/read.
    answers['session/read'] = () => {
      // Streamed while the read is in flight: already in the snapshot below (head c3).
      store.handleNotification('item/delta', { sessionId: 's1', itemId: 'm1', delta: 'lo', viewCursor: 'c3' });
      return snapshotRead([msg('Hello', 1)], 'c3')();
    };
    answers['approval/listPending'] = () => {
      // Streamed after the read answered: newer than the snapshot.
      store.handleNotification('item/delta', { sessionId: 's1', itemId: 'm1', delta: ' world', viewCursor: 'c4' });
      return { approvals: [], userInputs: [] };
    };
    store.handleNotification('view/gap', { sessionId: 's1', after: 'c1', next: 'c3' });
    await vi.waitFor(() => expect(store.getState().views.s1.viewCursor).toBe('c4'));
    const v = store.getState().views.s1;
    expect(v.items.m1.text).toBe('Hello world');
    expect(v.mode).toBe('live');
  });
});
