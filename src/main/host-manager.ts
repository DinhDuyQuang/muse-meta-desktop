import { app } from 'electron';
import { homedir } from 'node:os';
import { EventEmitter } from 'node:events';
import type { InitializeResult } from '../shared/msp/msp';
import type { ActivityEntry, CliInfo, DockerStatus, HostState, RpcOutcome } from '../shared/ipc';
import { BLOCKED_METHODS, classify } from '../shared/method-policy';
import { buildCapabilities, noteMethodNotFound, type CapabilitySnapshot } from '../shared/capabilities';
import { locateCli, readReleaseInfo } from './cli-locator';
import { MspClient, RpcError, TransportError, type SpawnSpec } from './msp-client';
import type { WssTransport } from './msp-transport';
import {
  HEARTBEAT_IDLE_MS,
  HEARTBEAT_MAX_MISSES,
  HEARTBEAT_METHOD,
  HEARTBEAT_TICK_MS,
  HEARTBEAT_TIMEOUT_MS,
  heartbeatDue,
  lostRequestError,
  methodTimeoutMs,
  RECONNECT_MAX_ATTEMPTS,
  reconnectDelayMs,
  reconnectGaveUpMessage,
} from '../shared/host-health';
import { redact } from '../shared/redact';
import { auditForMethod, type AuditFacts } from '../shared/audit';
import { getPrefs, setPrefs } from './prefs';
import { mapInboundValue, mapOutboundParams } from '../shared/path-map';
import { CONTAINER_HOME, containerName, dockerCli, dockerExe, dockerStatus } from './docker';

/**
 * Owns the single `muse serve` host the desktop app talks to.
 *
 * Starting the host only performs the MSP handshake (`initialize` +
 * `initialized`). No session is loaded and no model call is made until the
 * user acts.
 *
 * Staying up (src/shared/host-health.ts): an idle heartbeat (`usage/read`,
 * no quota) detects a hung host; a host that exits or hangs on its own is
 * started again with backoff (state `reconnecting`, up to 6 attempts). A
 * stop the user asked for is never undone. Requests in flight when the host
 * goes are failed, never re-sent: writes come back as `outcomeUnknown`.
 */

const clientInfo = () => ({ name: 'muse_desktop', title: 'Muse Desktop', version: app.getVersion() });
const REQUESTED_CAPABILITIES = ['userShell', 'sessionListStream', 'sessionRename', 'feedback'];
const MAX_ACTIVITY = 500;
/** Methods whose result session is loaded on this host afterwards. */
const LOADING_METHODS = new Set(['session/start', 'session/resume', 'session/fork', 'session/sideChat', 'session/rewindAttach']);

/** Verification only: methods to treat as unsupported (comma-separated; never set by the app itself). */
function testDisabledMethods(): string[] {
  return (process.env.MUSE_DESKTOP_TEST_DISABLE_METHODS || '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
}

function hostEnv(info: CliInfo, direct: boolean, extra?: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, ...(extra || {}) };
  // Never leak Electron's own runtime switches into the CLI.
  for (const k of Object.keys(env)) if (k.startsWith('ELECTRON_')) delete env[k];
  // Verification only: point the CLI at a throwaway data home (never set by the app itself).
  if (process.env.MUSE_DESKTOP_TEST_DATA_HOME) env.XDG_DATA_HOME = process.env.MUSE_DESKTOP_TEST_DATA_HOME;
  if (direct) {
    // Same variable the official launcher exports before exec'ing the binary.
    const rel = readReleaseInfo(info);
    if (rel) env.MUSE_RELEASE_INFO = rel;
    else delete env.MUSE_RELEASE_INFO;
  }
  return env;
}

