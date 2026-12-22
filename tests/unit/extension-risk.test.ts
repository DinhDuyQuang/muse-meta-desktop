import { describe, expect, it } from 'vitest';
import { lineDiff, marketplaceSource, MASK, maskArgs, maskMcpConfig, mcpDiff, pluginSource, reviewMcp } from '../../src/shared/extension-risk';
import { REDACTED } from '../../src/shared/redact';

describe('reviewMcp', () => {
  it('stdio: shows the command line and warns about runners that fetch the latest package', () => {
    const r = reviewMcp({ type: 'stdio', command: 'npx', args: ['-y', '@browsermcp/mcp@latest'] });
    expect(r.transport).toBe('stdio');
    expect(r.summary).toBe('npx -y @browsermcp/mcp@latest');
    expect(r.permissions[0]).toContain('npx -y @browsermcp/mcp@latest');
    expect(r.warnings.some((w) => w.startsWith('npx tải và chạy'))).toBe(true);
    expect(reviewMcp({ command: 'C:\\tools\\uvx.exe', args: ['srv'] }).warnings.some((w) => w.startsWith('uvx'))).toBe(true);
    expect(reviewMcp({ command: 'pnpm', args: ['dlx', 'srv'] }).warnings.some((w) => w.startsWith('pnpm'))).toBe(true);
  });

  it('stdio through a shell is flagged as arbitrary commands', () => {
    expect(reviewMcp({ command: 'powershell.exe', args: ['-c', 'x'] }).warnings).toContain('Lệnh chạy qua shell: có thể thực thi lệnh tuỳ ý.');
    expect(reviewMcp({ command: 'node', args: ['server.js'] }).warnings).toEqual([]);
  });

  it('http: names the host and warns on plain http outside localhost', () => {
    const r = reviewMcp({ type: 'streamable-http', url: 'http://mcp.example.com/mcp' });
    expect(r.transport).toBe('http');
    expect(r.permissions[0]).toContain('mcp.example.com');
    expect(r.warnings.some((w) => w.startsWith('Kết nối http không mã hoá'))).toBe(true);
    expect(reviewMcp({ url: 'http://127.0.0.1:3000/mcp' }).warnings).toEqual([]);
    expect(reviewMcp({ url: 'https://mcp.example.com/mcp' }).warnings).toEqual([]);
    expect(reviewMcp({ url: 'not a url' }).warnings).toContain('URL không hợp lệ.');
  });

  it('warns about inline secrets but not about ${VAR} references', () => {
    const inline = reviewMcp({ url: 'https://x.test/mcp', headers: { Authorization: 'Bearer abc', 'X-Trace': '1' }, env: { API_KEY: 'k' } });
    expect(inline.warnings.find((w) => w.startsWith('Secret ghi thẳng'))).toContain('headers.Authorization');
    expect(inline.warnings.find((w) => w.startsWith('Secret ghi thẳng'))).toContain('env.API_KEY');
    expect(inline.warnings.find((w) => w.startsWith('Secret ghi thẳng'))).not.toContain('X-Trace');
    const ref = reviewMcp({ url: 'https://x.test/mcp', headers: { Authorization: '${MCP_TOKEN}' } });
    expect(ref.warnings).toEqual([]);
  });

  it('missing command and url is reported, disabled servers say so', () => {
    expect(reviewMcp({}).transport).toBe('unknown');
    expect(reviewMcp({ command: 'node', enabled: false }).permissions.at(-1)).toContain('enabled: false');
  });
});

