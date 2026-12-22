/**
 * Capability registry: which MSP methods of METHOD_POLICY the connected
 * Muse CLI can serve, and why a method is off.
 *
 * Built once per host start from the CLI version (`initialize.serverInfo`)
 * and the granted capabilities, then narrowed at run time when the host
 * answers `-32601 methodNotFound` (a method missing in this build, or one
 * behind a rollout gate that is off, `data.gate`). The main process refuses
 * a disabled method without calling the CLI; the renderer disables its
 * buttons with the reason (`useCapability`). Pure: no Electron, no Node APIs.
 */
import { METHOD_POLICY } from './method-policy';
import type { RpcErrorShape } from './ipc';

/** Oldest CLI the app supports (below it: warning in Settings ▸ Chẩn đoán). */
export const MIN_CLI_VERSION = '1.4.28';
/** Newest CLI the app was tested against (docs/cli-compat.md). */
export const TESTED_CLI_VERSION = '1.5.1';
/** CLI that `src/shared/msp/msp.d.ts` was generated from (its `// Muse CLI:` header). */
export const SCHEMA_CLI_VERSION = '1.5.1-R11278.1';

/**
 * Methods of METHOD_POLICY that the oldest supported CLI (1.4.28) lacks, with
 * the first surveyed version that has them. 1.5.0 was never surveyed, so the
 * gate is the verified 1.5.1 (Task 2, `npm run msp:diff`).
 */
export const METHOD_SINCE: Record<string, string> = {
  'session/setDeveloperPrompt': '1.5.1',
  'session/setModelFallback': '1.5.1',
  'skill/reload': '1.5.1',
  'bundledSkills/list': '1.5.1',
  'bundledSkills/readFile': '1.5.1',
  'plugin/marketplaceList': '1.5.1',
};

/** Capability the connection must hold (`initialize.grantedCapabilities`) to call a method. */
export const METHOD_REQUIRES: Record<string, string> = {
  'session/userShell': 'userShell',
  'session/rename': 'sessionRename',
  'feedback/submit': 'feedback',
  'bundledSkills/list': 'bundledSkills',
  'bundledSkills/readFile': 'bundledSkills',
};

/**
 * `tested`: the tested version. `supported`: between the minimum and the tested
 * version. `newer`: newer than tested (additive schema changes are tolerated).
 * `tooOld`: below the minimum. `unknown`: no parsable version.
 */
export type VersionStatus = 'tested' | 'supported' | 'newer' | 'tooOld' | 'unknown';

export type UnavailableSource = 'version' | 'capability' | 'runtime' | 'test';

export interface MethodUnavailable {
  available: false;
  /** Vietnamese, shown as the tooltip/hint of a disabled control. */
  reason: string;
  source: UnavailableSource;
  /** Rollout gate the host named on its `methodNotFound` answer. */
  gate?: string;
}

export type MethodSupport = { available: true } | MethodUnavailable;

export interface CapabilitySnapshot {
  /** `serverInfo.version` of the connected CLI. */
  cliVersion: string | null;
  versionStatus: VersionStatus;
  minVersion: string;
  testedVersion: string;
  schemaVersion: string;
  granted: string[];
  /** Methods the app will not call on this host; absent = available. */
  disabled: Record<string, MethodUnavailable>;
}

const AVAILABLE: MethodSupport = Object.freeze({ available: true }) as MethodSupport;

