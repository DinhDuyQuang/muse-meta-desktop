import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import type { DbBackup, DbStatus } from '../shared/ipc';
import { MIGRATIONS, type Migration } from './db-migrations';

/**
 * Muse Desktop's own SQLite database (`<data>/db/app.db`, STORE-01), on
 * Node's built-in `node:sqlite` (Electron 44 = Node 24.22, SQLite 3.53.4
 * with FTS5). Lives outside every project and outside the CLI's folders.
 *
 * - `open()` never throws: any failure leaves `state: 'error'` with a
 *   Vietnamese `message`, and the app shows the recovery screen.
 * - Pending migrations run one by one inside `BEGIN IMMEDIATE … COMMIT`;
 *   a failing one is rolled back and the DB stays at the previous version.
 * - Before migrating a database that already has applied migrations, a copy
 *   is written to `<dir>/backups/app-<UTC stamp>-v<from>.db` (newest 5 kept).
 *
 * No `electron` import, so the unit tests run it in plain Node.
 */

export const DB_FILE = 'app.db';
export const BACKUP_DIR = 'backups';
export const KEEP_BACKUPS = 5;
const BACKUP_NAME = /^app-[0-9TZ-]+-v\d+\.db$/;

export interface AppDataStoreOptions {
  migrations?: readonly Migration[];
  keepBackups?: number;
  now?: () => Date;
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const stamp = (d: Date) => d.toISOString().replace(/[:.]/g, '-');

export class AppDataStore {
  private conn: DatabaseSync | null = null;
  private dirPath = '';
  private state: DbStatus['state'] = 'error';
  private version = 0;
  private fts5 = false;
  private integrity: string | null = null;
  private message: string | undefined = 'Cơ sở dữ liệu chưa được mở.';
  private readonly migrations: readonly Migration[];
  private readonly keep: number;
  private readonly now: () => Date;

  constructor(opts: AppDataStoreOptions = {}) {
    this.migrations = [...(opts.migrations ?? MIGRATIONS)].sort((a, b) => a.version - b.version);
    this.keep = Math.max(1, opts.keepBackups ?? KEEP_BACKUPS);
    this.now = opts.now ?? (() => new Date());
  }

  get dir(): string {
    return this.dirPath;
  }

  get path(): string {
    return join(this.dirPath, DB_FILE);
  }

  get backupDir(): string {
    return join(this.dirPath, BACKUP_DIR);
  }

  get latest(): number {
    return this.migrations.length ? this.migrations[this.migrations.length - 1].version : 0;
  }

  /** The open connection for later modules; null while the database is in the error state. */
  get db(): DatabaseSync | null {
    return this.state === 'ok' ? this.conn : null;
  }

  /** Opens (or creates) `<dir>/app.db`, checks it and applies pending migrations. Never throws. */
  async open(dir: string): Promise<DbStatus> {
    this.close();
    this.dirPath = dir;
    this.version = 0;
    this.fts5 = false;
    this.integrity = null;
    try {
      mkdirSync(dir, { recursive: true });
      const db = new DatabaseSync(this.path, { timeout: 5000 });
      this.conn = db;
      db.exec('PRAGMA journal_mode = WAL');
      db.exec('PRAGMA foreign_keys = ON');
      const check = this.integrityCheck();
      if (check !== 'ok') return this.fail(`Cơ sở dữ liệu bị hỏng (integrity_check: ${check}).`);
      const had = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'migrations'").get();
      db.exec('CREATE TABLE IF NOT EXISTS migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)');
      this.version = this.readVersion();
      const pending = this.migrations.filter((m) => m.version > this.version);
      if (pending.length && had && this.version > 0) await this.writeBackup(this.version);
      for (const m of pending) {
        try {
          db.exec('BEGIN IMMEDIATE');
          m.up(db);
          db.prepare('INSERT INTO migrations (version, name, applied_at) VALUES (?, ?, ?)').run(m.version, m.name, this.now().toISOString());
          db.exec('COMMIT');
          this.version = m.version;
        } catch (e) {
          try {
            if (db.isTransaction) db.exec('ROLLBACK');
          } catch {
            /* the error below is what matters */
          }
          return this.fail(`Không áp dụng được migration v${m.version} (${m.name}): ${errText(e)}. Cơ sở dữ liệu vẫn ở phiên bản ${this.version}.`);
        }
      }
      this.fts5 = this.probeFts5();
      this.state = 'ok';
      this.message = undefined;
    } catch (e) {
      return this.fail(`Không mở được cơ sở dữ liệu: ${errText(e)}.`);
    }
    return this.status();
  }

  status(): DbStatus {
    let sizeBytes = 0;
    for (const f of [this.path, `${this.path}-wal`]) {
      try {
        sizeBytes += statSync(f).size;
      } catch {
        /* missing */
      }
    }
    return {
      state: this.state,
      path: this.path,
      version: this.version,
      latest: this.latest,
      sizeBytes,
      fts5: this.fts5,
      integrity: this.integrity,
      backups: this.listBackups(),
      ...(this.message ? { message: this.message } : {}),
    };
  }

