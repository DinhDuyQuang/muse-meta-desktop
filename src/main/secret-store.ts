import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, watch, writeFileSync, type FSWatcher } from 'node:fs';
import { arch, homedir, hostname, platform } from 'node:os';
import { dirname, join } from 'node:path';
import { SECRET_NAME_RE, secretUsage, type SecretKind, type SecretMeta, type SecretSetRequest } from '../shared/secrets';

/**
 * Device-bound encrypted SecretStore (`secrets.json`, Task 36).
 * Plaintext values are encrypted via `cipher` (Electron `safeStorage` in
 * production) and bound to `deviceId`. Never returns plaintext over IPC.
 * No `electron` import so unit tests run in Node.
 */

export interface SecretCipher {
  available(): boolean;
  encrypt(plain: string): string;
  decrypt(enc: string): string;
}

interface StoredSecretEntry {
  kind: SecretKind;
  enc?: string;
  value?: string;
  deviceId?: string;
  createdAt: string;
  expiresAt?: string;
  note?: string;
}

interface SecretsFile {
  schema_version: 1;
  deviceId: string;
  secrets: Record<string, StoredSecretEntry>;
}

export function computeDeviceId(): string {
  const raw = `${hostname()}|${platform()}|${arch()}|${homedir()}`;
  return createHash('sha256').update(raw).digest('hex');
}

export function secretsFilePath(): string {
  const t = process.env.MUSE_DESKTOP_USER_DATA;
  if (t) return join(t, 'secrets.json');
  const cfg = process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
  return join(cfg, 'muse-desktop', 'secrets.json');
}

export interface SecretStoreOptions {
  filePath?: string;
  cipher: SecretCipher;
  deviceId?: string;
}

export class SecretStore {
  readonly filePath: string;
  readonly deviceId: string;
  private readonly cipher: SecretCipher;
  private data: SecretsFile;
  private watcher: FSWatcher | null = null;

  constructor(opts: SecretStoreOptions) {
    this.filePath = opts.filePath || secretsFilePath();
    this.cipher = opts.cipher;
    this.deviceId = opts.deviceId || computeDeviceId();
    this.data = { schema_version: 1, deviceId: this.deviceId, secrets: {} };
    this.reload();
  }

  reload(): void {
    if (!existsSync(this.filePath)) {
      this.data = { schema_version: 1, deviceId: this.deviceId, secrets: {} };
      return;
    }
    try {
      const raw = JSON.parse(readFileSync(this.filePath, 'utf8')) as Partial<SecretsFile>;
      const secrets: Record<string, StoredSecretEntry> =
        raw.secrets && typeof raw.secrets === 'object' && !Array.isArray(raw.secrets) ? { ...raw.secrets } : {};
      let mutated = false;

      // Auto-encrypt any `"value"` added manually to `secrets.json`
      for (const [name, entry] of Object.entries(secrets)) {
        if (!entry || typeof entry !== 'object') {
          delete secrets[name];
          continue;
        }
        if (typeof entry.value === 'string' && entry.value && this.cipher.available()) {
          secrets[name] = {
            kind: entry.kind || 'other',
            enc: `v1:${this.cipher.encrypt(entry.value)}`,
            deviceId: this.deviceId,
            createdAt: entry.createdAt || new Date().toISOString(),
            ...(entry.expiresAt ? { expiresAt: entry.expiresAt } : {}),
            ...(entry.note ? { note: entry.note } : {}),
          };
          mutated = true;
        }
      }

      this.data = {
        schema_version: 1,
        deviceId: typeof raw.deviceId === 'string' && raw.deviceId ? raw.deviceId : this.deviceId,
        secrets,
      };
      if (mutated) this.saveAtomic();
    } catch {
      /* keep last valid in-memory state if file is temporarily mid-edit */
    }
  }

