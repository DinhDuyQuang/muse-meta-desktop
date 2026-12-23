import { spawn, execFile } from 'node:child_process';
import { createCipheriv, createDecipheriv, createHash, randomBytes, X509Certificate } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server as HttpsServer } from 'node:https';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { generateSelfSignedCert } from './cert';
import { normalizeFingerprint, upgradeToWebSocket, type WsConnection } from './ws';

const execFileAsync = promisify(execFile);

export interface GatewayConfig {
  host: string;
  port: number;
  allowedRoots: string[];
  fingerprint256: string;
  cliCommand?: string;
}

export interface TokenRecord {
  id: string;
  clientName: string;
  accessHash: string;
  refreshHash: string;
  accessExpiresAt: number;
  revoked: boolean;
  createdAt: string;
}

export interface PairingEntry {
  code: string;
  expiresAt: number;
}

function sha256Hex(v: string): string {
  return createHash('sha256').update(v).digest('hex');
}

function atomicWrite(file: string, content: string, mode = 0o600): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  writeFileSync(tmp, content, { encoding: 'utf8', mode });
  renameSync(tmp, file);
  try {
    chmodSync(file, mode);
  } catch {
    /* Windows ignores POSIX chmod bits */
  }
}

/**
 * Host-side encrypted secret store (`secrets.json` mode 0600, AES-256-GCM with `.master.key` 0600).
 */
export class HostSecrets {
  private readonly secretsPath: string;
  private readonly keyPath: string;

  constructor(dataDir: string) {
    this.secretsPath = join(dataDir, 'secrets.json');
    this.keyPath = join(dataDir, '.master.key');
  }

  private getOrCreateKey(): Buffer {
    if (existsSync(this.keyPath)) {
      return Buffer.from(readFileSync(this.keyPath, 'utf8').trim(), 'hex');
    }
    const key = randomBytes(32);
    atomicWrite(this.keyPath, key.toString('hex'), 0o600);
    return key;
  }

  private readMap(): Record<string, string> {
    if (!existsSync(this.secretsPath)) return {};
    try {
      const raw = JSON.parse(readFileSync(this.secretsPath, 'utf8')) as { secrets?: Record<string, string> };
      return raw.secrets && typeof raw.secrets === 'object' ? raw.secrets : {};
    } catch {
      return {};
    }
  }

  private writeMap(secrets: Record<string, string>): void {
    atomicWrite(this.secretsPath, JSON.stringify({ version: 1, secrets }, null, 2), 0o600);
  }

