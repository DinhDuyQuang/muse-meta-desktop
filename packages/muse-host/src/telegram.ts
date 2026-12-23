import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { TelegramAllowedChat, TelegramPairingCode, TelegramWorkerStatus } from '../../../src/shared/telegram';
import { redact } from '../../../src/shared/redact';
import { uuidv7 } from '../../../src/shared/uuid';

export interface ApprovalPrompt {
  id: string;
  title: string;
  detail?: string;
}

export interface MuseBridge {
  sendPrompt(
    chatKey: string,
    text: string,
    onApproval: (req: ApprovalPrompt) => Promise<boolean>,
  ): Promise<{ sessionId: string; reply: string }>;
  resetSession(chatKey: string): void;
  activeCount(): number;
  stop(): Promise<void>;
}

/**
 * Spawns a dedicated `muse serve` stdio process for the Telegram worker
 * (never `--yolo`; approvals are forwarded via `onApproval` to inline buttons).
 */
export class StdioMuseBridge implements MuseBridge {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private buf = '';
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private sessions = new Map<string, string>();
  private activeTurnChat: {
    chatKey: string;
    text: string[];
    agentItemIds: Set<string>;
    onApproval: (req: ApprovalPrompt) => Promise<boolean>;
    done: (reply: string) => void;
    fail: (err: Error) => void;
  } | null = null;
  private initialized = false;

  constructor(
    private readonly opts: {
      cliCommand: string;
      cliArgsPrefix?: string[];
      cwd?: string;
      env?: NodeJS.ProcessEnv;
    },
  ) {}

  private ensureStarted(): Promise<void> {
    if (this.proc && this.initialized) return Promise.resolve();
    if (!this.proc) {
      const args = [...(this.opts.cliArgsPrefix ?? []), 'serve'];
      this.proc = spawn(this.opts.cliCommand, args, {
        cwd: this.opts.cwd,
        env: this.opts.env ?? process.env,
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });
      this.proc.stdout.setEncoding('utf8');
      this.proc.stdout.on('data', (chunk: string) => {
        this.buf += chunk;
        let nl = this.buf.indexOf('\n');
        while (nl >= 0) {
          const line = this.buf.slice(0, nl).trim();
          this.buf = this.buf.slice(nl + 1);
          if (line) this.handleLine(line);
          nl = this.buf.indexOf('\n');
        }
      });
      this.proc.on('exit', () => {
        this.proc = null;
        this.initialized = false;
        for (const p of this.pending.values()) p.reject(new Error('muse serve đã thoát'));
        this.pending.clear();
        if (this.activeTurnChat) {
          this.activeTurnChat.fail(new Error('muse serve đã thoát giữa lượt.'));
          this.activeTurnChat = null;
        }
      });
    }
    return this.rpc('initialize', {
      clientInfo: { name: 'muse_host_telegram', title: 'Muse Telegram Worker', version: '0.1.0' },
      capabilities: {},
    }).then(() => {
      this.notify('initialized');
      this.initialized = true;
    });
  }

  private notify(method: string, params?: unknown): void {
    const proc = this.proc;
    if (!proc) return;
    const msg = params === undefined ? { jsonrpc: '2.0', method } : { jsonrpc: '2.0', method, params };
    proc.stdin.write(JSON.stringify(msg) + '\n');
  }

