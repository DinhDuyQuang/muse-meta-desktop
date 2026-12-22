// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import type { SessionView } from '../../src/renderer/store';
import { afterRead, pageGap, spliceGap, takeBefore, type GapPage, type ViewEvent } from '../../src/renderer/view-gap';

// store.ts reads `window.muse` (the preload bridge) when it loads; foldEvent never calls it.
let foldEvent: (v: SessionView, method: string, p: unknown) => Partial<SessionView>;
beforeAll(async () => {
  (window as unknown as { muse: unknown }).muse = {};
  ({ foldEvent } = await import('../../src/renderer/store'));
});

function view(over: Partial<SessionView> = {}): SessionView {
  return { sessionId: 's1', mode: 'live', loading: false, order: [], items: {}, activeTurnId: null, queued: [], approvals: {}, inputs: {}, ...over };
}

const wf = (revision: number, status: string, children: Array<Record<string, unknown>>, extra: Record<string, unknown> = {}) => ({
  itemId: 'w1',
  kind: 'workflow',
  workflowRunId: 'run-1',
  status,
  revision,
  stopAvailable: status === 'inProgress',
  children,
  ...extra,
});

const ev = (method: string, cursor: string, params: Record<string, unknown> = {}): ViewEvent => ({ method, params: { sessionId: 's1', viewCursor: cursor, ...params } });

describe('takeBefore', () => {
  const events = [ev('item/updated', 'c2'), ev('item/updated', 'c3'), ev('item/updated', 'c4')];

  it('keeps the events strictly before `next` and reports it reached', () => {
    expect(takeBefore(events, 'c4')).toEqual({ take: events.slice(0, 2), reached: true });
    expect(takeBefore(events, 'c2')).toEqual({ take: [], reached: true });
  });

  it('keeps the whole page while `next` has not shown up', () => {
    expect(takeBefore(events, 'c9')).toEqual({ take: events, reached: false });
    expect(takeBefore([], 'c9')).toEqual({ take: [], reached: false });
  });
});

describe('pageGap', () => {
  const pages: Record<string, GapPage> = {
    c1: { events: [ev('item/updated', 'c2'), ev('item/updated', 'c3')], nextCursor: 'c3' },
    c3: { events: [ev('item/updated', 'c4'), ev('item/updated', 'c5'), ev('item/updated', 'c6')], nextCursor: null },
  };
  const pager = (served: string[]) => async (cursor: string) => {
    served.push(cursor);
    return pages[cursor] ? { ok: true as const, result: pages[cursor] } : { ok: false as const, error: 'boom' };
  };

  it('pages forward from `after` and drops the overlap from `next` on', async () => {
    const served: string[] = [];
    const r = await pageGap(pager(served), 'c1', 'c5');
    expect(served).toEqual(['c1', 'c3']);
    expect(r).toEqual({ ok: true, reached: true, missing: [...pages.c1.events, pages.c3.events[0]] });
  });

  it('says so when the view ends before `next` (the caller re-reads the session)', async () => {
    const r = await pageGap(pager([]), 'c1', 'c99');
    expect(r.ok && r.reached).toBe(false);
    expect(r.ok && r.missing).toHaveLength(5);
  });

  it('stops at the page budget', async () => {
    const loop = async (cursor: string) => ({ ok: true as const, result: { events: [ev('x', `${cursor}+`)], nextCursor: `${cursor}+` } });
    const r = await pageGap(loop, 'a', 'never', 3);
    expect(r).toMatchObject({ ok: true, reached: false });
    expect(r.ok && r.missing).toHaveLength(3);
  });

  it('reports a page error', async () => {
    expect(await pageGap(pager([]), 'nope', 'c5')).toEqual({ ok: false, error: 'boom' });
  });
});

