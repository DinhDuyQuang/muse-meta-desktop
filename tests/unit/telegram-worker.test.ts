import { createServer, type Server } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { StdioMuseBridge, TelegramWorker, type ApprovalPrompt, type MuseBridge } from '../../packages/muse-host/src/telegram';

function createFakeBotServer() {
  const sent: Array<{ method: string; body: any }> = [];
  const server: Server = createServer((req, res) => {
    const method = (req.url || '').split('/').pop() || '';
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : {};
      sent.push({ method, body });
      res.setHeader('Content-Type', 'application/json');
      if (method === 'getMe') {
        res.end(JSON.stringify({ ok: true, result: { id: 1, is_bot: true, username: 'muse_test_bot' } }));
        return;
      }
      if (method === 'getUpdates') {
        res.end(JSON.stringify({ ok: true, result: [] }));
        return;
      }
      res.end(JSON.stringify({ ok: true, result: { message_id: sent.length } }));
    });
  });
  return { server, sent };
}

class FakeBridge implements MuseBridge {
  prompts: Array<{ chatKey: string; text: string }> = [];
  requireApproval = false;
  sessions = new Set<string>();

  async sendPrompt(
    chatKey: string,
    text: string,
    onApproval: (req: ApprovalPrompt) => Promise<boolean>,
  ): Promise<{ sessionId: string; reply: string }> {
    this.sessions.add(chatKey);
    this.prompts.push({ chatKey, text });
    if (this.requireApproval) {
      const approved = await onApproval({ id: 'ap1', title: 'Chạy npm test' });
      return { sessionId: `sess-${chatKey}`, reply: approved ? 'approved-ok' : 'denied-ok' };
    }
    return { sessionId: `sess-${chatKey}`, reply: `echo:${text}` };
  }

  resetSession(chatKey: string): void {
    this.sessions.delete(chatKey);
  }
  activeCount(): number {
    return this.sessions.size;
  }
  async stop(): Promise<void> {}
}

describe('TelegramWorker (TG-01)', () => {
  let dir = '';
  let srv: ReturnType<typeof createFakeBotServer>;
  let baseUrl = '';

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'muse-tg-'));
    srv = createFakeBotServer();
    await new Promise<void>((r) => srv.server.listen(0, '127.0.0.1', () => r()));
    const addr = srv.server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterEach(async () => {
    await new Promise<void>((r) => srv.server.close(() => r()));
    rmSync(dir, { recursive: true, force: true });
  });

  it('rejects unauthorized chats, allows pairing + revoke, deduplicates update_id, rate-limits, and handles inline approval', async () => {
    const bridge = new FakeBridge();
    const auditFile = join(dir, 'audit.jsonl');
    const worker = new TelegramWorker({
      token: '123456:FAKE_TOKEN',
      apiBaseUrl: baseUrl,
      stateFile: join(dir, 'state.json'),
      auditFile,
      bridge,
      rateLimitMax: 2,
      rateLimitWindowMs: 60_000,
    });

    // 1. Unauthorized chat is rejected without touching bridge
    await worker.handleUpdate({
      update_id: 100,
      message: { chat: { id: 999 }, from: { id: 999, username: 'stranger' }, text: 'hello' },
    });
    expect(bridge.prompts).toHaveLength(0);
    expect(srv.sent.at(-1)?.body.text).toContain('chưa được cấp phép');

    // 2. Pair chat 111
    const pair = worker.generatePairingCode(60_000);
    await worker.handleUpdate({
      update_id: 101,
      message: { chat: { id: 111 }, from: { id: 111, username: 'alice' }, text: `/pair ${pair.code}` },
    });
    expect(worker.getStatus().allowedChats).toHaveLength(1);

    // 3. Duplicate update_id is ignored
    await worker.handleUpdate({
      update_id: 102,
      message: { chat: { id: 111 }, text: 'hi' },
    });
    await worker.handleUpdate({
      update_id: 102,
      message: { chat: { id: 111 }, text: 'hi again' },
    });
    expect(bridge.prompts).toHaveLength(1);
    expect(bridge.prompts[0].text).toBe('hi');

    // 4. Pause & resume commands
    await worker.handleUpdate({ update_id: 103, message: { chat: { id: 111 }, text: '/pause' } });
    expect(worker.getStatus().paused).toBe(true);
    // Rate limit (max 2 in window: 102 and 103 used 2 slots, so 104 hits rate limit)
    await worker.handleUpdate({ update_id: 104, message: { chat: { id: 111 }, text: '/resume' } });
    expect(srv.sent.at(-1)?.body.text).toContain('quá nhanh');

    // 5. Inline approval button flow on a fresh worker (reset rate bucket & resume)
    const worker2 = new TelegramWorker({
      token: '123456:FAKE_TOKEN',
      apiBaseUrl: baseUrl,
      stateFile: join(dir, 'state.json'),
      auditFile,
      bridge,
    });
    worker2.setPaused(false);
    bridge.requireApproval = true;
    const turnPromise = worker2.handleUpdate({
      update_id: 105,
      message: { chat: { id: 111 }, text: 'run test' },
    });
    // Wait until inline_keyboard is sent
    await new Promise((r) => setTimeout(r, 40));
    const approvalMsg = srv.sent.find((s) => s.method === 'sendMessage' && s.body.reply_markup?.inline_keyboard);
    expect(approvalMsg).toBeTruthy();

    await worker2.handleUpdate({
      update_id: 106,
      callback_query: {
        id: 'cb1',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'approve:ap1',
      },
    });
    await turnPromise;
    expect(srv.sent.some((s) => s.method === 'sendMessage' && s.body.text === 'approved-ok')).toBe(true);

    // 5b. /start returns welcome/help message
    await worker2.handleUpdate({
      update_id: 107,
      message: { chat: { id: 111 }, from: { id: 111, username: 'alice' }, text: '/start' },
    });
    expect(srv.sent.at(-1)?.body.text).toContain('sẵn sàng');

    // 6. Revoke chat 111 -> immediately rejected
    worker2.revokeChat('111');
    await worker2.handleUpdate({
      update_id: 108,
      message: { chat: { id: 111 }, text: 'after revoke' },
    });
    expect(srv.sent.at(-1)?.body.text).toContain('chưa được cấp phép');

    // Audit log never leaks bot token
    const auditText = readFileSync(auditFile, 'utf8');
    expect(auditText).not.toContain('FAKE_TOKEN');
  });
});