function hostArgs(): string[] {
  const f = getPrefs().hostFlags;
  const args = ['serve'];
  // Verification only: deterministic echo provider + memory-only sessions
  // (no model call, nothing written to the user's session store).
  if (process.env.MUSE_DESKTOP_TEST_ECHO === '1') {
    args.push('--provider', 'echo');
    // With an isolated data home the sessions can be durable (needed to test deletion).
    if (!process.env.MUSE_DESKTOP_TEST_DATA_HOME) args.push('--no-session-log');
  }
  if (f.trustWorkspace) args.push('--trust-workspace');
  if (f.disableSandbox) args.push('--disable-sandbox');
  if (f.sandboxNetwork) args.push('--sandbox-network', f.sandboxNetwork);
  return args;
}

export function buildSpawnSpec(info: CliInfo, args: string[], cwd: string, extra?: Record<string, string>): SpawnSpec | null {
  if (info.source === 'docker') {
    // docker exec -i keeps stdin open for MSP's JSON-RPC over stdio; no shell, fixed argv.
    if (!info.container) return null;
    return { command: dockerExe(), args: ['exec', '-i', '-w', CONTAINER_HOME, info.container, 'muse', ...args], cwd, env: hostEnv(info, false, extra) };
  }
  const wantLauncher = getPrefs().launchMode === 'launcher';
  const useLauncher = (wantLauncher && !!info.launcherPath) || (!info.binaryPath && !!info.launcherPath);
  if (useLauncher && info.launcherPath) {
    // cmd.exe /s /c ""C:\...\muse.cmd" serve ..." — args are fixed flags, no user text.
    const line = `/d /s /c ""${info.launcherPath}" ${args.join(' ')}"`;
    return { command: process.env.ComSpec || 'cmd.exe', args: [line], cwd, env: hostEnv(info, false, extra), verbatim: true };
  }
  if (info.binaryPath) return { command: info.binaryPath, args, cwd, env: hostEnv(info, true, extra) };
  return null;
}

export class HostManager extends EventEmitter {
  private extraEnvFn: () => Record<string, string> = () => ({});
  private remoteTransportFn: (() => Promise<WssTransport>) | null = null;

  setExtraEnv(fn: () => Record<string, string>): void {
    this.extraEnvFn = fn;
  }

  setRemoteTransport(fn: () => Promise<WssTransport>): void {
    this.remoteTransportFn = fn;
  }
  private client: MspClient | null = null;
  private state: HostState = { status: 'idle' };
  private starting: Promise<HostState> | null = null;
  private activityLog: ActivityEntry[] = [];
  private bootLog: string[] = [];
  private caps: CapabilitySnapshot | null = null;
  /** Set while the host is being brought back after an unexpected exit. */
  private reconnect: { attempt: number; reason: string; log: string[]; cli?: CliInfo; timer: NodeJS.Timeout | null } | null = null;
  private heartbeat: NodeJS.Timeout | null = null;
  private heartbeatMisses = 0;

  getState(): HostState {
    return this.state;
  }

  /** What the connected CLI serves (null while no host is ready). */
  get capabilities(): CapabilitySnapshot | null {
    return this.caps;
  }

  private setCaps(c: CapabilitySnapshot | null): void {
    this.caps = c;
    this.emit('capabilities', c);
  }

  get activity(): ActivityEntry[] {
    return this.activityLog;
  }

  get stderr(): string[] {
    return this.client ? [...this.client.stderr] : [...this.bootLog];
  }

  private setState(s: HostState): void {
    this.state = s;
    this.emit('state', s);
  }

  /**
   * State reached by a start attempt. During a reconnect the UI keeps showing
   * `reconnecting` instead of `starting`/`error`; the reconnect loop decides
   * what comes next.
   */
  private publish(s: HostState): HostState {
    if (this.reconnect && (s.status === 'starting' || s.status === 'error')) return s;
    this.setState(s);
    return s;
  }

  start(): Promise<HostState> {
    if (this.state.status === 'ready') return Promise.resolve(this.state);
    if (this.starting) return this.starting;
    this.starting = this.doStart().finally(() => {
      this.starting = null;
    });
    return this.starting;
  }

