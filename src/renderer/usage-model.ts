/**
 * Account allowance as the UI shows it (USG-01). One pure selector feeds the
 * Dashboard, the UsageRing next to the composer, its popover and Hồ sơ, so
 * every place shows the same numbers.
 *
 * Rules (docs/cli-compat.md §10):
 * - Percentages and reset times are the CLI's (`SubscriptionUsage`), verbatim:
 *   `usedPercent` may exceed 100; nothing here guesses when a week starts or
 *   which time zone the provider resets in. `resetsAtMs`/`observedAtMs` are
 *   epoch milliseconds and are only formatted in the user's time zone.
 * - A block whose `resetsAtMs` has passed belongs to the previous period
 *   ("rolled over"): it shows no percentage until the CLI reports a new one.
 * - Print `tierName` from `usage/refresh`, never `usage.tier` (the tier id).
 */
import type { SubscriptionUsage, UsageRefreshResult } from '../shared/msp/msp';
import type { RpcErrorShape, RpcOutcome } from '../shared/ipc';

export type UsageTone = 'normal' | 'warning' | 'danger';

/** Ring and bar thresholds: < 70 % normal, ≥ 70 % warning, ≥ 90 % danger. */
export const USAGE_WARN_AT = 70;
export const USAGE_DANGER_AT = 90;
/** An observation older than this is labelled "dữ liệu cũ" (Desktop polls every 5 minutes). */
export const USAGE_OLD_AFTER_MS = 15 * 60_000;

export type UsageOutcome = 'data' | 'noData' | 'noSubscription' | 'error' | 'rateLimited';

/** Result of the last allowance check (`usage/refresh`, or `usage/read` as fallback). */
export interface UsageCheck {
  atMs: number;
  outcome: UsageOutcome;
  /** User-facing reason for `error`. */
  error?: string;
  /** `rateLimited`: how long until the next refresh may run. */
  retryAfterMs?: number;
}

export interface UsageBlock {
  key: string;
  /** Short label ("5h", "Tuần"). */
  short: string;
  /** Full label ("Cửa sổ 5 giờ", "Hạn mức tuần"). */
  label: string;
  /** Verbatim from the CLI; may exceed 100. */
  usedPercent: number;
  /** 0..100, for drawing only. */
  drawPercent: number;
  remainingPercent: number;
  resetsAtMs: number;
  /** The reset time has passed: the percentage is from the previous period. */
  rolledOver: boolean;
  tone: UsageTone;
}

export type UsageState = 'ok' | 'empty' | 'noData' | 'noSubscription' | 'error';
export type UsageOldReason = 'cache' | 'age' | 'error' | 'noData';

export interface UsageModel {
  state: UsageState;
  blocks: UsageBlock[];
  window: UsageBlock | null;
  weekly: UsageBlock | null;
  /** The current block closest to its limit (highest percentage); null when none is current. */
  nearest: UsageBlock | null;
  /** When the host received the observation (`observedAtMs`). */
  observedAtMs: number | null;
  /** When Desktop last asked (`usage/refresh`). */
  checkedAtMs: number | null;
  fromCache: boolean;
  /** Why the figures may be out of date; null when they are current. */
  oldReason: UsageOldReason | null;
  tierName: string | null;
  error: string | null;
  retryAfterMs: number | null;
}

export interface UsageInput {
  usage: unknown;
  fromCache: boolean;
  tierName: string | null;
  check: UsageCheck | null;
}

export function usageTone(pct: number): UsageTone {
  return pct >= USAGE_DANGER_AT ? 'danger' : pct >= USAGE_WARN_AT ? 'warning' : 'normal';
}

/** CSS modifier of `.bar` for a tone. */
export function toneClass(t: UsageTone): '' | 'warning' | 'blocked' {
  return t === 'danger' ? 'blocked' : t === 'warning' ? 'warning' : '';
}

/** "42%", "104%", "12.5%": the CLI's number, never clamped. */
export function fmtPercent(n: number): string {
  return `${Number.isInteger(n) ? n : n.toFixed(1)}%`;
}

const LIMIT_LABEL: Record<string, [string, string]> = {
  weekly: ['Tuần', 'Hạn mức tuần'],
  monthly: ['Tháng', 'Hạn mức tháng'],
  daily: ['Ngày', 'Hạn mức ngày'],
};
const ORDER = ['window', 'weekly', 'monthly'];

/**
 * Every `{usedPercent, resetsAtMs}` block of a `SubscriptionUsage`, in display
 * order: the rolling window, weekly, then any block a newer CLI adds.
 * Malformed blocks are skipped.
 */
