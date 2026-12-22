import { classify, type MethodClass } from './method-policy';
import type { RpcErrorShape } from './ipc';

/**
 * Rules that keep the `muse serve` connection healthy (pure, unit-tested):
 * per-method timeouts, the idle heartbeat, the reconnect backoff, and what a
 * request that lost its connection means for the caller.
 */

// --- reconnect -----------------------------------------------------------

/** Automatic attempts after the host died unexpectedly, before the app asks the user. */
export const RECONNECT_MAX_ATTEMPTS = 6;
const RECONNECT_FIRST_MS = 1_000;
const RECONNECT_CAP_MS = 30_000;

/** Wait before attempt `attempt` (1-based): 1, 2, 4, 8, 16, 30 s. `null` once the attempts are used up. */
export function reconnectDelayMs(attempt: number): number | null {
  if (!Number.isInteger(attempt) || attempt < 1 || attempt > RECONNECT_MAX_ATTEMPTS) return null;
  return Math.min(RECONNECT_CAP_MS, RECONNECT_FIRST_MS * 2 ** (attempt - 1));
}

// --- heartbeat -----------------------------------------------------------

/**
 * Liveness probe: `usage/read` returns the host's last usage observation
 * from memory (no provider call, no model, no quota).
 */
export const HEARTBEAT_METHOD = 'usage/read';
/** How often the idle check runs. */
export const HEARTBEAT_TICK_MS = 5_000;
/** A probe goes out once nothing has moved on the connection for this long. */
export const HEARTBEAT_IDLE_MS = 30_000;
export const HEARTBEAT_TIMEOUT_MS = 10_000;
/** Consecutive unanswered probes after which the host counts as hung and is restarted. */
export const HEARTBEAT_MAX_MISSES = 2;

/** Probe only when idle: no request in flight and no frame either way for `HEARTBEAT_IDLE_MS`. */
export function heartbeatDue(now: number, lastActivityAt: number, pending: number): boolean {
  return pending === 0 && now - lastActivityAt >= HEARTBEAT_IDLE_MS;
}

// --- timeouts ------------------------------------------------------------

const CLASS_TIMEOUT_MS: Record<MethodClass, number> = {
  read: 60_000,
  session: 120_000,
  'config-write': 120_000,
  'model-usage': 120_000,
  'local-exec': 120_000,
};

/** Methods whose answer is known to come faster or slower than their class's. */
const METHOD_TIMEOUT_MS: Record<string, number> = {
  // In-memory reads.
  'usage/read': 15_000,
  'account/read': 15_000,
  'settings/read': 15_000,
  'settings/readSchema': 15_000,
  'permissionProfile/list': 15_000,
  'approval/listPending': 15_000,
  'view/subscribe': 15_000,
  'view/unsubscribe': 15_000,
  // Long histories.
  'session/read': 120_000,
  'view/page': 120_000,
  // Loading a session replays its log.
  'session/resume': 180_000,
  'session/fork': 180_000,
  'session/sideChat': 180_000,
  // The browser login can take a while.
  'account/loginStart': 300_000,
};

/** Timeout for one call when the caller gives none. */
export function methodTimeoutMs(method: string): number {
  return METHOD_TIMEOUT_MS[method] ?? CLASS_TIMEOUT_MS[classify(method) ?? 'read'];
}

// --- lost requests -------------------------------------------------------

/**
 * How a request failed without an answer from the CLI.
 * `notSent`: the connection was already gone, the frame never left.
 * `lost`: the host exited after the frame was written.
 * `timeout`: no answer in time (the host may still act on it).
 */
export type LostPhase = 'notSent' | 'lost' | 'timeout';

/**
 * Error shape for a request that got no answer. Reads are plain transport
 * errors (repeating them is harmless). Anything else may have taken effect,
 * so it is reported as `outcomeUnknown`: the app never sends it again by
 * itself, and the user checks the session first.
 */
export function lostRequestError(method: string, phase: LostPhase, timeoutMs?: number): RpcErrorShape {
  if (phase === 'notSent') {
    return { code: -3, message: `Chưa gửi ${method}: mất kết nối với Muse CLI.`, data: { kind: 'transport', phase, method } };
  }
  const why = phase === 'timeout' ? `Muse CLI không trả lời sau ${Math.round((timeoutMs ?? 0) / 1000)} giây` : 'mất kết nối với Muse CLI';
  if (classify(method) === 'read') {
    return { code: -3, message: `${method}: ${why}.`, data: { kind: 'transport', phase, method } };
  }
  return {
    code: -4,
    message: `${method}: ${why} nên không rõ thao tác đã được thực hiện hay chưa. Desktop không tự gửi lại; khi Muse CLI sẵn sàng, xem lại session trước khi thử lại.`,
    data: { kind: 'outcomeUnknown', phase, method },
  };
}

/** Shown when the automatic attempts are used up. */
export function reconnectGaveUpMessage(reason: string): string {
  return (
    `Muse CLI dừng đột ngột (${reason}) và Desktop đã thử kết nối lại ${RECONNECT_MAX_ATTEMPTS} lần không được. ` +
    'Hãy kiểm tra: chạy "muse --version" trong terminal; đăng nhập lại bằng "muse login" nếu CLI báo hết phiên; xem log bên dưới; rồi bấm "Thử lại".'
  );
}