  /**
   * Docker runtime: Windows folders mounted into the container. While set,
   * every MSP call and event is path-mapped (E:\x <-> /host/e/x).
   */
  private mounts: string[] | null = null;

  private async doStart(): Promise<HostState> {
    this.bootLog = [];
    this.mounts = null;
    this.publish({ status: 'starting', log: [] });
    let found: CliInfo | null = null;
    let st: DockerStatus | null = null;
    if (getPrefs().runtime === 'local') {
      found = await locateCli(getPrefs().cliPathOverride);
      if (!found.found) {
        // No CLI on this machine: a Muse CLI container (running or stopped)
        // means the person uses the Docker runtime, so switch to it. An
        // explicit CLI path is a deliberate choice and is left alone.
        if (!getPrefs().cliPathOverride) st = await dockerStatus();
        if (st && (st.state === 'running' || st.state === 'container-stopped')) {
          setPrefs({ runtime: 'docker' });
          this.emit('runtimeSwitched', st.container);
        } else {
          const docker = st && st.state !== 'docker-missing' ? st.state : undefined;
          return this.publish({ status: 'cli-missing', cli: found, docker });
        }
      }
    }
    if (getPrefs().runtime === 'docker') {
      if (!st) st = await dockerStatus();
      found = dockerCli();
      if (st.state !== 'running') return this.publish({ status: 'error', message: redact(st.message), log: [], cli: found });
      this.mounts = st.mounts;
    }
    if (getPrefs().runtime === 'remote') {
      found = { found: true, source: 'remote', notes: ['Kết nối qua WSS Gateway (muse-host).'] };
    }
    if (!found) return this.state;
    let cli: CliInfo = found;
    const isRemote = getPrefs().runtime === 'remote';
    const spec = isRemote ? null : buildSpawnSpec(cli, hostArgs(), homedir(), this.extraEnvFn());
    if (!isRemote && !spec) return this.publish({ status: 'cli-missing', cli });
    const client = new MspClient();
    this.client = client;
    client.on('stderr', (line: string) => {
      if (this.state.status === 'starting' || this.state.status === 'reconnecting') this.bootLog.push(line);
      if (this.state.status === 'starting') this.setState({ status: 'starting', log: [...this.bootLog].slice(-30) });
    });
    this.loaded.clear();
    client.on('notification', (method: string, params: unknown) => {
      if (method === 'session/closed') this.loaded.delete(String((params as { sessionId?: unknown } | null)?.sessionId ?? ''));
      this.emit('notification', method, this.inbound(params));
    });
    client.on('serverRequest', (method: string, params: unknown, id: unknown) => {
      // MSP: the response is a presentation receipt only. Decisions travel as
      // approval/decide or userInput/answer once the user acts.
      client.respond(id, {});
      this.emit('serverRequest', method, this.inbound(params));
    });
    client.on('exit', (code: number | null) => {
      if (this.client !== client) return;
      this.client = null;
      this.stopHeartbeat();
      this.setCaps(null);
      const log = [...client.stderr].slice(-40);
      const reason = `muse serve đã dừng (exit ${code ?? 'null'})`;
      // Died on its own while serving (stop() detaches the client first, so a user stop never lands here).
      if (this.state.status === 'ready') this.scheduleReconnect(reason, log, cli);
      else if (this.state.status === 'starting') this.setState({ status: 'error', message: reason, log, cli });
    });

    try {
      if (isRemote) {
        if (!this.remoteTransportFn) throw new Error('Chưa cấu hình RemoteManager.');
        const wss = await this.remoteTransportFn();
        client.startWithTransport(wss);
      } else {
        client.start(spec!);
      }
      // Launcher mode can download an update before serving; allow time.
      const init = await client.request<InitializeResult>(
        'initialize',
        {
          clientInfo: clientInfo(),
          capabilities: { experimentalApi: true, requestedCapabilities: REQUESTED_CAPABILITIES, userInputDialogs: true },
        },
        10 * 60_000,
      );
      client.notify('initialized');
      if (cli.source === 'docker' || cli.source === 'remote') cli = { ...cli, version: init.serverInfo.version };
      // Registry first, so a renderer that reads it on `ready` sees this host's.
      this.setCaps(buildCapabilities({ cliVersion: init.serverInfo?.version, granted: init.grantedCapabilities, forceDisabled: testDisabledMethods() }));
      this.startHeartbeat(client);
      this.setState({ status: 'ready', init, cli, startedAt: Date.now() });
      return this.state;
    } catch (e) {
      const message = redact(e instanceof Error ? e.message : String(e));
      const log = [...client.stderr].slice(-40);
      await client.stop(1000);
      if (this.client === client) this.client = null;
      return this.publish({ status: 'error', message, log, cli });
    }
  }