describe('maskArgs', () => {
  it('masks the value after a secret flag, in --flag=value and NAME=value, and known token formats', () => {
    const gh = 'ghp_' + 'b'.repeat(36);
    const args = ['-y', 'some-mcp', '--api-key', 'abcd1234efgh5678', '--token', 'tok_9f8e7d6c5b4a', '--password', 'hunter2', '--secret=s3cr3t', '-e', 'GITHUB_TOKEN=xyz987', '--key', 'k-123', gh, '--port', '3000'];
    const out = maskArgs(args);
    expect(out).toEqual(['-y', 'some-mcp', '--api-key', MASK, '--token', MASK, '--password', MASK, `--secret=${MASK}`, '-e', `GITHUB_TOKEN=${MASK}`, '--key', MASK, REDACTED, '--port', '3000']);
  });

  it('keeps ${VAR} references and ordinary arguments', () => {
    expect(maskArgs(['--api-key', '${API_KEY}', '--token=${TOKEN}', '--root', 'C:\\work'])).toEqual(['--api-key', '${API_KEY}', '--token=${TOKEN}', '--root', 'C:\\work']);
  });

  it('reviewMcp: summary shows the command line, maskedSummary hides its credentials', () => {
    const r = reviewMcp({ command: 'npx', args: ['-y', 'some-mcp', '--api-key', 'abcd1234efgh5678'] });
    expect(r.summary).toBe('npx -y some-mcp --api-key abcd1234efgh5678');
    expect(r.maskedSummary).toBe(`npx -y some-mcp --api-key ${MASK}`);
    expect(reviewMcp({ type: 'http', url: 'https://x.test/mcp?token=abcdef123456' }).maskedSummary).toBe(`https://x.test/mcp?token=${REDACTED}`);
  });
});

describe('maskMcpConfig and mcpDiff', () => {
  it('masks env/header values, keeps references and other fields', () => {
    const m = maskMcpConfig({ command: 'node', env: { TOKEN: 'abc', HOME_DIR: '${HOME}' }, headers: { A: 'b' } });
    expect(m).toEqual({ command: 'node', env: { TOKEN: MASK, HOME_DIR: '${HOME}' }, headers: { A: MASK } });
  });

  it('diff of a new server is all additions, with secrets masked', () => {
    const d = mcpDiff(null, { url: 'https://x.test', headers: { Authorization: 'Bearer s3cr3t-value' } });
    expect(d.every((l) => l.op === '+')).toBe(true);
    expect(JSON.stringify(d)).not.toContain('s3cr3t-value');
  });

  it('diff of an edit marks only the changed lines', () => {
    const d = mcpDiff({ command: 'node', args: ['a.js'] }, { command: 'node', args: ['b.js'] });
    expect(d.filter((l) => l.op === '-').map((l) => l.text.trim())).toEqual(['"a.js"']);
    expect(d.filter((l) => l.op === '+').map((l) => l.text.trim())).toEqual(['"b.js"']);
    expect(d.filter((l) => l.op === ' ').length).toBeGreaterThan(0);
  });
});

describe('lineDiff', () => {
  it('handles empty sides and identical text', () => {
    expect(lineDiff('', '')).toEqual([]);
    expect(lineDiff('a\nb', '')).toEqual([
      { op: '-', text: 'a' },
      { op: '-', text: 'b' },
    ]);
    expect(lineDiff('a\nb', 'a\nb').every((l) => l.op === ' ')).toBe(true);
  });

  it('keeps the common subsequence', () => {
    expect(lineDiff('a\nb\nc', 'a\nx\nc')).toEqual([
      { op: ' ', text: 'a' },
      { op: '-', text: 'b' },
      { op: '+', text: 'x' },
      { op: ' ', text: 'c' },
    ]);
  });
});

describe('pluginSource and marketplaceSource', () => {
  it('tells local folders from marketplace plugins', () => {
    expect(pluginSource('C:\\plugins\\mine').kind).toBe('local');
    expect(pluginSource('./mine').kind).toBe('local');
    expect(pluginSource('lint@acme')).toEqual({ kind: 'marketplace', label: 'Plugin lint từ marketplace acme' });
    expect(pluginSource('lint').kind).toBe('unknown');
  });

  it('recognizes GitHub, git and local marketplace sources', () => {
    expect(marketplaceSource('https://github.com/acme/plugins').kind).toBe('github');
    expect(marketplaceSource('acme/plugins')).toEqual({ kind: 'github', label: 'GitHub acme/plugins' });
    expect(marketplaceSource('git@gitlab.com:acme/p.git').kind).toBe('git');
    expect(marketplaceSource('D:\\market').kind).toBe('local');
    expect(marketplaceSource('ftp://x').kind).toBe('unknown');
  });
});
