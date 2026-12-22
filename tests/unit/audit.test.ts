import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AUDIT_DETAILS_MAX, AUDIT_FIELD_MAX, auditForMcpSave, auditForMethod, auditLine, parseAuditLine, sanitizeAuditEntry, type AuditEntry } from '../../src/shared/audit';
import { AuditLog, auditDir } from '../../src/main/audit-log';
import { REDACTED } from '../../src/shared/redact';

const entry = (over: Partial<AuditEntry> = {}): AuditEntry => ({ at: '2026-12-22T10:00:00.000Z', action: 'muse mcp add-json', risk: 'execute', ok: true, origin: 'user', ...over });

describe('sanitizeAuditEntry', () => {
  it('redacts tokens in every text field', () => {
    const gh = 'ghp_' + 'a'.repeat(36);
    const e = sanitizeAuditEntry(entry({ target: `https://x.test/?token=${gh}`, details: ['Authorization: Bearer abcdef0123456789', `env GITHUB_TOKEN=${gh}`], error: `failed: password=hunter2` }));
    const text = JSON.stringify(e);
    expect(text).not.toContain(gh);
    expect(text).not.toContain('abcdef0123456789');
    expect(text).not.toContain('hunter2');
    expect(e.details?.[0]).toBe(`Authorization: Bearer ${REDACTED}`);
  });

  it('bounds field length and detail count, folds newlines, drops empty fields', () => {
    const e = sanitizeAuditEntry(entry({ target: 'x'.repeat(AUDIT_FIELD_MAX + 50), details: [...Array.from({ length: AUDIT_DETAILS_MAX + 5 }, (_, i) => `d${i}`), ''], error: 'line1\nline2' }));
    expect(e.target!.length).toBe(AUDIT_FIELD_MAX);
    expect(e.details).toHaveLength(AUDIT_DETAILS_MAX);
    expect(e.error).toBe('line1 line2');
    expect('details' in sanitizeAuditEntry(entry({ details: [] }))).toBe(false);
    expect('target' in sanitizeAuditEntry(entry({ target: '' }))).toBe(false);
  });

  it('round-trips through one JSONL line; foreign lines are skipped', () => {
    const line = auditLine(entry({ details: ['a'] }));
    expect(line).not.toContain('\n');
    expect(parseAuditLine(line)).toEqual(entry({ details: ['a'] }));
    expect(parseAuditLine('')).toBeNull();
    expect(parseAuditLine('{"at":"x","action":"y","ok":true,"risk":"nuke"}')).toBeNull();
    expect(parseAuditLine('{"at":"x","action":"y"')).toBeNull();
    expect(parseAuditLine('not json')).toBeNull();
  });
});

describe('auditForMethod', () => {
  it('keeps key paths of settings writes, never their values', () => {
    const one = auditForMethod('settings/writeValue', { keyPath: 'provider.api_key', value: 'sk-' + 'z'.repeat(30) });
    expect(one).toEqual({ action: 'settings/writeValue', risk: 'write', details: ['khoá provider.api_key'] });
    const many = auditForMethod('settings/writeMany', { edits: [{ keyPath: 'model', value: 'm' }, { keyPath: 'provider', value: 'meta' }] });
    expect(many?.details).toEqual(['khoá model', 'khoá provider']);
    expect(JSON.stringify(many)).not.toContain('meta"');
  });

  it('files allowAll and shell commands as execute', () => {
    expect(auditForMethod('session/setApprovalMode', { sessionId: 's1', mode: 'allowAll' })).toMatchObject({ risk: 'execute', target: 's1' });
    expect(auditForMethod('session/setApprovalMode', { sessionId: 's1', mode: 'onRequest' })?.risk).toBe('write');
    expect(auditForMethod('session/userShell', { sessionId: 's1', commandText: 'git status' })).toMatchObject({ risk: 'execute', details: ['lệnh: git status'] });
    expect(auditForMethod('approval/decide', { sessionId: 's1', approvalId: 'a', choiceId: 'allow' })).toMatchObject({ risk: 'execute', details: ['lựa chọn allow'] });
  });

  it('leaves reads and turns out (no prompt text in the log)', () => {
    expect(auditForMethod('turn/start', { sessionId: 's', input: [{ type: 'text', text: 'secret prompt' }] })).toBeNull();
    expect(auditForMethod('session/read', { sessionId: 's' })).toBeNull();
    expect(auditForMethod('usage/read', {})).toBeNull();
  });

  it('a shell command with a token is masked once written', () => {
    const f = auditForMethod('session/userShell', { sessionId: 's', commandText: 'curl -H "Authorization: Bearer abcdef0123456789" https://x' })!;
    const line = auditLine({ ...entry(), ...f });
    expect(line).not.toContain('abcdef0123456789');
  });
});