  async stop(): Promise<void> {
    // A stop the user asked for (or app quit, or a restart) ends any reconnect loop.
    this.cancelReconnect();
    this.stopHeartbeat();
    const c = this.client;
    this.client = null;
    if (c) await c.stop();
    this.setCaps(null);
    this.setState({ status: 'idle' });
  }

  async restart(): Promise<HostState> {
    await this.stop();
    return this.start();
  }

  // --- reconnect ---------------------------------------------------------

  private cancelReconnect(): void {
    if (this.reconnect?.timer) clearTimeout(this.reconnect.timer);
    this.reconnect = null;
  }

  /** Waits out the backoff for the next attempt, or gives up after the last one. */
  private scheduleReconnect(reason: string, log: string[], cli?: CliInfo): void {
    const attempt = (this.reconnect?.attempt ?? 0) + 1;
    const delay = reconnectDelayMs(attempt);
    const at = Date.now();
    if (delay === null) {
      this.cancelReconnect();
      this.record({ at, method: 'host:reconnect', cls: 'read', ok: false, ms: 0, error: `Dừng thử lại sau ${RECONNECT_MAX_ATTEMPTS} lần: ${reason}` });
      this.setState({ status: 'error', message: reconnectGaveUpMessage(reason), log, cli });
      return;
    }
    const timer = setTimeout(() => void this.attemptReconnect(), delay);
    this.reconnect = { attempt, reason, log, cli, timer };
    this.record({ at, method: 'host:reconnect', cls: 'read', ok: false, ms: 0, error: `Lần ${attempt}/${RECONNECT_MAX_ATTEMPTS} sau ${delay / 1000} giây: ${reason}` });
    this.setState({ status: 'reconnecting', attempt, maxAttempts: RECONNECT_MAX_ATTEMPTS, nextRetryAt: at + delay, reason, log, cli });
  }

  private async attemptReconnect(): Promise<void> {
    const r = this.reconnect;
    if (!r) return;
    r.timer = null;
    const t0 = Date.now();
    this.setState({ status: 'reconnecting', attempt: r.attempt, maxAttempts: RECONNECT_MAX_ATTEMPTS, nextRetryAt: null, reason: r.reason, log: r.log, cli: r.cli });
    const s = await this.start();
    // Stopped or restarted by the user meanwhile: that action owns the state now.
    if (this.reconnect !== r) return;
    if (s.status === 'error') {
      this.scheduleReconnect(s.message, s.log, s.cli ?? r.cli);
      return;
    }
    this.reconnect = null;
    if (s.status === 'ready') this.record({ at: t0, method: 'host:reconnect', cls: 'read', ok: true, ms: Date.now() - t0 });
    // cli-missing (CLI uninstalled meanwhile) ends the loop; nothing should leave it stuck in `reconnecting`.
    else this.setState(s.status === 'reconnecting' ? { status: 'error', message: reconnectGaveUpMessage(r.reason), log: r.log, cli: r.cli } : s);
  }