  /** First line of `PRAGMA integrity_check` (`ok` when healthy). */
  integrityCheck(): string {
    if (!this.conn) {
      this.integrity = null;
      return 'không có kết nối';
    }
    const row = this.conn.prepare('PRAGMA integrity_check').get() as Record<string, unknown> | undefined;
    const first = row ? String(Object.values(row)[0] ?? '') : '';
    this.integrity = first || 'không rõ';
    return this.integrity;
  }

  listBackups(): DbBackup[] {
    let names: string[] = [];
    try {
      names = readdirSync(this.backupDir).filter((n) => BACKUP_NAME.test(n));
    } catch {
      return [];
    }
    const out: DbBackup[] = [];
    for (const name of names.sort().reverse()) {
      try {
        const st = statSync(join(this.backupDir, name));
        out.push({ name, at: st.mtime.toISOString(), bytes: st.size });
      } catch {
        /* removed meanwhile */
      }
    }
    return out;
  }

  /** Backup of the healthy database (the button in Diagnostics). */
  async backupNow(): Promise<{ ok: boolean; name?: string; error?: string }> {
    if (this.state !== 'ok' || !this.conn) return { ok: false, error: 'Cơ sở dữ liệu đang lỗi, không sao lưu được.' };
    try {
      return { ok: true, name: await this.writeBackup(this.version) };
    } catch (e) {
      return { ok: false, error: `Không sao lưu được: ${errText(e)}` };
    }
  }

  /** Replaces `app.db` with a listed backup; the current file is kept as `app.db.before-restore-<stamp>`. */
  async restoreBackup(name: unknown): Promise<{ ok: boolean; error?: string }> {
    if (typeof name !== 'string' || !BACKUP_NAME.test(name)) return { ok: false, error: 'Tên bản sao lưu không hợp lệ.' };
    const src = join(this.backupDir, name);
    if (!existsSync(src)) return { ok: false, error: 'Không tìm thấy bản sao lưu.' };
    const dir = this.dirPath;
    try {
      this.close();
      this.moveAside(`before-restore-${stamp(this.now())}`);
      copyFileSync(src, this.path);
    } catch (e) {
      await this.open(dir);
      return { ok: false, error: `Không khôi phục được: ${errText(e)}` };
    }
    const s = await this.open(dir);
    return s.state === 'ok' ? { ok: true } : { ok: false, error: s.message };
  }

  /** Keeps the broken file as `app.db.broken-<stamp>` and creates an empty database. */
  async resetBroken(): Promise<{ ok: boolean; error?: string }> {
    const dir = this.dirPath;
    try {
      this.close();
      this.moveAside(`broken-${stamp(this.now())}`);
    } catch (e) {
      await this.open(dir);
      return { ok: false, error: `Không đổi tên được file hỏng: ${errText(e)}` };
    }
    const s = await this.open(dir);
    return s.state === 'ok' ? { ok: true } : { ok: false, error: s.message };
  }

  close(): void {
    try {
      this.conn?.close();
    } catch {
      /* already closed */
    }
    this.conn = null;
  }

  private fail(message: string): DbStatus {
    this.state = 'error';
    this.message = message;
    return this.status();
  }

  private readVersion(): number {
    const row = this.conn!.prepare('SELECT MAX(version) AS v FROM migrations').get() as { v: number | null } | undefined;
    return Number(row?.v ?? 0) || 0;
  }

  private probeFts5(): boolean {
    try {
      this.conn!.exec('CREATE VIRTUAL TABLE temp.fts_probe USING fts5(x)');
      this.conn!.exec('DROP TABLE temp.fts_probe');
      return true;
    } catch {
      return false;
    }
  }

  /** `app.db` (and its WAL/SHM files) → `app.db.<suffix>[-wal|-shm]`; a stale WAL must never meet a replaced file. */
  private moveAside(suffix: string): void {
    if (existsSync(this.path)) renameSync(this.path, `${this.path}.${suffix}`);
    for (const ext of ['-wal', '-shm']) {
      const f = `${this.path}${ext}`;
      if (existsSync(f)) renameSync(f, `${this.path}.${suffix}${ext}`);
    }
  }

  private async writeBackup(version: number): Promise<string> {
    mkdirSync(this.backupDir, { recursive: true });
    let t = this.now().getTime();
    let name = `app-${stamp(new Date(t))}-v${version}.db`;
    while (existsSync(join(this.backupDir, name))) name = `app-${stamp(new Date(++t))}-v${version}.db`;
    await backup(this.conn!, join(this.backupDir, name));
    for (const old of this.listBackups().slice(this.keep)) rmSync(join(this.backupDir, old.name), { force: true });
    return name;
  }
}