/** `1.5.1-R11278.1` → [1, 5, 1]; null when there is no `x.y.z`. */
export function parseVersion(v: string | null | undefined): [number, number, number] | null {
  const m = typeof v === 'string' ? v.match(/(\d+)\.(\d+)\.(\d+)/) : null;
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Compares the `x.y.z` part; null when either side has none. */
export function compareVersions(a: string | null | undefined, b: string | null | undefined): number | null {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  return 0;
}

export function versionStatus(v: string | null | undefined): VersionStatus {
  const min = compareVersions(v, MIN_CLI_VERSION);
  const tested = compareVersions(v, TESTED_CLI_VERSION);
  if (min === null || tested === null) return 'unknown';
  if (min < 0) return 'tooOld';
  if (tested === 0) return 'tested';
  return tested > 0 ? 'newer' : 'supported';
}

export const VERSION_STATUS_LABEL: Record<VersionStatus, string> = {
  tested: 'Đã kiểm thử',
  supported: 'Được hỗ trợ',
  newer: 'Mới hơn bản đã kiểm thử',
  tooOld: 'Cũ hơn bản tối thiểu',
  unknown: 'Không rõ phiên bản',
};

export const SOURCE_LABEL: Record<UnavailableSource, string> = {
  version: 'Phiên bản CLI',
  capability: 'Quyền kết nối',
  runtime: 'CLI từ chối',
  test: 'Kiểm thử',
};

export interface BuildInput {
  cliVersion: string | null | undefined;
  granted: readonly string[] | null | undefined;
  /** Verification hook only (MUSE_DESKTOP_TEST_DISABLE_METHODS). */
  forceDisabled?: readonly string[];
}

export function buildCapabilities({ cliVersion, granted, forceDisabled = [] }: BuildInput): CapabilitySnapshot {
  const version = typeof cliVersion === 'string' && cliVersion ? cliVersion : null;
  const grants = Array.isArray(granted) ? granted.filter((g): g is string => typeof g === 'string') : [];
  const disabled: Record<string, MethodUnavailable> = {};
  for (const method of Object.keys(METHOD_POLICY)) {
    const since = METHOD_SINCE[method];
    const cmp = since ? compareVersions(version, since) : null;
    const cap = METHOD_REQUIRES[method];
    if (forceDisabled.includes(method)) {
      disabled[method] = { available: false, source: 'test', reason: 'Tắt bởi MUSE_DESKTOP_TEST_DISABLE_METHODS (chỉ dùng khi kiểm thử).' };
    } else if (since && cmp !== null && cmp < 0) {
      disabled[method] = { available: false, source: 'version', reason: `Cần Muse CLI ${since} trở lên (đang dùng ${version}).` };
    } else if (cap && !grants.includes(cap)) {
      disabled[method] = { available: false, source: 'capability', reason: `Muse CLI không cấp quyền ${cap} cho kết nối này.` };
    }
  }
  return {
    cliVersion: version,
    versionStatus: versionStatus(version),
    minVersion: MIN_CLI_VERSION,
    testedVersion: TESTED_CLI_VERSION,
    schemaVersion: SCHEMA_CLI_VERSION,
    granted: grants,
    disabled,
  };
}

/** The host does not serve the method: `-32601`, or `data.kind: methodNotFound`. */
export function isMethodNotFound(e: RpcErrorShape | null | undefined): boolean {
  return !!e && (e.code === -32601 || e.data?.kind === 'methodNotFound');
}

/**
 * Narrows the registry after the host answered `methodNotFound` for `method`.
 * Returns the same snapshot when nothing changes (not that error, or the
 * method is already off), so callers can skip the update event.
 */
export function noteMethodNotFound(snap: CapabilitySnapshot, method: string, e: RpcErrorShape): CapabilitySnapshot {
  if (!isMethodNotFound(e) || snap.disabled[method]) return snap;
  const gate = typeof e.data?.gate === 'string' && e.data.gate ? e.data.gate : undefined;
  const entry: MethodUnavailable = gate
    ? { available: false, source: 'runtime', gate, reason: `Tính năng "${gate}" đang tắt trên Muse CLI này (rollout gate).` }
    : { available: false, source: 'runtime', reason: `${snap.cliVersion ? `Muse CLI ${snap.cliVersion}` : 'Muse CLI đang chạy'} không có phương thức này.` };
  return { ...snap, disabled: { ...snap.disabled, [method]: entry } };
}

/**
 * Whether `method` can be called. No snapshot (host not ready) counts as
 * available: the host-ready check answers first. Returns stable objects, so
 * it is safe inside a store selector.
 */
export function methodSupport(snap: CapabilitySnapshot | null | undefined, method: string): MethodSupport {
  return snap?.disabled[method] ?? AVAILABLE;
}
