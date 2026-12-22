import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { auditLine, parseAuditLine, type AuditEntry } from '../shared/audit';

/**
 * Append-only JSONL audit log of actions that change data, permissions or
 * run commands (CORE-03). Entries are redacted before they reach the disk
 * (src/shared/audit.ts). The file rotates at 1 MB and keeps 5 files:
 * `audit.jsonl` (newest), `audit.1.jsonl` … `audit.4.jsonl` (oldest).
 *
 * No `electron` import, so the unit tests run it in plain Node.
 */

export const AUDIT_FILE = 'audit.jsonl';
export const AUDIT_MAX_BYTES = 1024 * 1024;
export const AUDIT_FILES = 5;

/**
 * `%LOCALAPPDATA%\Muse Desktop\data\audit` on Windows, `$XDG_DATA_HOME/muse-desktop/audit`
 * (fallback `~/.local/share`) elsewhere; `<MUSE_DESKTOP_USER_DATA>/audit` in verification runs.
 */
export function auditDir(): string {
  const test = process.env.MUSE_DESKTOP_USER_DATA;
  if (test) return join(test, 'audit');
  if (process.platform === 'win32') return join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'Muse Desktop', 'data', 'audit');
  const xdg = process.env.XDG_DATA_HOME?.trim();
  return join(xdg || join(homedir(), '.local', 'share'), 'muse-desktop', 'audit');
}

export class AuditLog {
  readonly dir: string;
  private readonly maxBytes: number;
  private readonly files: number;

  constructor(dir: string, opts: { maxBytes?: number; files?: number } = {}) {
    this.dir = dir;
    this.maxBytes = opts.maxBytes ?? AUDIT_MAX_BYTES;
    this.files = Math.max(1, opts.files ?? AUDIT_FILES);
  }

  get path(): string {
    return join(this.dir, AUDIT_FILE);
  }

  /** `audit.jsonl` for 0, `audit.<n>.jsonl` for older files. */
  private file(n: number): string {
    return n === 0 ? this.path : join(this.dir, `audit.${n}.jsonl`);
  }

  private rotate(): void {
    const last = this.file(this.files - 1);
    if (existsSync(last)) rmSync(last, { force: true });
    for (let n = this.files - 2; n >= 0; n--) {
      const from = this.file(n);
      if (existsSync(from)) renameSync(from, this.file(n + 1));
    }
  }

  /** Writes one entry. Never throws: a failed audit write must not break the action it records. */
  append(entry: AuditEntry): boolean {
    try {
      const line = auditLine(entry) + '\n';
      mkdirSync(this.dir, { recursive: true });
      const size = existsSync(this.path) ? statSync(this.path).size : 0;
      if (size > 0 && size + Buffer.byteLength(line) > this.maxBytes) this.rotate();
      appendFileSync(this.path, line, { encoding: 'utf8', mode: 0o600 });
      return true;
    } catch {
      return false;
    }
  }

  /** Newest first, across the rotated files, at most `limit` entries. */
  read(limit = 200): AuditEntry[] {
    const out: AuditEntry[] = [];
    for (let n = 0; n < this.files && out.length < limit; n++) {
      let text = '';
      try {
        text = readFileSync(this.file(n), 'utf8');
      } catch {
        continue;
      }
      const lines = text.split('\n');
      for (let i = lines.length - 1; i >= 0 && out.length < limit; i--) {
        const e = parseAuditLine(lines[i]);
        if (e) out.push(e);
      }
    }
    return out;
  }
}