  private rpc(method: string, params: unknown): Promise<any> {
    const proc = this.proc;
    if (!proc) return Promise.reject(new Error('muse serve chưa chạy'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  private handleLine(line: string): void {
    let msg: any;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    if (typeof msg.id === 'number') {
      const p = this.pending.get(msg.id);
      if (p) {
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message || 'RPC error'));
        else p.resolve(msg.result);
      }
      return;
    }
    const method = String(msg.method || '');
    const params = msg.params || {};
    if (!this.activeTurnChat) return;
    if (method === 'item/started' && (params.item?.kind === 'agentMessage' || params.item?.type === 'agentMessage')) {
      const itemId = params.item?.itemId || params.item?.id;
      if (itemId) this.activeTurnChat.agentItemIds.add(String(itemId));
    } else if (method === 'item/delta' && typeof params.delta === 'string') {
      const fieldOk = !params.field || params.field === 'text';
      const itemOk = !params.itemId || this.activeTurnChat.agentItemIds.has(String(params.itemId));
      if (fieldOk && itemOk) this.activeTurnChat.text.push(params.delta);
    } else if (
      method === 'item/completed' &&
      (params.item?.kind === 'agentMessage' || params.item?.type === 'agentMessage') &&
      typeof params.item.text === 'string'
    ) {
      if (!this.activeTurnChat.text.length) this.activeTurnChat.text.push(params.item.text);
    } else if (method === 'approval/requested' || method === 'approval/request') {
      const reqId = String(params.approvalId || params.id || Date.now());
      const title = String(params.subject?.title || params.summary || params.tool || 'Yêu cầu phê duyệt');
      const detail = typeof params.subject?.detail === 'string' ? params.subject.detail : typeof params.detail === 'string' ? params.detail : undefined;
      const choices = Array.isArray(params.choices) ? (params.choices as Array<{ choiceId?: string; id?: string; kind?: string; label?: string }>) : [];
      const pickChoice = (approved: boolean) => {
        const match = choices.find((c) => {
          const k = String(c.kind || c.choiceId || c.id || '').toLowerCase();
          return approved ? k.includes('allow') || k.includes('approve') : k.includes('deny') || k.includes('reject');
        });
        return String(match?.choiceId || match?.id || (approved ? 'allow' : 'deny'));
      };
      void this.activeTurnChat.onApproval({ id: reqId, title, detail }).then((approved) => {
        void this.rpc('approval/decide', {
          commandId: uuidv7(),
          sessionId: params.sessionId,
          approvalId: reqId,
          choiceId: pickChoice(approved),
          ...(params.currentRequirementId ? { requirementId: params.currentRequirementId } : {}),
        }).catch(() => {});
      });
    } else if (method === 'turn/completed') {
      const turn = this.activeTurnChat;
      this.activeTurnChat = null;
      if (params.terminal === 'failed' && params.error?.message) {
        turn.fail(new Error(String(params.error.message)));
      } else {
        turn.done(turn.text.join('') || '(Xong, không có nội dung trả về)');
      }
    }
  }

  async sendPrompt(
    chatKey: string,
    text: string,
    onApproval: (req: ApprovalPrompt) => Promise<boolean>,
  ): Promise<{ sessionId: string; reply: string }> {
    await this.ensureStarted();
    let sessionId = this.sessions.get(chatKey);
    if (!sessionId) {
      const started = await this.rpc('session/start', {
        commandId: uuidv7(),
        workspaceRoot: this.opts.cwd,
      });
      sessionId = String(started?.session?.sessionId || started?.sessionId || '');
      if (!sessionId) throw new Error('session/start không trả về sessionId');
      this.sessions.set(chatKey, sessionId);
    }
    const reply = await new Promise<string>((resolve, reject) => {
      this.activeTurnChat = { chatKey, text: [], agentItemIds: new Set(), onApproval, done: resolve, fail: reject };
      void this.rpc('turn/start', { commandId: uuidv7(), sessionId, input: [{ type: 'text', text }] }).catch((err) => {
        if (this.activeTurnChat) {
          this.activeTurnChat = null;
          reject(err);
        }
      });
    });
    return { sessionId, reply };
  }

  resetSession(chatKey: string): void {
    this.sessions.delete(chatKey);
  }

  activeCount(): number {
    return this.sessions.size;
  }

  async stop(): Promise<void> {
    if (this.proc) {
      this.proc.kill();
      this.proc = null;
    }
    this.initialized = false;
  }
}

interface PersistedState {
  allowedChats: TelegramAllowedChat[];
  lastUpdateId: number;
  paused: boolean;
}

export interface TelegramWorkerOptions {
  token: string;
  apiBaseUrl?: string;
  stateFile: string;
  auditFile?: string;
  bridge: MuseBridge;
  pollTimeoutSec?: number;
  rateLimitMax?: number;
  rateLimitWindowMs?: number;
  onStatusChange?: (status: TelegramWorkerStatus) => void;
}

const ALLOWED_COMMANDS = new Set(['/start', '/help', '/pair', '/status', '/pause', '/resume', '/stop', '/new']);

export class TelegramWorker {
  private readonly apiBase: string;
  private readonly pollTimeoutSec: number;
  private readonly rateLimitMax: number;
  private readonly rateLimitWindowMs: number;
  private running = false;
  private paused = false;
  private botUsername?: string;
  private lastError?: string;
  private allowedChats = new Map<string, TelegramAllowedChat>();
  private lastUpdateId = 0;
  private seenUpdates = new Set<number>();
  private pairingCode?: TelegramPairingCode;
  private rateBuckets = new Map<string, number[]>();
  private pendingApprovals = new Map<string, { chatId: string; resolve: (approved: boolean) => void; timer: NodeJS.Timeout }>();
  private abortCtrl: AbortController | null = null;
  private loopPromise: Promise<void> | null = null;