  private saveAtomic(): void {
    const dir = dirname(this.filePath);
    mkdirSync(dir, { recursive: true });
    const tmp = `${this.filePath}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.data, null, 2) + '\n', 'utf8');
    if (process.platform !== 'win32') {
      try {
        chmodSync(tmp, 0o600);
      } catch {
        /* best effort */
      }
    }
    renameSync(tmp, this.filePath);
    if (process.platform !== 'win32') {
      try {
        chmodSync(this.filePath, 0o600);
      } catch {
        /* best effort */
      }
    }
  }

  private decryptEntry(entry: StoredSecretEntry): { ok: true; value: string } | { ok: false; status: 'wrong-device' | 'unavailable'; error: string } {
    if (entry.deviceId && entry.deviceId !== this.deviceId) {
      return { ok: false, status: 'wrong-device', error: 'Secret của thiết bị khác, hãy nhập lại.' };
    }
    if (!this.cipher.available()) {
      return { ok: false, status: 'unavailable', error: 'Mã hoá hệ thống (safeStorage) không khả dụng.' };
    }
    if (!entry.enc || !entry.enc.startsWith('v1:')) {
      return { ok: false, status: 'wrong-device', error: 'Secret không giải mã được, hãy nhập lại.' };
    }
    try {
      const value = this.cipher.decrypt(entry.enc.slice(3));
      return { ok: true, value };
    } catch {
      return { ok: false, status: 'wrong-device', error: 'Secret của thiết bị khác hoặc bị hỏng, hãy nhập lại.' };
    }
  }

  list(): SecretMeta[] {
    const out: SecretMeta[] = [];
    for (const [name, entry] of Object.entries(this.data.secrets)) {
      const dec = this.decryptEntry(entry);
      out.push({
        name,
        kind: entry.kind || 'other',
        status: dec.ok ? 'ok' : dec.status,
        masked: '••••••••',
        createdAt: entry.createdAt,
        expiresAt: entry.expiresAt,
        note: entry.note,
        usedBy: secretUsage(name),
      });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Main-process only! Never expose via IPC. */
  get(name: string): { ok: boolean; value?: string; status: 'ok' | 'missing' | 'wrong-device' | 'unavailable'; error?: string } {
    const entry = this.data.secrets[name];
    if (!entry) return { ok: false, status: 'missing', error: `Chưa có secret "${name}".` };
    const dec = this.decryptEntry(entry);
    if (!dec.ok) return { ok: false, status: dec.status, error: dec.error };
    return { ok: true, value: dec.value, status: 'ok' };
  }

  set(req: SecretSetRequest, now = new Date().toISOString()): { ok: boolean; error?: string } {
    if (!req || !SECRET_NAME_RE.test(req.name || '')) {
      return { ok: false, error: 'Tên secret chỉ gồm chữ, số, dấu chấm, gạch dưới, gạch ngang (tối đa 128 ký tự).' };
    }
    if (typeof req.value !== 'string' || !req.value) {
      return { ok: false, error: 'Giá trị secret không được trống.' };
    }
    if (!this.cipher.available()) {
      return { ok: false, error: 'Mã hoá hệ thống (safeStorage) không khả dụng trên máy này.' };
    }
    this.data.deviceId = this.deviceId;
    this.data.secrets[req.name] = {
      kind: req.kind || 'other',
      enc: `v1:${this.cipher.encrypt(req.value)}`,
      deviceId: this.deviceId,
      createdAt: now,
      ...(req.expiresAt ? { expiresAt: req.expiresAt } : {}),
      ...(req.note ? { note: req.note.slice(0, 200) } : {}),
    };
    try {
      this.saveAtomic();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }

  remove(name: string): { ok: boolean; error?: string } {
    if (!this.data.secrets[name]) return { ok: true };
    delete this.data.secrets[name];
    try {
      this.saveAtomic();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }

  test(name: string): { ok: boolean; status: string; message: string } {
    const r = this.get(name);
    if (r.ok) return { ok: true, status: 'ok', message: 'Giải mã thành công trên thiết bị này.' };
    return { ok: false, status: r.status, message: r.error || 'Lỗi kiểm tra secret.' };
  }

  /** Env variables injected when spawning `muse serve` so CLI interpolates `${VAR}`. */
  mcpEnvSecrets(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const name of Object.keys(this.data.secrets)) {
      if (name.startsWith('mcp.env.')) {
        const envKey = name.slice('mcp.env.'.length);
        if (/^[A-Z_][A-Z0-9_]*$/.test(envKey)) {
          const r = this.get(name);
          if (r.ok && r.value) out[envKey] = r.value;
        }
      }
    }
    const tg = this.get('telegram.botToken');
    if (tg.ok && tg.value) out.TELEGRAM_BOT_TOKEN = tg.value;
    return out;
  }

  startWatch(): void {
    if (this.watcher) return;
    const dir = dirname(this.filePath);
    try {
      mkdirSync(dir, { recursive: true });
      this.watcher = watch(dir, (_ev, filename) => {
        if (!filename || filename === 'secrets.json') this.reload();
      });
    } catch {
      /* ignore watch errors */
    }
  }

  stopWatch(): void {
    this.watcher?.close();
    this.watcher = null;
  }
}
