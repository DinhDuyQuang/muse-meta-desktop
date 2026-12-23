import { spawn, execFile, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { connectTlsWebSocket, type WsConnection } from '../../packages/muse-host/src/ws';

export interface SpawnSpec {
  command: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  /** Needed when command is cmd.exe with a pre-quoted command line. */
  verbatim?: boolean;
}

export interface MspTransport extends EventEmitter {
  readonly alive: boolean;
  readonly pid?: number;
  send(line: string): void;
  kill(): void;
  stop(graceMs?: number): Promise<void>;
}

/**
 * Local stdio transport spawning `muse serve` (or `docker exec -i ... muse serve`).
 */
export class StdioTransport extends EventEmitter implements MspTransport {
  private child: ChildProcessWithoutNullStreams | null = null;
  private buf = '';
  private exited = false;

  constructor(private readonly spec: SpawnSpec) {
    super();
  }

  start(): void {
    const child = spawn(this.spec.command, this.spec.args, {
      cwd: this.spec.cwd,
      env: this.spec.env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      windowsVerbatimArguments: this.spec.verbatim ?? false,
    });
    this.child = child;
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      this.buf += chunk;
      let idx: number;
      while ((idx = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, idx).trim();
        this.buf = this.buf.slice(idx + 1);
        if (line) this.emit('line', line);
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      for (const line of chunk.split(/\r?\n/)) {
        if (line.trim()) this.emit('stderr', line);
      }
    });
    child.on('error', (err) => {
      this.emit('stderr', `spawn error: ${err.message}`);
      this.exited = true;
      this.emit('exit', null, err.message);
    });
    child.on('exit', (code, signal) => {
      this.exited = true;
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

  send(line: string): void {
    if (!this.child || this.exited) throw new Error('StdioTransport is not running');
    this.child.stdin.write(line + '\n');
  }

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
      child.once('exit', () => resolve());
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

export interface WssTransportConfig {
  host: string;
  port: number;
  fingerprint256: string;
  token: string;
  path?: string;
}

/**
 * Remote WSS transport connecting to `muse-host` Gateway over pinned-fingerprint TLS.
 */
export class WssTransport extends EventEmitter implements MspTransport {
  private ws: WsConnection | null = null;
  private closed = false;
  private buf = '';

  constructor(private readonly cfg: WssTransportConfig) {
    super();
  }

  async connect(): Promise<void> {
    const ws = await connectTlsWebSocket({
      host: this.cfg.host,
      port: this.cfg.port,
      path: this.cfg.path || '/msp',
      expectedFingerprint256: this.cfg.fingerprint256,
      headers: { Authorization: `Bearer ${this.cfg.token}` },
    });
    this.ws = ws;
    ws.onText((text) => {
      this.buf += text;
      // Support both single JSON-RPC frame per WS message and newline-delimited frames
      if (!this.buf.includes('\n')) {
        const line = this.buf.trim();
        this.buf = '';
        if (line) this.emit('line', line);
        return;
      }
      let idx: number;
      while ((idx = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, idx).trim();
        this.buf = this.buf.slice(idx + 1);
        if (line) this.emit('line', line);
      }
    });
    ws.onError((err) => this.emit('stderr', err.message));
    ws.onClose(() => {
      if (!this.closed) {
        this.closed = true;
        this.emit('exit', 0, null);
      }
    });
  }

  get alive(): boolean {
    return !!this.ws && !this.closed;
  }

  send(line: string): void {
    if (!this.ws || this.closed) throw new Error('WssTransport is not connected');
    this.ws.sendText(line);
  }

  kill(): void {
    if (this.closed) return;
    this.closed = true;
    this.ws?.close();
    this.emit('exit', null, 'SIGKILL');
  }

  async stop(): Promise<void> {
    this.kill();
  }
}