describe('AuditLog', () => {
  const dirs: string[] = [];
  const tmp = () => {
    const d = mkdtempSync(join(tmpdir(), 'muse-audit-'));
    dirs.push(d);
    return d;
  };
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('appends redacted JSONL and reads newest first', () => {
    const log = new AuditLog(join(tmp(), 'audit'));
    expect(log.read()).toEqual([]);
    expect(log.append(entry({ action: 'a1', details: ['password=hunter2'] }))).toBe(true);
    log.append(entry({ action: 'a2' }));
    const text = readFileSync(log.path, 'utf8');
    expect(text.trim().split('\n')).toHaveLength(2);
    expect(text).not.toContain('hunter2');
    expect(log.read().map((e) => e.action)).toEqual(['a2', 'a1']);
    expect(log.read(1).map((e) => e.action)).toEqual(['a2']);
  });

  it('rotates at the size limit and keeps at most N files', () => {
    const dir = join(tmp(), 'audit');
    const log = new AuditLog(dir, { maxBytes: 400, files: 3 });
    for (let i = 0; i < 40; i++) log.append(entry({ action: `act-${String(i).padStart(2, '0')}`, details: ['x'.repeat(60)] }));
    expect(existsSync(join(dir, 'audit.jsonl'))).toBe(true);
    expect(existsSync(join(dir, 'audit.1.jsonl'))).toBe(true);
    expect(existsSync(join(dir, 'audit.2.jsonl'))).toBe(true);
    expect(existsSync(join(dir, 'audit.3.jsonl'))).toBe(false);
    for (const f of ['audit.jsonl', 'audit.1.jsonl', 'audit.2.jsonl']) expect(readFileSync(join(dir, f)).length).toBeLessThanOrEqual(400);
    const all = log.read(1000).map((e) => e.action);
    expect(all[0]).toBe('act-39');
    // Newest first, strictly descending, oldest entries dropped with the oldest file.
    expect([...all].sort().reverse()).toEqual(all);
    expect(all).not.toContain('act-00');
  });

  it('an MCP save never writes credentials from args, env or headers to audit.jsonl', () => {
    const secrets = ['abcd1234efgh5678', 'tok_9f8e7d6c5b4a', 'hunter2', 's3cr3t-value', 'envSecret999', 'hdrSecret777'];
    const config = {
      command: 'npx',
      args: ['-y', 'some-mcp', '--api-key', secrets[0], '--token', secrets[1], '--password', secrets[2], `--client-secret=${secrets[3]}`],
      env: { MY_API_KEY: secrets[4] },
      headers: { Authorization: `Bearer ${secrets[5]}` },
    };
    const log = new AuditLog(join(tmp(), 'audit'));
    const facts = auditForMcpSave({ name: 'srv', scope: 'user', json: JSON.stringify(config) });
    log.append(entry({ ...facts }));
    const text = readFileSync(log.path, 'utf8');
    for (const s of secrets) expect(text).not.toContain(s);
    expect(log.read()[0].details).toEqual(['phạm vi user', `stdio: npx -y some-mcp --api-key •••• --token •••• --password •••• --client-secret=${REDACTED}`]);
  });

  it('skips a half-written line and never throws on a broken location', () => {
    const dir = tmp();
    const log = new AuditLog(dir);
    log.append(entry({ action: 'ok-1' }));
    writeFileSync(log.path, readFileSync(log.path, 'utf8') + '{"at":"2026', 'utf8');
    expect(log.read().map((e) => e.action)).toEqual(['ok-1']);
    // A file where the folder should be: append reports failure instead of throwing.
    const blocked = join(dir, 'blocked');
    writeFileSync(blocked, 'x');
    expect(new AuditLog(join(blocked, 'audit')).append(entry())).toBe(false);
  });

  it('lives under the verification folder when MUSE_DESKTOP_USER_DATA is set', () => {
    const before = process.env.MUSE_DESKTOP_USER_DATA;
    process.env.MUSE_DESKTOP_USER_DATA = 'C:\\tmp\\muse-e2e';
    try {
      expect(auditDir()).toBe(join('C:\\tmp\\muse-e2e', 'data', 'audit'));
    } finally {
      if (before === undefined) delete process.env.MUSE_DESKTOP_USER_DATA;
      else process.env.MUSE_DESKTOP_USER_DATA = before;
    }
  });
});
