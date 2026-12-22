// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import type { SessionView } from '../../src/renderer/store';

// store.ts reads `window.muse` (the preload bridge) when it loads; foldEvent never calls it.
let foldEvent: (v: SessionView, method: string, p: unknown) => Partial<SessionView>;
beforeAll(async () => {
  (window as unknown as { muse: unknown }).muse = {};
  ({ foldEvent } = await import('../../src/renderer/store'));
});

function view(over: Partial<SessionView> = {}): SessionView {
  return { sessionId: 's1', mode: 'live', loading: false, order: [], items: {}, activeTurnId: null, queued: [], approvals: {}, inputs: {}, ...over };
}

describe('foldEvent tolerates what a newer CLI sends', () => {
  it('ignores unknown notifications except for the view cursor', () => {
    expect(foldEvent(view(), 'session/somethingNew', { sessionId: 's1', viewCursor: 'c9', extra: { deep: true } })).toEqual({ viewCursor: 'c9' });
    expect(foldEvent(view(), 'session/somethingNew', { sessionId: 's1' })).toEqual({});
  });

  it('changes nothing for a missing or malformed payload', () => {
    expect(foldEvent(view(), 'turn/started', undefined)).toEqual({});
    expect(foldEvent(view(), 'turn/started', null)).toEqual({});
    expect(foldEvent(view(), 'item/started', { sessionId: 's1' })).toEqual({});
    expect(foldEvent(view(), 'item/updated', { sessionId: 's1', item: { kind: 'agentMessage' } })).toEqual({});
  });

  it('keeps unknown fields and kinds on items', () => {
    const item = { itemId: 'i1', kind: 'hologram', revision: 1, futureField: 42 };
    const patch = foldEvent(view(), 'item/started', { sessionId: 's1', item });
    expect(patch.order).toEqual(['i1']);
    expect(patch.items?.i1).toMatchObject({ kind: 'hologram', futureField: 42 });
  });

  it('reads a null reasoning effort (CLI 1.5.x) as the default', () => {
    expect(foldEvent(view({ effort: 'high' }), 'session/reasoningEffortChanged', { sessionId: 's1', reasoningEffort: null })).toEqual({ effort: null });
    expect(foldEvent(view({ effort: 'high' }), 'session/reasoningEffortChanged', { sessionId: 's1' })).toEqual({ effort: null });
    expect(foldEvent(view(), 'session/reasoningEffortChanged', { sessionId: 's1', reasoningEffort: 'low' })).toEqual({ effort: 'low' });
  });

  it('ignores unknown fields on known events', () => {
    const patch = foldEvent(view(), 'turn/completed', { sessionId: 's1', turnId: 't1', terminal: 'completed', finishReason: 'stop', refusal: null, brandNew: [1] });
    expect(patch.lastTurn).toMatchObject({ turnId: 't1', terminal: 'completed' });
    expect(patch.turnError).toBeUndefined();
  });
});
