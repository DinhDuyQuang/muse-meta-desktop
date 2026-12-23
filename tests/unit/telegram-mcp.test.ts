import { createServer, type Server } from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { handleTelegramMcpRequest } from '../../packages/muse-host/src/telegram-mcp';

describe('telegram-mcp (TG-03)', () => {
  let server: Server;
  let apiBase = '';
  const calls: Array<{ url: string; body: any }> = [];

  beforeEach(async () => {
    calls.length = 0;
    server = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        calls.push({ url: req.url || '', body: raw ? JSON.parse(raw) : {} });
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true, result: { id: 12345, type: 'private', message_id: 9 } }));
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    const addr = server.address() as { port: number };
    apiBase = `http://127.0.0.1:${addr.port}`;
  });

  afterEach(async () => {
    await new Promise<void>((r) => server.close(() => r()));
  });

  it('handles initialize and tools/list', async () => {
    const init = await handleTelegramMcpRequest({ jsonrpc: '2.0', id: 1, method: 'initialize' });
    expect(init.result.serverInfo.name).toBe('muse-telegram-mcp');

    const list = await handleTelegramMcpRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    expect(list.result.tools.map((t: any) => t.name)).toEqual(['send_message', 'get_chat']);
  });

  it('returns clear error without leaking token when TELEGRAM_BOT_TOKEN is missing', async () => {
    const res = await handleTelegramMcpRequest(
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'send_message', arguments: { chat_id: '1', text: 'hi' } } },
      { token: '', apiBase },
    );
    expect(res.result.isError).toBe(true);
    expect(res.result.content[0].text).toContain('TELEGRAM_BOT_TOKEN');
  });

  it('calls sendMessage and getChat via mock Bot API', async () => {
    const send = await handleTelegramMcpRequest(
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'send_message', arguments: { chat_id: '42', text: 'hello' } } },
      { token: '999:SECRET', apiBase },
    );
    expect(send.result.isError).toBeUndefined();
    expect(calls[0].url).toBe('/bot999:SECRET/sendMessage');
    expect(calls[0].body).toEqual({ chat_id: '42', text: 'hello' });

    const chat = await handleTelegramMcpRequest(
      { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'get_chat', arguments: { chat_id: '42' } } },
      { token: '999:SECRET', apiBase },
    );
    expect(chat.result.isError).toBeUndefined();
    expect(calls[1].url).toBe('/bot999:SECRET/getChat');
  });
});