describe('afterRead', () => {
  const buffered = [ev('item/delta', 'c2'), ev('item/delta', 'c3'), ev('item/delta', 'c4')];

  it('drops the buffered events up to and including the read head', () => {
    expect(afterRead(buffered, 'c3', 3)).toEqual([buffered[2]]);
    expect(afterRead(buffered, 'c4', 1)).toEqual([]);
  });

  it('without a matching head, drops the events received before the read answered', () => {
    expect(afterRead(buffered, 'c9', 2)).toEqual([buffered[2]]);
    expect(afterRead(buffered, 'c9', 0)).toEqual(buffered);
  });

  it('keeps everything when the read failed', () => {
    expect(afterRead(buffered, undefined, 0)).toEqual(buffered);
  });
});

describe('spliceGap with the real fold', () => {
  it('a missing older workflow revision never overrides the newer one already folded', () => {
    // Live delivery folded revision 4 (step 2 now on attempt 2) before the gap with revision 3 was filled.
    const live = view({ order: ['w1'], items: { w1: wf(4, 'inProgress', [{ childId: 'a', attempt: 1, status: 'completed' }, { childId: 'b', attempt: 2, status: 'running' }]) as never }, viewCursor: 'c9' });
    const missing = [ev('item/updated', 'c5', { item: wf(3, 'inProgress', [{ childId: 'a', attempt: 1, status: 'completed' }, { childId: 'b', attempt: 1, status: 'failed', failureKind: 'tool_error' }]) })];
    const out = spliceGap(live, 'c4', missing, [], foldEvent);
    expect(out.items.w1.revision).toBe(4);
    expect((out.items.w1 as unknown as { children: Array<{ attempt: number }> }).children[1].attempt).toBe(2);
    expect(out.viewCursor).toBe('c9');
  });

  it('folds the missing range before the buffered live events', () => {
    const start = view({ order: ['w1'], items: { w1: wf(1, 'inProgress', []) as never }, viewCursor: 'c1' });
    const missing = [ev('turn/started', 'c2', { turnId: 't1' }), ev('item/updated', 'c3', { item: wf(2, 'inProgress', [{ childId: 'a', attempt: 1, status: 'running' }]) })];
    const buffered = [
      ev('item/completed', 'c4', { item: wf(3, 'completed', [{ childId: 'a', attempt: 1, status: 'completed' }], { stopAvailable: false }) }),
      ev('turn/completed', 'c5', { turnId: 't1', terminal: 'completed' }),
    ];
    const out = spliceGap(start, 'c1', missing, buffered, foldEvent);
    expect(out.items.w1).toMatchObject({ status: 'completed', revision: 3, stopAvailable: false });
    expect(out.activeTurnId).toBeNull();
    expect(out.lastTurn?.turnId).toBe('t1');
    expect(out.viewCursor).toBe('c5');
  });

  it('keeps the live head cursor when nothing was buffered (no going backwards)', () => {
    const out = spliceGap(view({ viewCursor: 'c9' }), 'c4', [ev('item/updated', 'c5', { item: wf(1, 'inProgress', []) })], [], foldEvent);
    expect(out.viewCursor).toBe('c9');
    expect(out.order).toEqual(['w1']);
  });

  it('advances from `after` when the view had nothing newer', () => {
    const out = spliceGap(view({ viewCursor: 'c4' }), 'c4', [ev('item/updated', 'c5', { item: wf(1, 'inProgress', []) })], [], foldEvent);
    expect(out.viewCursor).toBe('c5');
  });
});

describe('foldEvent and replayed turns', () => {
  it('ignores a turn/started for a turn that already completed', () => {
    const done = view({ lastTurn: { turnId: 't1', terminal: 'completed' } as never, activeTurnId: null });
    expect(foldEvent(done, 'turn/started', { sessionId: 's1', turnId: 't1', viewCursor: 'c2' })).toEqual({ viewCursor: 'c2' });
    expect(foldEvent(done, 'turn/started', { sessionId: 's1', turnId: 't2' })).toMatchObject({ activeTurnId: 't2' });
  });
});