  constructor(private readonly opts: TelegramWorkerOptions) {
    this.apiBase = (opts.apiBaseUrl || 'https://api.telegram.org').replace(/\/+$/, '');
    this.pollTimeoutSec = opts.pollTimeoutSec ?? 25;
    this.rateLimitMax = opts.rateLimitMax ?? 10;
    this.rateLimitWindowMs = opts.rateLimitWindowMs ?? 60_000;
    this.loadState();
  }

  private loadState(): void {
    try {
      if (!existsSync(this.opts.stateFile)) return;
      const raw = JSON.parse(readFileSync(this.opts.stateFile, 'utf8')) as Partial<PersistedState>;
      if (Array.isArray(raw.allowedChats)) {
        for (const c of raw.allowedChats) {
          if (c && typeof c.chatId === 'string') this.allowedChats.set(c.chatId, c);
        }
      }
      if (typeof raw.lastUpdateId === 'number') this.lastUpdateId = raw.lastUpdateId;
      if (typeof raw.paused === 'boolean') this.paused = raw.paused;
    } catch {
      /* ignore corrupt state */
    }
  }

  private saveState(): void {
    try {
      const dir = dirname(this.opts.stateFile);
      mkdirSync(dir, { recursive: true });
      const data: PersistedState = {
        allowedChats: [...this.allowedChats.values()],
        lastUpdateId: this.lastUpdateId,
        paused: this.paused,
      };
      const tmp = `${this.opts.stateFile}.tmp-${process.pid}`;
      writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
      renameSync(tmp, this.opts.stateFile);
    } catch {
      /* ignore */
    }
  }

  private writeAudit(event: string, data: Record<string, unknown>): void {
    if (!this.opts.auditFile) return;
    try {
      mkdirSync(dirname(this.opts.auditFile), { recursive: true });
      const line = redact(JSON.stringify({ at: new Date().toISOString(), event, ...data }));
      appendFileSync(this.opts.auditFile, line + '\n', 'utf8');
    } catch {
      /* ignore */
    }
  }

  getStatus(autoStart = false): TelegramWorkerStatus {
    const activeCode =
      this.pairingCode && Date.parse(this.pairingCode.expiresAt) > Date.now() ? this.pairingCode : undefined;
    return {
      running: this.running,
      paused: this.paused,
      pid: process.pid,
      botUsername: this.botUsername,
      allowedChats: [...this.allowedChats.values()],
      pairingCode: activeCode,
      autoStart,
      lastError: this.lastError,
      activeSessions: this.opts.bridge.activeCount(),
    };
  }

  private emitStatus(): void {
    this.opts.onStatusChange?.(this.getStatus());
  }

  generatePairingCode(ttlMs = 300_000): TelegramPairingCode {
    const code = String(Math.floor(100_000 + Math.random() * 900_000));
    this.pairingCode = {
      code,
      expiresAt: new Date(Date.now() + ttlMs).toISOString(),
    };
    this.writeAudit('telegram.pair.generated', { expiresAt: this.pairingCode.expiresAt });
    this.emitStatus();
    return this.pairingCode;
  }

  revokeChat(chatId: string): void {
    this.allowedChats.delete(String(chatId));
    this.saveState();
    this.writeAudit('telegram.chat.revoked', { chatId: String(chatId) });
    this.emitStatus();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.saveState();
    this.writeAudit('telegram.worker.pause', { paused });
    this.emitStatus();
  }

