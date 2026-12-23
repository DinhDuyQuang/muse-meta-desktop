import { EventEmitter } from 'node:events';
import type { RpcErrorShape } from '../shared/ipc';
import type { LostPhase } from '../shared/host-health';
import { redact } from '../shared/redact';
import { StdioTransport, type MspTransport, type SpawnSpec } from './msp-transport';

/**
 * JSON-RPC 2.0 client for `muse serve` (Muse Session Protocol, MSP v1).
 * Transport-agnostic: runs over `StdioTransport` (local/Docker) or `WssTransport` (remote).
 */

export type { SpawnSpec };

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
  private transport: MspTransport | null = null;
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
    const stdio = new StdioTransport(spec);
    this.startWithTransport(stdio);
    stdio.start();
  }

  startWithTransport(transport: MspTransport): void {
    this.transport = transport;
    this.exited = false;
    transport.on('line', (line: string) => {
      this.lastActivity = Date.now();
      let msg: any;
      try {
        msg = JSON.parse(line);
      } catch {
        this.pushStderr(`non-JSON stdout: ${line.slice(0, 300)}`);
        return;
      }
      this.dispatch(msg);
    });
    transport.on('stderr', (line: string) => this.pushStderr(line));
    transport.on('exit', (code: number | null, signal: string | null) => {
      this.exited = true;
      this.failAll(new TransportError(`muse serve exited (code ${code ?? 'null'}${signal ? `, ${signal}` : ''})`, 'lost'));
      this.emit('exit', code, signal);
    });
  }

  get pid(): number | undefined {
    return this.transport?.pid;
  }

  get alive(): boolean {
    return !!this.transport?.alive && !this.exited;
  }

  private dispatch(msg: any): void {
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
    if (!this.transport || !this.transport.alive || this.exited) {
      throw new TransportError('muse serve is not running', 'notSent');
    }
    this.transport.send(JSON.stringify(frame));
    this.lastActivity = Date.now();
  }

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

  kill(): void {
    this.transport?.kill();
  }

  async stop(graceMs = 6000): Promise<void> {
    await this.transport?.stop(graceMs);
  }
}
