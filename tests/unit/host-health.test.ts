import { describe, expect, it } from 'vitest';
import {
  HEARTBEAT_IDLE_MS,
  HEARTBEAT_METHOD,
  heartbeatDue,
  lostRequestError,
  methodTimeoutMs,
  RECONNECT_MAX_ATTEMPTS,
  reconnectDelayMs,
  reconnectGaveUpMessage,
} from '../../src/shared/host-health';
import { classify } from '../../src/shared/method-policy';

describe('reconnect backoff', () => {
  it('doubles from 1 s up to the 30 s cap, six attempts', () => {
    const delays = Array.from({ length: RECONNECT_MAX_ATTEMPTS }, (_, i) => reconnectDelayMs(i + 1));
    expect(RECONNECT_MAX_ATTEMPTS).toBe(6);
    expect(delays).toEqual([1_000, 2_000, 4_000, 8_000, 16_000, 30_000]);
  });

  it('stops after the last attempt and rejects nonsense', () => {
    expect(reconnectDelayMs(RECONNECT_MAX_ATTEMPTS + 1)).toBeNull();
    expect(reconnectDelayMs(0)).toBeNull();
    expect(reconnectDelayMs(-1)).toBeNull();
    expect(reconnectDelayMs(1.5)).toBeNull();
  });

  it('gives guidance once it gives up', () => {
    const m = reconnectGaveUpMessage('muse serve đã dừng (exit 1)');
    expect(m).toContain('exit 1');
    expect(m).toContain(`${RECONNECT_MAX_ATTEMPTS} lần`);
    expect(m).toContain('muse --version');
    expect(m).toContain('Thử lại');
  });
});

describe('heartbeat', () => {
  it('uses a read-only method that needs no quota', () => {
    expect(classify(HEARTBEAT_METHOD)).toBe('read');
  });

  it('probes only an idle connection', () => {
    const now = 1_000_000;
    expect(heartbeatDue(now, now - HEARTBEAT_IDLE_MS, 0)).toBe(true);
    expect(heartbeatDue(now, now - HEARTBEAT_IDLE_MS - 5_000, 0)).toBe(true);
    // Recent traffic either way: not idle.
    expect(heartbeatDue(now, now - HEARTBEAT_IDLE_MS + 1, 0)).toBe(false);
    // A request in flight (a long session/resume, or the previous probe): never stack probes.
    expect(heartbeatDue(now, now - 10 * HEARTBEAT_IDLE_MS, 1)).toBe(false);
  });
});

describe('per-method timeouts', () => {
  it('keeps in-memory reads short and long loads long', () => {
    expect(methodTimeoutMs('usage/read')).toBe(15_000);
    expect(methodTimeoutMs('session/read')).toBe(120_000);
    expect(methodTimeoutMs('session/resume')).toBe(180_000);
    expect(methodTimeoutMs('account/loginStart')).toBe(300_000);
  });

  it('falls back to the method class', () => {
    expect(methodTimeoutMs('model/list')).toBe(60_000);
    expect(methodTimeoutMs('turn/start')).toBe(120_000);
    expect(methodTimeoutMs('settings/writeMany')).toBe(120_000);
    expect(methodTimeoutMs('not/listed')).toBe(60_000);
  });
});

describe('requests without an answer', () => {
  it('a read is a plain transport error', () => {
    const e = lostRequestError('session/list', 'lost');
    expect(e.data?.kind).toBe('transport');
    expect(e.message).toContain('session/list');
  });

  it('a write that may have landed is outcomeUnknown and is never re-sent', () => {
    for (const method of ['turn/start', 'session/start', 'approval/decide', 'settings/writeValue', 'session/userShell']) {
      for (const phase of ['lost', 'timeout'] as const) {
        const e = lostRequestError(method, phase, 120_000);
        expect(e.data?.kind, `${method} ${phase}`).toBe('outcomeUnknown');
        expect(e.data?.method).toBe(method);
        expect(e.message).toContain('không rõ');
        expect(e.message).toContain('không tự gửi lại');
      }
    }
    expect(lostRequestError('turn/start', 'timeout', 120_000).message).toContain('120 giây');
  });

  it('a frame that never left is a transport error even for writes', () => {
    const e = lostRequestError('turn/start', 'notSent');
    expect(e.data).toMatchObject({ kind: 'transport', phase: 'notSent' });
    expect(e.message).toContain('Chưa gửi');
  });
});