  // --- heartbeat ---------------------------------------------------------

  private stopHeartbeat(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
    this.heartbeatMisses = 0;
  }

  /** Probes an idle host; a host that stops answering is killed, and its exit starts the reconnect. */
  private startHeartbeat(client: MspClient): void {
    this.stopHeartbeat();
    this.heartbeat = setInterval(() => void this.beat(client), HEARTBEAT_TICK_MS);
    this.heartbeat.unref?.();
  }

  private async beat(client: MspClient): Promise<void> {
    if (this.client !== client || this.state.status !== 'ready') return;
    if (!heartbeatDue(Date.now(), client.lastActivityAt, client.pendingCount)) return;
    const t0 = Date.now();
    try {
      await client.request(HEARTBEAT_METHOD, {}, HEARTBEAT_TIMEOUT_MS);
      this.heartbeatMisses = 0;
    } catch (e) {
      if (this.client !== client) return;
      // Any JSON-RPC answer, even an error, proves the host is alive.
      if (e instanceof RpcError) {
        this.heartbeatMisses = 0;
        return;
      }
      if (!(e instanceof TransportError) || e.phase !== 'timeout') return;
      this.heartbeatMisses++;
      const hung = this.heartbeatMisses >= HEARTBEAT_MAX_MISSES;
      this.record({
        at: t0,
        method: 'host:heartbeat',
        cls: 'read',
        ok: false,
        ms: Date.now() - t0,
        error: hung
          ? `Muse CLI không trả lời ${this.heartbeatMisses} lần liên tiếp (rảnh hơn ${HEARTBEAT_IDLE_MS / 1000} giây): khởi động lại.`
          : `Muse CLI không trả lời heartbeat sau ${HEARTBEAT_TIMEOUT_MS / 1000} giây.`,
      });
      if (hung) client.kill();
    }
  }

  private roots = new Map<string, string>();
  /** Sessions this host has loaded (start/resume/fork/side chat), until `session/closed` or the host ends. */
  private loaded = new Set<string>();

  /** Workspace of a session, as the CLI reported it in a session/* result (used to scope media files). */
  sessionRoot(sessionId: string): string | undefined {
    return this.roots.get(sessionId);
  }

  /** Whether the running host has this session loaded (the Trash never purges such a session). */
  isLoaded(sessionId: string): boolean {
    return this.client !== null && this.loaded.has(sessionId);
  }

  private noteSession(result: unknown, method?: string): void {
    const s = (result as { session?: { sessionId?: unknown; workspaceRoot?: unknown } } | null)?.session;
    if (s && typeof s.sessionId === 'string' && typeof s.workspaceRoot === 'string' && s.workspaceRoot) this.roots.set(s.sessionId, s.workspaceRoot);
    if (s && typeof s.sessionId === 'string' && method && LOADING_METHODS.has(method)) this.loaded.add(s.sessionId);
  }

  /** Docker runtime: container paths of mounted projects back to Windows paths. */
  private inbound<T>(value: T): T {
    return this.mounts ? mapInboundValue(value, this.mounts) : value;
  }

  /** Also used for app actions outside MSP (e.g. CLI update) so the journal stays complete. */
  record(entry: ActivityEntry): void {
    if (entry.error) entry = { ...entry, error: redact(entry.error) };
    this.activityLog.push(entry);
    if (this.activityLog.length > MAX_ACTIVITY) this.activityLog.shift();
    this.emit('activity', entry);
  }

  /**
   * Permission, configuration and command methods that reached the CLI go to the
   * audit log (src/shared/audit.ts picks what is kept; index.ts writes it).
   */
  private audit(facts: AuditFacts | null, ok: boolean, error?: string): void {
    if (facts) this.emit('audit', facts, ok, error);
  }

