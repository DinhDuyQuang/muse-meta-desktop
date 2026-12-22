/**
 * `view/gap` recovery (splice-fill, MSP `ViewGapParams`): while the missing
 * range `(after, next)` is paged with `view/page`, live view events of that
 * session are buffered; then the page events before `next` are folded, then
 * the buffered live events, in that order. The gap notification has no wire
 * order against its neighbours, so `next` itself may already be folded or
 * still in the buffer; page events from `next` on are the overlap and are
 * dropped. Pure (no store, no DOM), unit tested in tests/unit/view-gap.test.ts.
 */

export interface ViewEvent {
  method: string;
  params: any;
}

export interface GapPage {
  events: ViewEvent[];
  nextCursor: string | null;
}

/** Events of one page that lie strictly before `next`; `reached` once `next` shows up. */
export function takeBefore(events: ViewEvent[], next: string): { take: ViewEvent[]; reached: boolean } {
  const i = events.findIndex((e) => e?.params?.viewCursor === next);
  return i < 0 ? { take: events, reached: false } : { take: events.slice(0, i), reached: true };
}

export type GapFillResult = { ok: true; missing: ViewEvent[]; reached: boolean } | { ok: false; error: string };

/**
 * Pages `(after, next)` forward. `reached: false` with `ok: true` means the
 * view ended (or the page budget ran out) before `next` appeared: the caller
 * should re-read the session instead of trusting the splice.
 */
export async function pageGap(page: (cursor: string) => Promise<{ ok: true; result: GapPage } | { ok: false; error: string }>, after: string, next: string, maxPages = 20): Promise<GapFillResult> {
  const missing: ViewEvent[] = [];
  let cursor: string | null = after;
  for (let i = 0; i < maxPages && cursor; i++) {
    const r = await page(cursor);
    if (!r.ok) return { ok: false, error: r.error };
    const { take, reached } = takeBefore(r.result.events || [], next);
    missing.push(...take);
    if (reached) return { ok: true, missing, reached: true };
    cursor = r.result.nextCursor;
  }
  return { ok: true, missing, reached: false };
}

/**
 * Buffered live events not already contained in a `session/read` taken while
 * they were buffered (the re-read fallback). `head` is the read's
 * `viewCursor`: the buffered events up to and including it are in the read.
 * When none carries `head`, the first `received` (those that arrived before
 * the read answered) are taken as included. A failed read passes no `head`
 * and `received = 0`: everything is kept. Matters for `item/delta`, which has
 * no revision guard and would be appended a second time.
 */
export function afterRead(buffered: ViewEvent[], head: string | undefined, received: number): ViewEvent[] {
  const i = head ? buffered.findIndex((e) => e?.params?.viewCursor === head) : -1;
  return buffered.slice(i >= 0 ? i + 1 : received);
}

type Fold<V> = (v: V, method: string, params: any) => Partial<V>;

/**
 * Folds the missing events, then the buffered live ones. The view cursor ends
 * at the newest event seen live: the last buffered one, or (nothing buffered)
 * the cursor the view had unless it still sat at `after`.
 */
export function spliceGap<V extends { viewCursor?: string }>(v: V, after: string, missing: ViewEvent[], buffered: ViewEvent[], fold: Fold<V>): V {
  const head = v.viewCursor;
  let out = v;
  for (const e of missing) out = { ...out, ...fold(out, e.method, e.params) };
  for (const e of buffered) out = { ...out, ...fold(out, e.method, e.params) };
  const lastLive = [...buffered].reverse().find((e) => typeof e?.params?.viewCursor === 'string')?.params.viewCursor as string | undefined;
  const cursor = lastLive ?? (head && head !== after ? head : out.viewCursor);
  return cursor === out.viewCursor ? out : { ...out, viewCursor: cursor };
}
