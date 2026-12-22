import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SubscriptionUsage, UsageRefreshResult } from '../../src/shared/msp/msp';
import { untilTime } from '../../src/renderer/format';
import {
  buildUsageModel,
  classifyRefresh,
  clockLabel,
  fmtPercent,
  nearestBlock,
  ringLabel,
  timeZoneLabel,
  toneClass,
  usageBlocks,
  usageTone,
  utcOffset,
  USAGE_OLD_AFTER_MS,
  type UsageCheck,
} from '../../src/renderer/usage-model';

const fixture = (name: string) => JSON.parse(readFileSync(join(__dirname, '../fixtures/usage', name), 'utf8'));

// Wednesday 16 Dec 2026, 03:00 UTC = 10:00 in Việt Nam (UTC+07:00).
const NOW = Date.UTC(2026, 11, 16, 3, 0);
const H = 3_600_000;
const D = 24 * H;
const VN = 'Asia/Ho_Chi_Minh';

/** A `SubscriptionUsage` as the CLI sends it (schema of 1.5.1, docs/cli-compat.md §10). */
function usage(windowPct: number, weeklyPct: number, o: { observedAtMs?: number; windowResets?: number; weeklyResets?: number; mins?: number } = {}): SubscriptionUsage {
  return {
    observedAtMs: o.observedAtMs ?? NOW - 60_000,
    tier: 'muse-everyday',
    window: { usedPercent: windowPct, resetsAtMs: o.windowResets ?? NOW + 2 * H, windowDurationMins: o.mins ?? 300 },
    weekly: { usedPercent: weeklyPct, resetsAtMs: o.weeklyResets ?? NOW + 5 * D },
  };
}

const ok = (check: UsageCheck['outcome'] = 'data'): UsageCheck => ({ atMs: NOW, outcome: check });
const model = (u: unknown, extra: { fromCache?: boolean; check?: UsageCheck | null; tierName?: string | null } = {}) =>
  buildUsageModel({ usage: u, fromCache: extra.fromCache ?? false, tierName: extra.tierName ?? null, check: extra.check === undefined ? ok() : extra.check }, NOW);

describe('real CLI fixtures (1.5.1, account without usage data)', () => {
  it('usage/refresh without `usage` is "no usage data", never "no allowance"', () => {
    const refresh = fixture('usage-refresh-1.5.1.json') as UsageRefreshResult;
    const c = classifyRefresh({ ok: true, result: refresh }, NOW);
    expect(c).toEqual({ check: { atMs: NOW, outcome: 'noData' }, tierName: 'Muse Code Everyday Usage' });
    const m = model(null, { check: c.check, tierName: c.tierName });
    expect(m.state).toBe('noData');
    expect(m.tierName).toBe('Muse Code Everyday Usage');
    expect(m.nearest).toBeNull();
    expect(m.oldReason).toBeNull();
  });

  it('muse usage --json reports the same situation (allowance null, server_sent_no_usage)', () => {
    const cli = fixture('muse-usage-json-1.5.1.json');
    expect(cli).toMatchObject({ schemaVersion: 1, allowance: null, reason: 'server_sent_no_usage' });
  });
});

describe('classifyRefresh', () => {
  it('passes the CLI observation through untouched', () => {
    const u = usage(42, 12);
    expect(classifyRefresh({ ok: true, result: { usage: u, tierName: 'Gói A', subscriptionActive: true } }, NOW)).toEqual({ check: { atMs: NOW, outcome: 'data' }, usage: u, tierName: 'Gói A' });
  });

  it('subscriptionActive false without usage is "no subscription"', () => {
    expect(classifyRefresh({ ok: true, result: { subscriptionActive: false } }, NOW).check.outcome).toBe('noSubscription');
  });

  it('a transient failure (network) is an error with a readable reason', () => {
    const c = classifyRefresh({ ok: false, error: { code: -32603, message: 'mint failed', data: { kind: 'usageRefreshFailed', failureKind: 'transient', retryable: true } } }, NOW);
    expect(c.check.outcome).toBe('error');
    expect(c.check.error).toMatch(/lỗi mạng/);
  });

  it('lost connection to the host is an error', () => {
    const c = classifyRefresh({ ok: false, error: { code: -32000, message: 'gone', data: { kind: 'transport' } } }, NOW);
    expect(c.check.error).toBe('Mất kết nối với Muse CLI.');
  });

  it('rate limiting is not an error and carries retryAfterMs', () => {
    const c = classifyRefresh({ ok: false, error: { code: -32000, message: 'slow down', data: { kind: 'usageRefreshRateLimited', retryAfterMs: 20_000 } } }, NOW);
    expect(c.check).toEqual({ atMs: NOW, outcome: 'rateLimited', retryAfterMs: 20_000 });
  });

  it('other errors use the caller text', () => {
    const c = classifyRefresh({ ok: false, error: { code: -32601, message: 'nope', data: { kind: 'methodUnavailable' } } }, NOW, (e) => `X:${e.message}`);
    expect(c.check.error).toBe('X:nope');
  });
});

