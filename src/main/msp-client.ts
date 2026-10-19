import { spawn, execFile, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { EventEmitter } from 'node:events';
import type { RpcErrorShape } from '../shared/ipc';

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
  readonly stderr: string[] = [];
  private exited = false;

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
        this.stderr.push(line);
        if (this.stderr.length > MAX_STDERR_LINES) this.stderr.shift();
        this.emit('stderr', line);
      }
    });
    child.on('error', (err) => {
      this.stderr.push(`spawn error: ${err.message}`);
      this.failAll(err);
      this.emit('exit', null, err.message);
    });
    child.on('exit', (code, signal) => {
      this.exited = true;
      this.failAll(new Error(`muse serve exited (code ${code ?? 'null'}${signal ? `, ${signal}` : ''})`));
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
        this.stderr.push(`non-JSON stdout: ${line.slice(0, 300)}`);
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
    if (!this.child || this.exited) throw new Error('muse serve is not running');
    this.child.stdin.write(JSON.stringify(frame) + '\n');
  }

  request<T = unknown>(method: string, params?: unknown, timeoutMs = 120_000): Promise<T> {
    const id = this.nextId++;
    const frame: Record<string, unknown> = { jsonrpc: '2.0', id, method };
    if (params !== undefined && params !== null) frame.params = params;
    return new Promise<T>((resolve, reject) => {
      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              if (this.pending.delete(id)) reject(new Error(`${method}: timed out after ${timeoutMs} ms`));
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