  private async apiCall(method: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<any> {
    const res = await fetch(`${this.apiBase}/bot${this.opts.token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: signal ?? AbortSignal.timeout(35_000),
    });
    const json = (await res.json().catch(() => null)) as { ok?: boolean; result?: any; description?: string } | null;
    if (!res.ok || !json?.ok) {
      throw new Error(redact(json?.description || `Telegram HTTP ${res.status}`));
    }
    return json.result;
  }

  private async sendMessage(chatId: string, text: string, extra: Record<string, unknown> = {}): Promise<void> {
    const trimmed = text.length > 3900 ? text.slice(0, 3900) + '\n…(đã rút gọn)' : text;
    await this.apiCall('sendMessage', { chat_id: chatId, text: trimmed, ...extra });
  }

  private checkRateLimit(chatId: string, now = Date.now()): boolean {
    const prev = this.rateBuckets.get(chatId) ?? [];
    const recent = prev.filter((t) => now - t < this.rateLimitWindowMs);
    if (recent.length >= this.rateLimitMax) {
      this.rateBuckets.set(chatId, recent);
      return false;
    }
    recent.push(now);
    this.rateBuckets.set(chatId, recent);
    return true;
  }

  async handleUpdate(update: any): Promise<void> {
    if (!update || typeof update !== 'object') return;
    const updateId = typeof update.update_id === 'number' ? update.update_id : NaN;
    if (!Number.isFinite(updateId)) return;
    if (updateId <= this.lastUpdateId || this.seenUpdates.has(updateId)) {
      return;
    }
    this.seenUpdates.add(updateId);
    if (this.seenUpdates.size > 1000) {
      const oldest = this.seenUpdates.values().next().value;
      if (oldest !== undefined) this.seenUpdates.delete(oldest);
    }
    this.lastUpdateId = Math.max(this.lastUpdateId, updateId);
    this.saveState();

    if (update.callback_query) {
      await this.handleCallback(update.callback_query);
      return;
    }
    const msg = update.message;
    if (!msg || !msg.chat) return;
    const chatId = String(msg.chat.id);
    const threadId = msg.message_thread_id ? String(msg.message_thread_id) : '0';
    const chatKey = `${chatId}:${threadId}`;
    const text = typeof msg.text === 'string' ? msg.text.trim() : '';
    if (!text) return;

    if (text.startsWith('/pair')) {
      const code = text.slice('/pair'.length).trim();
      const valid =
        this.pairingCode &&
        this.pairingCode.code === code &&
        Date.parse(this.pairingCode.expiresAt) > Date.now();
      if (!valid) {
        this.writeAudit('telegram.pair.failed', { chatId });
        await this.sendMessage(chatId, 'Mã ghép nối không đúng hoặc đã hết hạn.');
        return;
      }
      this.allowedChats.set(chatId, {
        chatId,
        userId: msg.from?.id ? String(msg.from.id) : undefined,
        username: msg.from?.username || msg.from?.first_name,
        pairedAt: new Date().toISOString(),
      });
      this.pairingCode = undefined;
      this.saveState();
      this.writeAudit('telegram.pair.ok', { chatId, username: msg.from?.username });
      this.emitStatus();
      await this.sendMessage(chatId, 'Đã ghép nối thành công. Bạn có thể gửi yêu cầu cho Muse.');
      return;
    }

    if (!this.allowedChats.has(chatId)) {
      this.writeAudit('telegram.unauthorized', { chatId });
      await this.sendMessage(chatId, 'Chat chưa được cấp phép. Hãy tạo mã ghép nối trong Muse Desktop và gửi /pair <mã>.');
      return;
    }

    if (!this.checkRateLimit(chatId)) {
      this.writeAudit('telegram.ratelimit', { chatId });
      await this.sendMessage(chatId, 'Bạn gửi quá nhanh. Vui lòng đợi một lát.');
      return;
    }

    if (text.startsWith('/')) {
      const cmd = text.split(/\s+/)[0].toLowerCase().split('@')[0];
      if (!ALLOWED_COMMANDS.has(cmd)) {
        await this.sendMessage(chatId, `Lệnh không được hỗ trợ: ${cmd}. Hỗ trợ: /status, /pause, /resume, /stop, /new`);
        return;
      }
      if (cmd === '/start' || cmd === '/help') {
        await this.sendMessage(
          chatId,
          'Muse Desktop Telegram Worker đã sẵn sàng. Hãy gửi tin nhắn bất kỳ để trò chuyện với Muse.\nCác lệnh hỗ trợ: /status, /new, /pause, /resume, /stop, /help',
        );
        return;
      }
      if (cmd === '/status') {
        await this.sendMessage(
          chatId,
          `Trạng thái: ${this.paused ? 'Đang tạm dừng' : 'Đang hoạt động'} · Số phiên: ${this.opts.bridge.activeCount()}`,
        );
        return;
      }
      if (cmd === '/pause' || cmd === '/stop') {
        this.setPaused(true);
        await this.sendMessage(chatId, 'Đã tạm dừng Telegram worker.');
        return;
      }
      if (cmd === '/resume') {
        this.setPaused(false);
        await this.sendMessage(chatId, 'Đã tiếp tục Telegram worker.');
        return;
      }
      if (cmd === '/new') {
        this.opts.bridge.resetSession(chatKey);
        await this.sendMessage(chatId, 'Đã tạo session mới cho cuộc trò chuyện này.');
        return;
      }
    }

    if (this.paused) {
      await this.sendMessage(chatId, 'Telegram worker đang tạm dừng. Gửi /resume để tiếp tục.');
      return;
    }

    this.writeAudit('telegram.prompt', { chatId, len: text.length });
    try {
      const res = await this.opts.bridge.sendPrompt(chatKey, text, (req) => this.requestApproval(chatId, req));
      await this.sendMessage(chatId, res.reply);
    } catch (e) {
      const errText = redact(e instanceof Error ? e.message : String(e));
      this.writeAudit('telegram.prompt.error', { chatId, error: errText });
      await this.sendMessage(chatId, `Lỗi xử lý: ${errText}`);
    }
  }

  private requestApproval(chatId: string, req: ApprovalPrompt): Promise<boolean> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pendingApprovals.delete(req.id);
        resolve(false);
      }, 120_000);
      this.pendingApprovals.set(req.id, { chatId, resolve, timer });
      void this.sendMessage(chatId, `Cần phê duyệt: ${req.title}${req.detail ? `\n${req.detail}` : ''}`, {
        reply_markup: {
          inline_keyboard: [
            [
              { text: 'Phê duyệt', callback_data: `approve:${req.id}` },
              { text: 'Từ chối', callback_data: `deny:${req.id}` },
            ],
          ],
        },
      }).catch(() => {
        clearTimeout(timer);
        this.pendingApprovals.delete(req.id);
        resolve(false);
      });
    });
  }

  private async handleCallback(cb: any): Promise<void> {
    const chatId = String(cb.message?.chat?.id ?? cb.from?.id ?? '');
    if (!this.allowedChats.has(chatId)) {
      await this.apiCall('answerCallbackQuery', { callback_query_id: cb.id, text: 'Không có quyền.' }).catch(() => {});
      return;
    }
    const data = String(cb.data || '');
    const [action, reqId] = data.split(':');
    const pending = reqId ? this.pendingApprovals.get(reqId) : undefined;
    if (!pending || pending.chatId !== chatId) {
      await this.apiCall('answerCallbackQuery', { callback_query_id: cb.id, text: 'Yêu cầu đã hết hạn.' }).catch(() => {});
      return;
    }
    clearTimeout(pending.timer);
    this.pendingApprovals.delete(reqId);
    const approved = action === 'approve';
    this.writeAudit('telegram.approval', { chatId, reqId, approved });
    pending.resolve(approved);
    await this.apiCall('answerCallbackQuery', {
      callback_query_id: cb.id,
      text: approved ? 'Đã phê duyệt.' : 'Đã từ chối.',
    }).catch(() => {});
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.lastError = undefined;
    try {
      const me = await this.apiCall('getMe', {});
      this.botUsername = me?.username ? String(me.username) : undefined;
    } catch (e) {
      this.lastError = redact(e instanceof Error ? e.message : String(e));
      this.running = false;
      this.emitStatus();
      throw e;
    }
    this.emitStatus();
    this.abortCtrl = new AbortController();
    this.loopPromise = this.pollLoop(this.abortCtrl.signal);
  }

  private async pollLoop(signal: AbortSignal): Promise<void> {
    while (!signal.aborted && this.running) {
      try {
        const updates = (await this.apiCall(
          'getUpdates',
          {
            offset: this.lastUpdateId ? this.lastUpdateId + 1 : undefined,
            timeout: this.pollTimeoutSec,
          },
          signal,
        )) as any[];
        if (Array.isArray(updates)) {
          for (const u of updates) await this.handleUpdate(u);
        }
      } catch (e) {
        if (signal.aborted) break;
        this.lastError = redact(e instanceof Error ? e.message : String(e));
        this.emitStatus();
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
  }

  async stop(): Promise<void> {
    this.running = false;
    this.abortCtrl?.abort();
    for (const p of this.pendingApprovals.values()) {
      clearTimeout(p.timer);
      p.resolve(false);
    }
    this.pendingApprovals.clear();
    await this.loopPromise?.catch(() => {});
    await this.opts.bridge.stop();
    this.emitStatus();
  }
}