describe('blocks and percentages', () => {
  it('null, undefined and junk give no blocks', () => {
    expect(usageBlocks(null, NOW)).toEqual([]);
    expect(usageBlocks(undefined, NOW)).toEqual([]);
    expect(usageBlocks({ observedAtMs: NOW, window: { usedPercent: 'x', resetsAtMs: NOW + H } }, NOW)).toEqual([]);
    expect(model(null, { check: null }).state).toBe('empty');
  });

  it('0 % shows 100 % left in the normal tone', () => {
    const m = model(usage(0, 0));
    expect(m.window).toMatchObject({ usedPercent: 0, remainingPercent: 100, drawPercent: 0, tone: 'normal', label: 'Cửa sổ 5 giờ', short: '5h' });
    expect(m.weekly).toMatchObject({ usedPercent: 0, label: 'Hạn mức tuần' });
  });

  it('100 % and above stay verbatim; only the drawing is clamped', () => {
    const m = model(usage(100, 104));
    expect(m.window).toMatchObject({ usedPercent: 100, remainingPercent: 0, drawPercent: 100, tone: 'danger' });
    expect(m.weekly).toMatchObject({ usedPercent: 104, remainingPercent: 0, drawPercent: 100, tone: 'danger' });
    expect(fmtPercent(104)).toBe('104%');
    expect(fmtPercent(12.5)).toBe('12.5%');
  });

  it('labels follow windowDurationMins', () => {
    expect(model(usage(1, 1, { mins: 90 })).window).toMatchObject({ short: '90m', label: 'Cửa sổ 90 phút' });
  });

  it('keeps blocks a newer CLI adds, after window and weekly', () => {
    const u = { ...usage(1, 2), monthly: { usedPercent: 3, resetsAtMs: NOW + 20 * D } };
    expect(usageBlocks(u, NOW).map((b) => b.key)).toEqual(['window', 'weekly', 'monthly']);
  });
});

describe('thresholds', () => {
  it.each([
    [0, 'normal'],
    [69, 'normal'],
    [70, 'warning'],
    [89, 'warning'],
    [90, 'danger'],
    [100, 'danger'],
    [140, 'danger'],
  ] as const)('%i %% → %s', (pct, tone) => {
    expect(usageTone(pct)).toBe(tone);
  });

  it('maps tones to the bar classes', () => {
    expect([toneClass('normal'), toneClass('warning'), toneClass('danger')]).toEqual(['', 'warning', 'blocked']);
  });
});

describe('nearest block (what the ring shows)', () => {
  it('picks the block closest to its limit', () => {
    expect(model(usage(30, 75)).nearest?.key).toBe('weekly');
    expect(model(usage(91, 75)).nearest?.key).toBe('window');
  });

  it('a tie keeps the window', () => {
    expect(model(usage(50, 50)).nearest?.key).toBe('window');
  });

  it('skips a rolled-over block', () => {
    const m = model(usage(95, 40, { windowResets: NOW - 1 }));
    expect(m.window).toMatchObject({ rolledOver: true, tone: 'normal' });
    expect(m.nearest?.key).toBe('weekly');
  });

  it('is null when every block rolled over', () => {
    expect(nearestBlock(usageBlocks(usage(95, 40, { windowResets: NOW - H, weeklyResets: NOW - 1 }), NOW))).toBeNull();
  });
});

describe('rollover and reset', () => {
  it('a reset exactly now rolls the block over', () => {
    expect(model(usage(80, 10, { windowResets: NOW })).window?.rolledOver).toBe(true);
  });

  it('after the next observation the new period counts again', () => {
    const before = model(usage(97, 10, { windowResets: NOW - 5 * 60_000 }));
    expect(before.nearest?.key).toBe('weekly');
    const after = model(usage(3, 10, { windowResets: NOW + 5 * H - 5 * 60_000, observedAtMs: NOW }));
    expect(after.window).toMatchObject({ usedPercent: 3, rolledOver: false, tone: 'normal' });
    expect(after.nearest?.key).toBe('weekly');
  });
});

