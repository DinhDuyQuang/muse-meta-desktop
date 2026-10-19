import type { MuseApi, RpcOutcome } from '../shared/ipc';

declare global {
  interface Window {
    muse: MuseApi;
  }
}

export const muse: MuseApi = window.muse;

/** Read-only MSP call (never needs a user gesture). */
export function read<T>(method: string, params?: unknown): Promise<RpcOutcome<T>> {
  return muse.msp.call<T>(method, params);
}

/** MSP call made directly from a user action (click/submit). */
export function act<T>(method: string, params?: unknown, timeoutMs?: number): Promise<RpcOutcome<T>> {
  return muse.msp.call<T>(method, params, { userGesture: true, timeoutMs });
}
