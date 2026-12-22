import { describe, expect, it } from 'vitest';
import { redact, REDACTED } from '../../src/shared/redact';

describe('redact', () => {
  it('masks Authorization headers and bare bearer tokens', () => {
    expect(redact('Authorization: Bearer abcdef0123456789')).toBe(`Authorization: Bearer ${REDACTED}`);
    expect(redact('authorization=Basic dXNlcjpwYXNz')).toBe(`authorization=Basic ${REDACTED}`);
    expect(redact('{"Authorization":"Bearer abcdef0123456789"}')).toBe(`{"Authorization":"Bearer ${REDACTED}"}`);
    expect(redact('Proxy-Authorization: tok123456')).toBe(`Proxy-Authorization: ${REDACTED}`);
    expect(redact('sent bearer eyJhbGciOiJIUzI1NiJ9xx to server')).toBe(`sent bearer ${REDACTED} to server`);
  });

  it('masks secrets in URL queries and URL passwords', () => {
    expect(redact('GET https://api.example.com/v1/x?token=s3cr3t&page=2')).toBe(`GET https://api.example.com/v1/x?token=${REDACTED}&page=2`);
    expect(redact('wss://host:8443/ws?a=1&access_token=xyz#frag')).toBe(`wss://host:8443/ws?a=1&access_token=${REDACTED}#frag`);
    expect(redact('callback?code=4/0Ab12&state=ok')).toBe(`callback?code=${REDACTED}&state=ok`);
    expect(redact('https://user:hunter2@git.example.com/repo.git')).toBe(`https://user:${REDACTED}@git.example.com/repo.git`);
  });

  it('masks key/value pairs, JSON fields and environment variables', () => {
    expect(redact('{"token": "abc def", "name": "x"}')).toBe(`{"token": "${REDACTED}", "name": "x"}`);
    expect(redact("client_secret='zzz'")).toBe(`client_secret='${REDACTED}'`);
    expect(redact('password=hunter2 user=bob')).toBe(`password=${REDACTED} user=bob`);
    expect(redact('apiKey: k-123, region: eu')).toBe(`apiKey: ${REDACTED}, region: eu`);
    expect(redact('env GITHUB_TOKEN=ghx123 MUSE_API_KEY="q w"')).toBe(`env GITHUB_TOKEN=${REDACTED} MUSE_API_KEY="${REDACTED}"`);
  });

  it('masks well-known token formats on their own', () => {
    const gh = 'ghp_' + 'a'.repeat(36);
    const pat = 'github_pat_' + 'B1'.repeat(15);
    const sk = 'sk-' + 'x'.repeat(32);
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U';
    const tg = '123456789:' + 'A'.repeat(35);
    expect(redact(`clone failed for ${gh} at ${pat}`)).toBe(`clone failed for ${REDACTED} at ${REDACTED}`);
    expect(redact(`key ${sk}`)).toBe(`key ${REDACTED}`);
    expect(redact(`jwt ${jwt} end`)).toBe(`jwt ${REDACTED} end`);
    expect(redact(`bot ${tg}`)).toBe(`bot ${REDACTED}`);
  });

  it('leaves ordinary text alone', () => {
    const plain = [
      'muse serve listening on stdio (exit code 0)',
      'inputTokens: 1200, outputTokens: 340',
      'secretary: Alice',
      'password reset is required',
      'Đang tải session 0198a3c4-1111-7000-8000-000000000000',
      'C:\\Users\\quang\\AppData\\Local\\muse\\sessions\\2026\\05\\01',
    ];
    for (const s of plain) expect(redact(s)).toBe(s);
    expect(redact('')).toBe('');
    expect(redact(undefined)).toBeUndefined();
  });

  it('is idempotent', () => {
    const samples = [
      'Authorization: Bearer abcdef0123456789',
      'https://x.test/a?token=abc&key=def',
      '{"token": "abc", "secret": "def"}',
      'GITHUB_TOKEN=ghx123 password=p',
      'https://user:pw@host/x?token=1',
    ];
    for (const s of samples) {
      const once = redact(s);
      expect(once).not.toBe(s);
      expect(redact(once)).toBe(once);
    }
  });
});