describe('time zones (reset times come from the CLI, shown in the user zone)', () => {
  it('formats the same instant in UTC and in Việt Nam', () => {
    const r = Date.UTC(2026, 11, 16, 18, 30);
    expect(clockLabel(r, 'UTC', NOW)).toBe('18:30 hôm nay');
    expect(clockLabel(r, VN, NOW)).toBe('01:30 ngày mai');
  });

  it('a weekly reset may land on another weekday depending on the zone', () => {
    const r = Date.UTC(2026, 11, 20, 20, 0);
    expect(clockLabel(r, 'UTC', NOW)).toBe('Chủ nhật 20/12 20:00');
    expect(clockLabel(r, VN, NOW)).toBe('Thứ Hai 21/12 03:00');
  });

  it('a date in another year shows the year', () => {
    expect(clockLabel(Date.UTC(2027, 0, 4, 1, 0), 'UTC', NOW)).toBe('Thứ Hai 04/01/2027 01:00');
  });

  it('names the zone with its UTC offset', () => {
    expect(utcOffset(NOW, 'UTC')).toBe('UTC+00:00');
    expect(utcOffset(NOW, VN)).toBe('UTC+07:00');
    expect(utcOffset(NOW, 'Asia/Kolkata')).toBe('UTC+05:30');
    expect(utcOffset(NOW, 'America/New_York')).toBe('UTC-05:00');
    expect(timeZoneLabel(NOW, VN)).toBe('Asia/Ho_Chi_Minh (UTC+07:00)');
  });
});

describe('old data and errors', () => {
  it('fresh figures are not old', () => {
    expect(model(usage(10, 10)).oldReason).toBeNull();
  });

  it('figures from the previous run (cache) are old', () => {
    expect(model(usage(10, 10), { fromCache: true, check: null }).oldReason).toBe('cache');
  });

  it(`an observation older than ${USAGE_OLD_AFTER_MS / 60_000} minutes is old`, () => {
    expect(model(usage(10, 10, { observedAtMs: NOW - USAGE_OLD_AFTER_MS - 1 })).oldReason).toBe('age');
    expect(model(usage(10, 10, { observedAtMs: NOW - USAGE_OLD_AFTER_MS + 1000 })).oldReason).toBeNull();
  });

  it('a failed refresh (network) keeps the last figures, marked old, with the reason', () => {
    const m = model(usage(10, 20), { check: { atMs: NOW, outcome: 'error', error: 'lỗi mạng' } });
    expect(m.state).toBe('ok');
    expect(m.oldReason).toBe('error');
    expect(m.error).toBe('lỗi mạng');
    expect(m.weekly?.usedPercent).toBe(20);
  });

  it('a failed refresh without any figures is the error state', () => {
    const m = model(null, { check: { atMs: NOW, outcome: 'error', error: 'lỗi mạng' } });
    expect(m.state).toBe('error');
    expect(m.nearest).toBeNull();
  });

  it('rate limiting is not an error', () => {
    const m = model(usage(10, 20), { check: { atMs: NOW, outcome: 'rateLimited', retryAfterMs: 5000 } });
    expect(m.error).toBeNull();
    expect(m.oldReason).toBeNull();
    expect(m.retryAfterMs).toBe(5000);
  });

  it('reports observedAt and checkedAt', () => {
    const m = model(usage(10, 20, { observedAtMs: NOW - 2000 }), { check: { atMs: NOW - 1000, outcome: 'data' } });
    expect(m.observedAtMs).toBe(NOW - 2000);
    expect(m.checkedAtMs).toBe(NOW - 1000);
  });
});

describe('untilTime countdown', () => {
  afterEach(() => vi.useRealTimers());
  it('never shows 60 minutes', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    expect(untilTime(NOW + 2 * H - 20_000)).toBe('2 giờ 0 phút');
    expect(untilTime(NOW + 59 * 60_000 + 50_000)).toBe('1 giờ 0 phút');
    expect(untilTime(NOW + 90 * 60_000)).toBe('1 giờ 30 phút');
    expect(untilTime(NOW + 2 * D + 23 * H + 59 * 60_000 + 50_000)).toBe('3 ngày 0 giờ');
    expect(untilTime(NOW - 1)).toBe('đã đặt lại');
  });
});

describe('ring label', () => {
  const until = () => '2 giờ';
  it('describes the nearest block', () => {
    expect(ringLabel(model(usage(42, 75)), until)).toBe('Mức sử dụng: Hạn mức tuần đã dùng 75%, đặt lại sau 2 giờ. Bấm để xem chi tiết.');
  });
  it('says when figures are old', () => {
    expect(ringLabel(model(usage(42, 7), { fromCache: true }), until)).toContain('dữ liệu cũ');
  });
  it('says when there are no figures', () => {
    expect(ringLabel(model(null), until)).toBe('Mức sử dụng: chưa có số liệu. Bấm để xem chi tiết.');
  });
});
