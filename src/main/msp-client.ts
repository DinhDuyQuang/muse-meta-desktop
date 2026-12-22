import { spawn, execFile, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { EventEmitter } from 'node:events';
import type { RpcErrorShape } from '../shared/ipc';
import type { LostPhase } from '../shared/host-health';
import { redact } from '../shared/redact';

/**
 * JSON-RPC 2.0 client for `muse serve` (Muse Session Protocol, MSP v1).
 * Framing: one JSON object per line on stdin/stdout (verified against
 * muse 1.4.10). The host owns all execution; this class only moves frames.
 */

export interface SpawnSpec {
  command: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  /** Needed when command is cmd.exe with a pre-quoted command line. */
  verbatim?: boolean;
}

export class RpcError extends Error {
  constructor(public readonly shape: RpcErrorShape) {
    super(shape.message);
  }
}

/** A request that got no answer from the host (see `LostPhase`). */
export class TransportError extends Error {
  constructor(
    message: string,
    public readonly phase: LostPhase,
    public readonly timeoutMs?: number,
  ) {
    super(message);
  }
}

interface Pending {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  timer: NodeJS.Timeout | null;
}

const MAX_STDERR_LINES = 400;

export class MspClient extends EventEmitter {
  private child: ChildProcessWithoutNullStreams | null = null;
  private buf = '';
  private nextId = 1;
  private pending = new Map<number, Pending>();
  /** Redacted (src/shared/redact.ts): stderr can echo tokens from the environment or HTTP traces. */
  readonly stderr: string[] = [];
  private exited = false;
  private lastActivity = Date.now();

  /** Last time a frame went out or came in (heartbeat idleness). */
  get lastActivityAt(): number {
    return this.lastActivity;
  }

  /** Requests waiting for their answer. */
  get pendingCount(): number {
    return this.pending.size;
  }

  private pushStderr(line: string): void {
    const clean = redact(line);
    this.stderr.push(clean);
    if (this.stderr.length > MAX_STDERR_LINES) this.stderr.shift();
    this.emit('stderr', clean);
  }

  start(spec: SpawnSpec): void {
    const child = spawn(spec.command, spec.args, {
      cwd: spec.cwd,
      env: spec.env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      windowsVerbatimArguments: spec.verbatim ?? false,
    });
    this.child = child;
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => this.onData(chunk));
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      for (const line of chunk.split(/\r?\n/)) {
        if (!line.trim()) continue;
        this.pushStderr(line);
      }
    });
    child.on('error', (err) => {
      this.pushStderr(`spawn error: ${err.message}`);
      this.exited = true;
      this.failAll(new TransportError(redact(err.message), 'lost'));
      this.emit('exit', null, err.message);
    });
    child.on('exit', (code, signal) => {
      this.exited = true;
      this.failAll(new TransportError(`muse serve exited (code ${code ?? 'null'}${signal ? `, ${signal}` : ''})`, 'lost'));
      this.emit('exit', code, signal);
    });
    child.stdin.on('error', () => {
      /* EPIPE after exit is reported through 'exit' */
    });
  }

  get pid(): number | undefined {
    return this.child?.pid;
  }

  get alive(): boolean {
    return !!this.child && !this.exited;
  }

  private onData(chunk: string): void {
    this.lastActivity = Date.now();
    this.buf += chunk;
    let idx: number;
    while ((idx = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, idx).trim();
      this.buf = this.buf.slice(idx + 1);
      if (!line) continue;
      let msg: any;
      try {
        msg = JSON.parse(line);
      } catch {
        this.pushStderr(`non-JSON stdout: ${line.slice(0, 300)}`);
        continue;
      }
      this.dispatch(msg);
    }
  }

  private dispatch(msg: any): void {
    // Server-initiated request (approval/request, userInput/request)
    if (msg.method && msg.id !== undefined && msg.id !== null) {
      this.emit('serverRequest', msg.method as string, msg.params ?? {}, msg.id);
      return;
    }
    if (msg.method) {
      this.emit('notification', msg.method as string, msg.params ?? {});
      return;
    }
    if (typeof msg.id === 'number' && this.pending.has(msg.id)) {
      const p = this.pending.get(msg.id)!;
      this.pending.delete(msg.id);
      if (p.timer) clearTimeout(p.timer);
      if (msg.error) p.reject(new RpcError(msg.error as RpcErrorShape));
      else p.resolve(msg.result ?? {});
    }
  }

  private write(frame: object): void {
    if (!this.child || this.exited) throw new TransportError('muse serve is not running', 'notSent');
    this.child.stdin.write(JSON.stringify(frame) + '\n');
    this.lastActivity = Date.now();
  }

  /**
   * Responses are matched to requests by `id` only. A response that arrives
   * after its request timed out, or one for an id this client never sent, is
   * dropped, so it can never settle a different request.
   */
  request<T = unknown>(method: string, params?: unknown, timeoutMs = 120_000): Promise<T> {
    const id = this.nextId++;
    const frame: Record<string, unknown> = { jsonrpc: '2.0', id, method };
    if (params !== undefined && params !== null) frame.params = params;
    return new Promise<T>((resolve, reject) => {
      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              if (this.pending.delete(id)) reject(new TransportError(`${method}: timed out after ${timeoutMs} ms`, 'timeout', timeoutMs));
            }, timeoutMs)
          : null;
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
      try {
        this.write(frame);
      } catch (e) {
        this.pending.delete(id);
        if (timer) clearTimeout(timer);
        reject(e as Error);
      }
    });
  }

  notify(method: string, params?: unknown): void {
    const frame: Record<string, unknown> = { jsonrpc: '2.0', method };
    if (params !== undefined) frame.params = params;
    this.write(frame);
  }

  /** Reply to a server-initiated request. MSP wants a presentation receipt `{}`. */
  respond(id: unknown, result: unknown = {}): void {
    try {
      this.write({ jsonrpc: '2.0', id, result });
    } catch {
      /* host gone */
    }
  }

  private failAll(err: Error): void {
    for (const [id, p] of this.pending) {
      if (p.timer) clearTimeout(p.timer);
      p.reject(err);
      this.pending.delete(id);
    }
  }

  /**
   * Orderly stop: closing stdin lets the host write its durable SessionEnd
   * records (`session/closed` reason `hostShutdown`). Falls back to killing the
   * process tree (launcher mode has cmd -> powershell -> muse-bin).
   */
  /** Hard stop for a hung host (no orderly shutdown). The 'exit' event follows. */
  kill(): void {
    const child = this.child;
    if (!child || this.exited) return;
    if (process.platform === 'win32' && child.pid) {
      execFile('taskkill.exe', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => undefined);
    } else {
      child.kill('SIGKILL');
    }
  }

  async stop(graceMs = 6000): Promise<void> {
    const child = this.child;
    if (!child || this.exited) return;
    await new Promise<void>((resolve) => {
      const done = () => resolve();
      child.once('exit', done);
      try {
        child.stdin.end();
      } catch {
        /* ignore */
      }
      setTimeout(() => {
        if (this.exited) return;
        if (process.platform === 'win32' && child.pid) {
          execFile('taskkill.exe', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => resolve());
        } else {
          child.kill('SIGKILL');
          resolve();
        }
      }, graceMs);
    });
  }
}