  set(name: string, value: string): void {
    const key = this.getOrCreateKey();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const enc = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    const map = this.readMap();
    map[name] = `${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
    this.writeMap(map);
  }

  get(name: string): string | null {
    const map = this.readMap();
    const packed = map[name];
    if (!packed) return null;
    const [ivHex, tagHex, encHex] = packed.split(':');
    if (!ivHex || !tagHex || !encHex) return null;
    const key = this.getOrCreateKey();
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(encHex, 'hex')), decipher.final()]).toString('utf8');
  }

  list(): string[] {
    return Object.keys(this.readMap());
  }

  remove(name: string): boolean {
    const map = this.readMap();
    if (!(name in map)) return false;
    delete map[name];
    this.writeMap(map);
    return true;
  }
}

export function initGateway(
  dataDir: string,
  opts: { allowedRoots?: string[]; port?: number; host?: string; cliCommand?: string } = {},
): { configPath: string; certPath: string; fingerprint256: string } {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const cert = generateSelfSignedCert('muse-host');
  const certPath = join(dataDir, 'cert.pem');
  const keyPath = join(dataDir, 'key.pem');
  const configPath = join(dataDir, 'gateway.json');

  atomicWrite(certPath, cert.certPem, 0o644);
  atomicWrite(keyPath, cert.keyPem, 0o600);

  const cfg: GatewayConfig = {
    host: opts.host ?? '0.0.0.0',
    port: opts.port ?? 7433,
    allowedRoots: (opts.allowedRoots ?? []).map((r) => resolve(r)),
    fingerprint256: cert.fingerprint256,
    cliCommand: opts.cliCommand ?? 'muse',
  };
  atomicWrite(configPath, JSON.stringify(cfg, null, 2), 0o600);
  return { configPath, certPath, fingerprint256: cert.fingerprint256 };
}

export interface TelegramController {
  status(): unknown;
  setPaused(paused: boolean): unknown;
  pair(): unknown;
  revoke(chatId: string): unknown;
}

export interface PipelineController {
  list(): unknown;
  start(spec: any): Promise<unknown> | unknown;
  cancel(id: string): Promise<unknown> | unknown;
}

export class GatewayServer {
  private server: HttpsServer | null = null;
  private config: GatewayConfig;
  private tokens = new Map<string, TokenRecord>();
  private pairings: PairingEntry[] = [];
  private seenNonces = new Set<string>();
  private rateBuckets = new Map<string, number[]>();
  private activeWs = new Set<WsConnection>();
  private telegramCtrl?: TelegramController;
  private pipelineCtrl?: PipelineController;

  constructor(
    private readonly dataDir: string,
    opts: { telegram?: TelegramController; pipeline?: PipelineController } = {},
  ) {
    this.telegramCtrl = opts.telegram;
    this.pipelineCtrl = opts.pipeline;
    const cfgPath = join(dataDir, 'gateway.json');
    if (!existsSync(cfgPath)) {
      throw new Error(`Chưa khởi tạo muse-host tại ${dataDir} (hãy chạy muse-host init).`);
    }
    this.config = JSON.parse(readFileSync(cfgPath, 'utf8')) as GatewayConfig;
    this.loadTokens();
    this.loadPairings();
  }

  setTelegramController(ctrl: TelegramController): void {
    this.telegramCtrl = ctrl;
  }

  setPipelineController(ctrl: PipelineController): void {
    this.pipelineCtrl = ctrl;
  }

  get fingerprint256(): string {
    return this.config.fingerprint256;
  }

  private tokensFile(): string {
    return join(this.dataDir, 'tokens.json');
  }

  private pairingsFile(): string {
    return join(this.dataDir, 'pairings.json');
  }

  private loadTokens(): void {
    try {
      if (!existsSync(this.tokensFile())) return;
      const list = JSON.parse(readFileSync(this.tokensFile(), 'utf8')) as TokenRecord[];
      if (Array.isArray(list)) for (const t of list) this.tokens.set(t.id, t);
    } catch {
      /* ignore */
    }
  }

  private saveTokens(): void {
    atomicWrite(this.tokensFile(), JSON.stringify([...this.tokens.values()], null, 2), 0o600);
  }

  private loadPairings(): void {
    try {
      if (!existsSync(this.pairingsFile())) return;
      const list = JSON.parse(readFileSync(this.pairingsFile(), 'utf8')) as PairingEntry[];
      if (Array.isArray(list)) this.pairings = list.filter((p) => p.expiresAt > Date.now());
    } catch {
      /* ignore */
    }
  }

  private savePairings(): void {
    this.pairings = this.pairings.filter((p) => p.expiresAt > Date.now());
    atomicWrite(this.pairingsFile(), JSON.stringify(this.pairings, null, 2), 0o600);
  }

  createPairingCode(ttlMs = 300_000): { code: string; expiresAt: number } {
    this.loadPairings();
    const code = String(Math.floor(100_000 + Math.random() * 900_000));
    const expiresAt = Date.now() + ttlMs;
    this.pairings.push({ code, expiresAt });
    this.savePairings();
    return { code, expiresAt };
  }

  private verifyAuth(req: IncomingMessage): TokenRecord | null {
    const auth = req.headers.authorization || '';
    const m = /^Bearer\s+(\S+)$/i.exec(auth);
    if (!m) return null;
    const hash = sha256Hex(m[1]);
    for (const t of this.tokens.values()) {
      if (!t.revoked && t.accessHash === hash && t.accessExpiresAt > Date.now()) {
        return t;
      }
    }
    return null;
  }

  private checkRate(key: string, max = 120, windowMs = 60_000): boolean {
    const now = Date.now();
    const list = (this.rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
    if (list.length >= max) {
      this.rateBuckets.set(key, list);
      return false;
    }
    list.push(now);
    this.rateBuckets.set(key, list);
    return true;
  }

  private checkReplayNonce(req: IncomingMessage): boolean {
    const nonce = req.headers['x-nonce'];
    if (typeof nonce !== 'string' || !nonce) return true;
    if (this.seenNonces.has(nonce)) return false;
    this.seenNonces.add(nonce);
    if (this.seenNonces.size > 2000) {
      const oldest = this.seenNonces.values().next().value;
      if (oldest !== undefined) this.seenNonces.delete(oldest);
    }
    return true;
  }

  private resolveAllowedPath(rawPath: string): string | null {
    if (!rawPath || !isAbsolute(rawPath)) return null;
    let realTarget: string;
    try {
      realTarget = realpathSync(rawPath);
    } catch {
      return null;
    }
    for (const root of this.config.allowedRoots) {
      let realRoot: string;
      try {
        realRoot = realpathSync(root);
      } catch {
        continue;
      }
      const rel = relative(realRoot, realTarget);
      if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel) && !rel.split(sep).includes('..'))) {
        return realTarget;
      }
    }
    return null;
  }

  private json(res: ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  }

  private async readBody(req: IncomingMessage): Promise<any> {
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const c of req) {
      total += (c as Buffer).length;
      if (total > 1024 * 1024) throw new Error('Body too large');
      chunks.push(c as Buffer);
    }
    const text = Buffer.concat(chunks).toString('utf8');
    return text ? JSON.parse(text) : {};
  }

  async start(portOverride?: number): Promise<{ host: string; port: number; fingerprint256: string }> {
    const certPem = readFileSync(join(this.dataDir, 'cert.pem'), 'utf8');
    const keyPem = readFileSync(join(this.dataDir, 'key.pem'), 'utf8');
    const x509 = new X509Certificate(certPem);
    this.config.fingerprint256 = normalizeFingerprint(x509.fingerprint256);

    const srv = createServer({ cert: certPem, key: keyPem }, (req, res) => {
      void this.handleHttp(req, res);
    });
    srv.on('upgrade', (req, socket, head) => {
      this.handleUpgrade(req, socket, head);
    });
    this.server = srv;

    const listenPort = portOverride ?? this.config.port;
    await new Promise<void>((resolveListen, rejectListen) => {
      srv.once('error', rejectListen);
      srv.listen(listenPort, this.config.host, () => {
        srv.off('error', rejectListen);
        resolveListen();
      });
    });
    const addr = srv.address() as { port: number };
    return { host: this.config.host, port: addr.port, fingerprint256: this.config.fingerprint256 };
  }

  private async handleHttp(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const ip = req.socket.remoteAddress || 'unknown';
    if (!this.checkRate(`http:${ip}`, 180, 60_000)) {
      this.json(res, 429, { error: 'Rate limit exceeded' });
      return;
    }

    const u = new URL(req.url || '/', 'https://localhost');
    const path = u.pathname;

    if (req.method === 'GET' && path === '/health') {
      this.json(res, 200, {
        ok: true,
        name: 'muse-host',
        version: '0.1.0',
        fingerprint256: this.config.fingerprint256,
        telegramEnabled: !!this.telegramCtrl,
      });
      return;
    }

    if (req.method === 'POST' && path === '/pair') {
      if (!this.checkReplayNonce(req)) {
        this.json(res, 409, { error: 'Duplicate nonce' });
        return;
      }
      const body = await this.readBody(req).catch(() => ({}));
      const code = String(body.code || '').trim();
      const clientName = String(body.clientName || 'Muse Desktop').slice(0, 80);
      this.loadPairings();
      const idx = this.pairings.findIndex((p) => p.code === code && p.expiresAt > Date.now());
      if (idx < 0) {
        this.json(res, 401, { error: 'Mã ghép nối không đúng hoặc đã hết hạn.' });
        return;
      }
      this.pairings.splice(idx, 1);
      this.savePairings();

      const accessToken = randomBytes(32).toString('base64url');
      const refreshToken = randomBytes(32).toString('base64url');
      const rec: TokenRecord = {
        id: randomBytes(8).toString('hex'),
        clientName,
        accessHash: sha256Hex(accessToken),
        refreshHash: sha256Hex(refreshToken),
        accessExpiresAt: Date.now() + 15 * 60_000,
        revoked: false,
        createdAt: new Date().toISOString(),
      };
      this.tokens.set(rec.id, rec);
      this.saveTokens();
      this.json(res, 200, {
        ok: true,
        clientId: rec.id,
        accessToken,
        refreshToken,
        expiresAt: rec.accessExpiresAt,
      });
      return;
    }

    if (req.method === 'POST' && path === '/auth/refresh') {
      const body = await this.readBody(req).catch(() => ({}));
      const rt = String(body.refreshToken || '');
      const rtHash = sha256Hex(rt);
      for (const rec of this.tokens.values()) {
        if (!rec.revoked && rec.refreshHash === rtHash) {
          const accessToken = randomBytes(32).toString('base64url');
          const refreshToken = randomBytes(32).toString('base64url');
          rec.accessHash = sha256Hex(accessToken);
          rec.refreshHash = sha256Hex(refreshToken);
          rec.accessExpiresAt = Date.now() + 15 * 60_000;
          this.saveTokens();
          this.json(res, 200, { ok: true, accessToken, refreshToken, expiresAt: rec.accessExpiresAt });
          return;
        }
      }
      this.json(res, 401, { error: 'Refresh token không hợp lệ hoặc đã bị thu hồi.' });
      return;
    }

    const token = this.verifyAuth(req);
    if (!token) {
      this.json(res, 401, { error: 'Unauthorized' });
      return;
    }

    if (req.method === 'POST' && path === '/auth/revoke') {
      token.revoked = true;
      this.saveTokens();
      this.json(res, 200, { ok: true });
      return;
    }

    if (req.method === 'GET' && path === '/api/fs/list') {
      const dir = this.resolveAllowedPath(u.searchParams.get('path') || '');
      if (!dir) {
        this.json(res, 403, { error: 'Đường dẫn nằm ngoài allowedRoots.' });
        return;
      }
      try {
        const items = readdirSync(dir, { withFileTypes: true }).map((d) => ({
          name: d.name,
          isDir: d.isDirectory(),
          path: join(dir, d.name),
        }));
        this.json(res, 200, { ok: true, path: dir, entries: items });
      } catch (e) {
        this.json(res, 500, { error: e instanceof Error ? e.message : String(e) });
      }
      return;
    }

    if (req.method === 'GET' && path === '/api/git/status') {
      const dir = this.resolveAllowedPath(u.searchParams.get('path') || '');
      if (!dir) {
        this.json(res, 403, { error: 'Đường dẫn nằm ngoài allowedRoots.' });
        return;
      }
      try {
        const { stdout } = await execFileAsync('git', ['status', '--porcelain=v2', '-z'], { cwd: dir, windowsHide: true });
        this.json(res, 200, { ok: true, raw: stdout });
      } catch (e) {
        this.json(res, 200, { ok: false, error: e instanceof Error ? e.message : String(e) });
      }
      return;
    }

    if (req.method === 'GET' && path === '/api/git/diff') {
      const dir = this.resolveAllowedPath(u.searchParams.get('path') || '');
      const file = u.searchParams.get('file') || '';
      const base = u.searchParams.get('base') || 'working';
      if (!dir || !file) {
        this.json(res, 403, { error: 'Thiếu đường dẫn hợp lệ.' });
        return;
      }
      const args = base === 'head' ? ['diff', 'HEAD', '--', file] : base === 'index' ? ['diff', '--cached', '--', file] : ['diff', '--', file];
      try {
        const { stdout } = await execFileAsync('git', args, { cwd: dir, windowsHide: true });
        this.json(res, 200, { ok: true, diff: stdout });
      } catch (e) {
        this.json(res, 200, { ok: false, error: e instanceof Error ? e.message : String(e) });
      }
      return;
    }

    if (req.method === 'GET' && path === '/api/media') {
      const file = this.resolveAllowedPath(u.searchParams.get('path') || '');
      if (!file || !statSync(file).isFile()) {
        this.json(res, 403, { error: 'Không có quyền truy cập file.' });
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
      res.end(readFileSync(file));
      return;
    }

    // Telegram remote control (Task 49)
    if (path === '/api/telegram/status' && req.method === 'GET') {
      this.json(res, 200, this.telegramCtrl ? this.telegramCtrl.status() : { running: false, paused: false, allowedChats: [], autoStart: false, activeSessions: 0 });
      return;
    }
    if (path === '/api/telegram/pause' && req.method === 'POST') {
      if (!this.telegramCtrl) return this.json(res, 400, { error: 'Telegram worker chưa bật trên server.' });
      const body = await this.readBody(req).catch(() => ({}));
      this.json(res, 200, this.telegramCtrl.setPaused(!!body.paused));
      return;
    }
    if (path === '/api/telegram/pair' && req.method === 'POST') {
      if (!this.telegramCtrl) return this.json(res, 400, { error: 'Telegram worker chưa bật trên server.' });
      this.json(res, 200, this.telegramCtrl.pair());
      return;
    }
    if (path === '/api/telegram/revoke' && req.method === 'POST') {
      if (!this.telegramCtrl) return this.json(res, 400, { error: 'Telegram worker chưa bật trên server.' });
      const body = await this.readBody(req).catch(() => ({}));
      this.json(res, 200, this.telegramCtrl.revoke(String(body.chatId || '')));
      return;
    }

    // Pipeline remote control (Task 50)
    if (path === '/api/pipeline/jobs' && req.method === 'GET') {
      this.json(res, 200, this.pipelineCtrl ? this.pipelineCtrl.list() : []);
      return;
    }
    if (path === '/api/pipeline/start' && req.method === 'POST') {
      if (!this.pipelineCtrl) return this.json(res, 400, { error: 'Pipeline runner chưa bật trên server.' });
      const body = await this.readBody(req).catch(() => ({}));
      this.json(res, 200, await this.pipelineCtrl.start(body));
      return;
    }
    if (path === '/api/pipeline/cancel' && req.method === 'POST') {
      if (!this.pipelineCtrl) return this.json(res, 400, { error: 'Pipeline runner chưa bật trên server.' });
      const body = await this.readBody(req).catch(() => ({}));
      this.json(res, 200, await this.pipelineCtrl.cancel(String(body.id || '')));
      return;
    }

    this.json(res, 404, { error: 'Not found' });
  }

  private handleUpgrade(req: IncomingMessage, socket: any, head: Buffer): void {
    const u = new URL(req.url || '/', 'https://localhost');
    if (u.pathname !== '/msp') {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    }
    if (!this.verifyAuth(req)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }
    const ws = upgradeToWebSocket(req, socket, head);
    if (!ws) return;
    this.activeWs.add(ws);

    const cliCmd = this.config.cliCommand || 'muse';
    const args = ['serve'];
    if (process.env.MUSE_HOST_TEST_ECHO === '1') {
      args.push('--provider', 'echo', '--no-session-log');
    }
    const child = spawn(cliCmd, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let buf = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      buf += chunk;
      let idx = buf.indexOf('\n');
      while (idx >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (line) ws.sendText(line);
        idx = buf.indexOf('\n');
      }
    });
    ws.onText((text) => {
      if (child.stdin.writable) child.stdin.write(text.trimEnd() + '\n');
    });
    const ping = setInterval(() => ws.sendPing(), 25_000);
    const cleanup = () => {
      clearInterval(ping);
      this.activeWs.delete(ws);
      try {
        child.kill();
      } catch {
        /* ignore */
      }
    };
    ws.onClose(cleanup);
    child.on('exit', () => {
      cleanup();
      ws.close();
    });
  }

  async stop(): Promise<void> {
    for (const ws of this.activeWs) ws.close();
    this.activeWs.clear();
    if (this.server) {
      await new Promise<void>((r) => this.server!.close(() => r()));
      this.server = null;
    }
  }
}
