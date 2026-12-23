import { app } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { TelegramPairingCode, TelegramWorkerStatus } from '../shared/telegram';
import { dataPath } from './app-paths';
import { getPrefs, setPrefs } from './prefs';
import type { SecretStore } from './secret-store';

export class TelegramManager {
  private proc: ChildProcess | null = null;
  private buf = '';
  private statusCache: TelegramWorkerStatus = {
    running: false,
    paused: false,
    allowedChats: [],
    autoStart: false,
    activeSessions: 0,
  };
  private pairWaiters: Array<(p: TelegramPairingCode | undefined) => void> = [];

  constructor(private readonly secrets: SecretStore) {
    this.loadPersisted();
  }

  private stateFile(): string {
    return resolve(dataPath('audit'), '..', 'telegram-worker.json');
  }

  private loadPersisted(): void {
    const prefs = getPrefs();
    this.statusCache.autoStart = !!prefs.telegramAutoStart;
    try {
      const f = this.stateFile();
      if (existsSync(f)) {
        const raw = JSON.parse(readFileSync(f, 'utf8')) as { allowedChats?: any[]; paused?: boolean };
        if (Array.isArray(raw.allowedChats)) this.statusCache.allowedChats = raw.allowedChats;
        if (typeof raw.paused === 'boolean') this.statusCache.paused = raw.paused;
      }
    } catch {
      /* ignore */
    }
  }

  status(): TelegramWorkerStatus {
    this.statusCache.autoStart = !!getPrefs().telegramAutoStart;
    if (!this.proc) this.loadPersisted();
    return { ...this.statusCache };
  }

  async start(cliCommand = 'muse'): Promise<{ ok: boolean; status: TelegramWorkerStatus; error?: string }> {
    if (this.proc) return { ok: true, status: this.status() };
    const tokenRes = this.secrets.get('telegram.botToken');
    if (!tokenRes.ok || !tokenRes.value) {
      const err = 'Chưa có telegram.botToken hợp lệ trong Cài đặt ▸ Bí mật.';
      this.statusCache.lastError = err;
      return { ok: false, status: this.status(), error: err };
    }
    const entry = join(app.getAppPath(), 'dist', 'muse-host', 'index.js');
    if (!existsSync(entry)) {
      const err = 'Chưa tìm thấy dist/muse-host/index.js (hãy chạy npm run build).';
      this.statusCache.lastError = err;
      return { ok: false, status: this.status(), error: err };
    }

    const child = spawn(
      process.execPath,
      [entry, 'telegram', '--state', this.stateFile(), '--audit', join(dataPath('audit'), 'telegram-audit.jsonl'), '--cli', cliCommand, '--cwd', dataPath('general')],
      {
        env: {
          ...process.env,
          ELECTRON_RUN_AS_NODE: '1',
          TELEGRAM_BOT_TOKEN: tokenRes.value,
        },
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      },
    );
    this.proc = child;
    this.statusCache.lastError = undefined;
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      this.buf += chunk;
      let nl = this.buf.indexOf('\n');
      while (nl >= 0) {
        const line = this.buf.slice(0, nl).trim();
        this.buf = this.buf.slice(nl + 1);
        if (line) {
          try {
            const msg = JSON.parse(line) as { type: string; status?: TelegramWorkerStatus; pairingCode?: TelegramPairingCode };
            if (msg.status) {
              this.statusCache = { ...msg.status, autoStart: !!getPrefs().telegramAutoStart };
            }
            if (msg.type === 'pair') {
              const w = this.pairWaiters.shift();
              w?.(msg.pairingCode);
            }
          } catch {
            /* ignore */
          }
        }
        nl = this.buf.indexOf('\n');
      }
    });
    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk: string) => {
      this.statusCache.lastError = chunk.trim().slice(0, 300);
    });
    child.on('exit', () => {
      this.proc = null;
      this.statusCache.running = false;
      this.statusCache.pid = undefined;
      while (this.pairWaiters.length) this.pairWaiters.shift()?.(undefined);
    });

    await new Promise((r) => setTimeout(r, 400));
    return { ok: !this.statusCache.lastError, status: this.status(), error: this.statusCache.lastError };
  }

  async stop(): Promise<TelegramWorkerStatus> {
    if (this.proc) {
      try {
        this.proc.stdin?.write(JSON.stringify({ cmd: 'stop' }) + '\n');
      } catch {
        /* ignore */
      }
      await new Promise((r) => setTimeout(r, 250));
      if (this.proc) {
        this.proc.kill();
        this.proc = null;
      }
    }
    this.statusCache.running = false;
    this.statusCache.pid = undefined;
    return this.status();
  }

  setPaused(paused: boolean): TelegramWorkerStatus {
    this.proc?.stdin?.write(JSON.stringify({ cmd: 'pause', paused }) + '\n');
    this.statusCache.paused = paused;
    return this.status();
  }

  async generatePairingCode(): Promise<TelegramPairingCode | undefined> {
    if (!this.proc) return undefined;
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(undefined), 3000);
      this.pairWaiters.push((p) => {
        clearTimeout(timer);
        resolve(p);
      });
      this.proc?.stdin?.write(JSON.stringify({ cmd: 'pair' }) + '\n');
    });
  }

  revokeChat(chatId: string): TelegramWorkerStatus {
    this.proc?.stdin?.write(JSON.stringify({ cmd: 'revoke', chatId }) + '\n');
    this.statusCache.allowedChats = this.statusCache.allowedChats.filter((c) => c.chatId !== chatId);
    return this.status();
  }

  async setAutoStart(enabled: boolean): Promise<TelegramWorkerStatus> {
    await setPrefs({ telegramAutoStart: enabled });
    if (process.platform === 'win32' || process.platform === 'darwin') {
      try {
        app.setLoginItemSettings({ openAtLogin: enabled });
      } catch {
        /* ignore in test/portable */
      }
    }
    this.statusCache.autoStart = enabled;
    return this.status();
  }
}