export function usageBlocks(usage: unknown, now: number): UsageBlock[] {
  if (!usage || typeof usage !== 'object') return [];
  const keys = Object.keys(usage).sort((a, b) => {
    const ia = ORDER.indexOf(a);
    const ib = ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  const out: UsageBlock[] = [];
  for (const key of keys) {
    const b = (usage as Record<string, any>)[key];
    if (!b || typeof b !== 'object' || !Number.isFinite(b.usedPercent) || !Number.isFinite(b.resetsAtMs) || b.usedPercent < 0) continue;
    let short: string;
    let label: string;
    if (key === 'window') {
      const mins = Number.isFinite(b.windowDurationMins) && b.windowDurationMins > 0 ? b.windowDurationMins : 300;
      short = mins % 60 === 0 ? `${mins / 60}h` : `${mins}m`;
      label = `Cửa sổ ${mins % 60 === 0 ? `${mins / 60} giờ` : `${mins} phút`}`;
    } else {
      [short, label] = LIMIT_LABEL[key] || [key, `Hạn mức ${key}`];
    }
    const used: number = b.usedPercent;
    const rolledOver = b.resetsAtMs <= now;
    out.push({
      key,
      short,
      label,
      usedPercent: used,
      drawPercent: Math.min(100, used),
      remainingPercent: Math.max(0, 100 - used),
      resetsAtMs: b.resetsAtMs,
      rolledOver,
      tone: rolledOver ? 'normal' : usageTone(used),
    });
  }
  return out;
}

/** Highest percentage among current blocks; a tie keeps display order (the window first). */
export function nearestBlock(blocks: UsageBlock[]): UsageBlock | null {
  let best: UsageBlock | null = null;
  for (const b of blocks) if (!b.rolledOver && (!best || b.usedPercent > best.usedPercent)) best = b;
  return best;
}

export function buildUsageModel(i: UsageInput, now = Date.now()): UsageModel {
  const blocks = usageBlocks(i.usage, now);
  const observed = i.usage && typeof i.usage === 'object' ? (i.usage as SubscriptionUsage).observedAtMs : undefined;
  const observedAtMs = Number.isFinite(observed) ? (observed as number) : null;
  const outcome = i.check?.outcome;
  let state: UsageState = 'empty';
  if (blocks.length) state = 'ok';
  else if (outcome === 'noSubscription' || outcome === 'noData' || outcome === 'error') state = outcome;

  let oldReason: UsageOldReason | null = null;
  if (blocks.length) {
    if (i.fromCache) oldReason = 'cache';
    else if (outcome === 'error') oldReason = 'error';
    else if (outcome === 'noData') oldReason = 'noData';
    else if (observedAtMs !== null && now - observedAtMs > USAGE_OLD_AFTER_MS) oldReason = 'age';
  }
  return {
    state,
    blocks,
    window: blocks.find((b) => b.key === 'window') ?? null,
    weekly: blocks.find((b) => b.key === 'weekly') ?? null,
    nearest: nearestBlock(blocks),
    observedAtMs,
    checkedAtMs: i.check?.atMs ?? null,
    fromCache: i.fromCache,
    oldReason,
    tierName: i.tierName,
    error: outcome === 'error' ? i.check?.error || 'Không đọc được hạn mức.' : null,
    retryAfterMs: outcome === 'rateLimited' ? i.check?.retryAfterMs ?? null : null,
  };
}

export const OLD_REASON_TEXT: Record<UsageOldReason, string> = {
  cache: 'Giá trị lưu từ lần chạy trước, chưa làm mới được.',
  error: 'Lần làm mới gần nhất bị lỗi.',
  noData: 'Lần kiểm tra gần nhất máy chủ không gửi số liệu.',
  age: `Số liệu đã hơn ${USAGE_OLD_AFTER_MS / 60_000} phút.`,
};

/** User-facing text for a `usage/refresh` error (`usageRefresh*` kinds, docs/cli-compat.md). */
export function refreshErrorText(e: RpcErrorShape, fallback: (e: RpcErrorShape) => string = (x) => x.message): string {
  const kind = e.data?.kind;
  if (kind === 'usageRefreshFailed') {
    const fk = e.data?.failureKind;
    if (fk === 'transient') return 'Không kết nối được máy chủ hạn mức (lỗi mạng hoặc máy chủ tạm thời). Thử lại sau.';
    if (fk === 'credential_rejected') return 'Thông tin đăng nhập bị từ chối. Hãy đăng nhập lại.';
    if (fk === 'payment_subscription_required') return 'Tài khoản chưa có gói đăng ký.';
    return `Máy chủ không trả hạn mức${typeof fk === 'string' && fk ? ` (${fk})` : ''}.`;
  }
  if (kind === 'usageRefreshUnavailable') return 'Muse CLI hiện không làm mới được hạn mức.';
  if (kind === 'transport') return 'Mất kết nối với Muse CLI.';
  return fallback(e);
}

export interface RefreshClassified {
  check: UsageCheck;
  usage?: SubscriptionUsage;
  tierName?: string;
}

/**
 * Classifies a `usage/refresh` answer. `subscriptionActive: false` without
 * `usage` is "no subscription"; `true` (or absent) without `usage` is "no
 * usage data", never "no allowance".
 */
export function classifyRefresh(o: RpcOutcome<UsageRefreshResult>, now: number, fallback?: (e: RpcErrorShape) => string): RefreshClassified {
  if (!o.ok) {
    if (o.error.data?.kind === 'usageRefreshRateLimited') {
      const ms = o.error.data.retryAfterMs;
      return { check: { atMs: now, outcome: 'rateLimited', retryAfterMs: typeof ms === 'number' && ms > 0 ? ms : undefined } };
    }
    return { check: { atMs: now, outcome: 'error', error: refreshErrorText(o.error, fallback) } };
  }
  const r = o.result || {};
  const tierName = typeof r.tierName === 'string' && r.tierName ? r.tierName : undefined;
  if (r.usage) return { check: { atMs: now, outcome: 'data' }, usage: r.usage, tierName };
  return { check: { atMs: now, outcome: r.subscriptionActive === false ? 'noSubscription' : 'noData' }, tierName };
}

// ---------------------------------------------------------------------------
// Time, in the user's time zone
// ---------------------------------------------------------------------------

export function userTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

interface Parts {
  y: number;
  mo: number;
  d: number;
  h: number;
  mi: number;
  wd: number;
}

const WEEKDAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAY_VI = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

function parts(ms: number, timeZone: string): Parts {
  const f = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', weekday: 'short', hourCycle: 'h23' });
  const p: Record<string, string> = {};
  for (const x of f.formatToParts(new Date(ms))) p[x.type] = x.value;
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, wd: WEEKDAY_EN.indexOf(p.weekday) };
}

const two = (n: number) => String(n).padStart(2, '0');
const sameDay = (a: Parts, b: Parts) => a.y === b.y && a.mo === b.mo && a.d === b.d;

/** "14:30 hôm nay", "09:00 ngày mai", "Thứ Hai 25/12 09:00" (another year: "… 25/12/2027 09:00"). */
export function clockLabel(ms: number, timeZone: string, now = Date.now()): string {
  const t = parts(ms, timeZone);
  const hm = `${two(t.h)}:${two(t.mi)}`;
  const today = parts(now, timeZone);
  if (sameDay(t, today)) return `${hm} hôm nay`;
  if (sameDay(t, parts(now + 86_400_000, timeZone))) return `${hm} ngày mai`;
  if (sameDay(t, parts(now - 86_400_000, timeZone))) return `${hm} hôm qua`;
  const date = t.y === today.y ? `${two(t.d)}/${two(t.mo)}` : `${two(t.d)}/${two(t.mo)}/${t.y}`;
  return `${WEEKDAY_VI[t.wd] ?? ''} ${date} ${hm}`.trim();
}

/** "UTC+07:00" for `timeZone` at instant `ms`. */
export function utcOffset(ms: number, timeZone: string): string {
  const t = parts(ms, timeZone);
  const local = Date.UTC(t.y, t.mo - 1, t.d, t.h, t.mi);
  const mins = Math.round((local - Math.floor(ms / 60_000) * 60_000) / 60_000);
  const sign = mins < 0 ? '-' : '+';
  const a = Math.abs(mins);
  return `UTC${sign}${two(Math.floor(a / 60))}:${two(a % 60)}`;
}

/** "Asia/Ho_Chi_Minh (UTC+07:00)". */
export function timeZoneLabel(ms: number, timeZone: string): string {
  return `${timeZone} (${utcOffset(ms, timeZone)})`;
}

/** Screen-reader text of the ring. */
export function ringLabel(m: UsageModel, until: (ms: number) => string): string {
  const n = m.nearest;
  if (!n) return 'Mức sử dụng: chưa có số liệu. Bấm để xem chi tiết.';
  const old = m.oldReason ? ', dữ liệu cũ' : '';
  return `Mức sử dụng: ${n.label} đã dùng ${fmtPercent(n.usedPercent)}, đặt lại sau ${until(n.resetsAtMs)}${old}. Bấm để xem chi tiết.`;
}