describe('StdioMuseBridge MSP protocol compliance (SS1.4.1)', () => {
  it('sends valid machine identifier clientInfo.name, initialized notification, commandId, and handles agentMessage events', async () => {
    const fakeServeScript = `
      const rl = require('readline').createInterface({ input: process.stdin });
      const uuidV7Re = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      let gotInitialized = false;
      rl.on('line', (line) => {
        if (!line.trim()) return;
        const msg = JSON.parse(line);
        if (msg.method === 'initialize') {
          const name = msg.params?.clientInfo?.name || '';
          if (!/^[a-z0-9_]+$/.test(name)) {
            process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: 'invalid initialize params: clientInfo.name must be a machine identifier matching ^[a-z0-9_]+$ (SS1.4.1)' } }) + '\\n');
            return;
          }
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { serverInfo: { name: 'muse', version: '1.5.4' } } }) + '\\n');
        } else if (msg.method === 'initialized') {
          gotInitialized = true;
        } else if (msg.method === 'session/start') {
          if (!gotInitialized || !uuidV7Re.test(String(msg.params?.commandId || ''))) {
            process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: 'invalid session/start commandId: expected UUIDv7' } }) + '\\n');
            return;
          }
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { session: { sessionId: 's-msp-1' } } }) + '\\n');
        } else if (msg.method === 'turn/start') {
          if (!uuidV7Re.test(String(msg.params?.commandId || '')) || msg.params?.sessionId !== 's-msp-1') {
            process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: 'invalid turn/start commandId: expected UUIDv7' } }) + '\\n');
            return;
          }
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { turnId: 't-1', disposition: 'started' } }) + '\\n');
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', method: 'item/started', params: { item: { itemId: 'r-1', kind: 'reasoning' } } }) + '\\n');
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', method: 'item/delta', params: { itemId: 'r-1', field: 'summary', delta: 'thinking...' } }) + '\\n');
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', method: 'item/started', params: { item: { itemId: 'a-1', kind: 'agentMessage' } } }) + '\\n');
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', method: 'item/delta', params: { itemId: 'a-1', field: 'text', delta: 'Xin chào ' } }) + '\\n');
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', method: 'item/delta', params: { itemId: 'a-1', field: 'text', delta: 'bạn!' } }) + '\\n');
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', method: 'item/completed', params: { item: { itemId: 'a-1', kind: 'agentMessage', text: 'Xin chào bạn!' } } }) + '\\n');
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', method: 'turn/completed', params: { turnId: 't-1', terminal: 'completed' } }) + '\\n');
        }
      });
    `;

    const bridge = new StdioMuseBridge({
      cliCommand: process.execPath,
      cliArgsPrefix: ['-e', fakeServeScript, '--'],
    });
    try {
      const res = await bridge.sendPrompt('tg-1', 'Xin chào', async () => true);
      expect(res.sessionId).toBe('s-msp-1');
      expect(res.reply).toBe('Xin chào bạn!');
    } finally {
      await bridge.stop();
    }
  });
});