  /**
   * Policy-checked MSP call used by the renderer. `origin: 'app'` marks
   * Desktop's own one-time writes in the audit log.
   */
  async call(method: string, params: unknown, opts: { userGesture?: boolean; timeoutMs?: number; origin?: 'user' | 'app' } = {}): Promise<RpcOutcome> {
    const t0 = Date.now();
    const cls = classify(method);
    const facts = auditForMethod(method, params);
    if (facts) facts.origin = opts.origin ?? 'user';
    if (BLOCKED_METHODS.has(method) || !cls) {
      const message = BLOCKED_METHODS.has(method)
        ? `${method} bị chặn: ứng dụng không gọi phương thức này.`
        : `${method} không nằm trong danh sách phương thức được phép.`;
      this.record({ at: t0, method, cls: BLOCKED_METHODS.has(method) ? 'blocked' : 'unknown', ok: false, ms: 0, error: message });
      return { ok: false, error: { code: -1, message, data: { kind: 'desktopPolicy' } } };
    }
    if (cls !== 'read' && !opts.userGesture) {
      const message = `${method} (${cls}) cần thao tác trực tiếp của người dùng.`;
      this.record({ at: t0, method, cls, ok: false, ms: 0, error: message });
      return { ok: false, error: { code: -1, message, data: { kind: 'desktopPolicy' } } };
    }
    const client = this.client;
    if (!client || this.state.status !== 'ready') {
      if (this.state.status === 'reconnecting') {
        return { ok: false, error: { code: -2, message: 'Muse CLI đang kết nối lại, thử lại sau giây lát.', data: { kind: 'hostReconnecting' } } };
      }
      return { ok: false, error: { code: -2, message: 'Muse CLI host chưa sẵn sàng.', data: { kind: 'hostNotReady' } } };
    }
    const off = this.caps?.disabled[method];
    if (off) {
      // Known unsupported on this host: answer without calling the CLI.
      this.record({ at: t0, method, cls, ok: false, ms: 0, error: off.reason });
      return { ok: false, error: { code: -32601, message: off.reason, data: { kind: 'methodUnavailable', source: off.source, ...(off.gate ? { gate: off.gate } : {}) } } };
    }
    if (this.mounts) {
      const m = mapOutboundParams(method, params, this.mounts);
      if ('unmounted' in m) {
        const message = `Dự án ${m.unmounted} chưa được mount vào container ${containerName()}, nên Muse CLI trên Docker không đọc được file của nó. Mở Cài đặt ▸ CLI/Runtime và bấm "Cập nhật mount theo dự án đã ghim".`;
        this.record({ at: t0, method, cls, ok: false, ms: 0, error: message });
        return { ok: false, error: { code: -1, message, data: { kind: 'desktopPolicy', reason: 'notMounted' } } };
      }
      params = m.params;
    }
    try {
      const result = this.inbound(await client.request(method, params, opts.timeoutMs ?? methodTimeoutMs(method)));
      this.record({ at: t0, method, cls, ok: true, ms: Date.now() - t0 });
      this.audit(facts, true);
      this.noteSession(result, method);
      return { ok: true, result };
    } catch (e) {
      // No answer: never re-sent here; a write that may have landed is reported as `outcomeUnknown`.
      const shape =
        e instanceof RpcError
          ? { ...e.shape, message: redact(e.shape.message) }
          : e instanceof TransportError
            ? lostRequestError(method, e.phase, e.timeoutMs)
            : { code: -3, message: redact(e instanceof Error ? e.message : String(e)), data: { kind: 'transport' } };
      this.record({ at: t0, method, cls, ok: false, ms: Date.now() - t0, error: shape.message });
      this.audit(facts, false, shape.message);
      // The host does not serve this method (missing, or its rollout gate is off): disable it for this host.
      if (e instanceof RpcError && this.caps && this.client === client) {
        const next = noteMethodNotFound(this.caps, method, shape);
        if (next !== this.caps) this.setCaps(next);
      }
      return { ok: false, error: shape };
    }
  }
}
