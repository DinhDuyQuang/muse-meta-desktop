/**
 * Optional stdio MCP server for Telegram (TG-03).
 * Exposes `send_message` and `get_chat`, reading `TELEGRAM_BOT_TOKEN` from env.
 */

export interface TelegramMcpDeps {
  token?: string;
  apiBase?: string;
  fetchFn?: typeof fetch;
}

const TOOLS = [
  {
    name: 'send_message',
    description: 'Gửi tin nhắn tới một chat Telegram qua Bot API.',
    inputSchema: {
      type: 'object',
      properties: {
        chat_id: { type: 'string', description: 'ID chat hoặc @channelusername' },
        text: { type: 'string', description: 'Nội dung tin nhắn' },
        parse_mode: { type: 'string', enum: ['Markdown', 'MarkdownV2', 'HTML'] },
      },
      required: ['chat_id', 'text'],
    },
  },
  {
    name: 'get_chat',
    description: 'Lấy thông tin cơ bản của một chat Telegram.',
    inputSchema: {
      type: 'object',
      properties: {
        chat_id: { type: 'string', description: 'ID chat hoặc @channelusername' },
      },
      required: ['chat_id'],
    },
  },
];

export async function handleTelegramMcpRequest(msg: any, deps: TelegramMcpDeps = {}): Promise<any | null> {
  if (!msg || typeof msg !== 'object') return null;
  const id = msg.id;
  const method = String(msg.method || '');

  if (method === 'notifications/initialized') return null;

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        serverInfo: { name: 'muse-telegram-mcp', version: '0.1.0' },
        capabilities: { tools: {} },
      },
    };
  }

  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
  }

  if (method === 'tools/call') {
    const token = deps.token ?? process.env.TELEGRAM_BOT_TOKEN ?? '';
    if (!token) {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: 'Thiếu TELEGRAM_BOT_TOKEN trong môi trường (hãy cấu hình telegram.botToken tại Cài đặt ▸ Bí mật).' }],
        },
      };
    }

    const name = String(msg.params?.name || '');
    const args = (msg.params?.arguments || {}) as Record<string, unknown>;
    const apiBase = (deps.apiBase || 'https://api.telegram.org').replace(/\/+$/, '');
    const fetchFn = deps.fetchFn ?? fetch;

    if (name !== 'send_message' && name !== 'get_chat') {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Unknown tool: ${name}` },
      };
    }

    const endpoint = name === 'send_message' ? 'sendMessage' : 'getChat';
    const body =
      name === 'send_message'
        ? {
            chat_id: String(args.chat_id ?? ''),
            text: String(args.text ?? ''),
            ...(typeof args.parse_mode === 'string' ? { parse_mode: args.parse_mode } : {}),
          }
        : { chat_id: String(args.chat_id ?? '') };

    try {
      const res = await fetchFn(`${apiBase}/bot${token}/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; result?: unknown; description?: string } | null;
      if (!res.ok || !json?.ok) {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: json?.description || `Telegram HTTP ${res.status}` }],
          },
        };
      }
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(json.result) }],
        },
      };
    } catch (e) {
      const msgText = (e instanceof Error ? e.message : String(e)).replace(token, '***');
      return {
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: `Lỗi gọi Telegram API: ${msgText}` }],
        },
      };
    }
  }

  if (id !== undefined) {
    return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
  }
  return null;
}

if (typeof require !== 'undefined' && require.main === module) {
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk: string) => {
    buf += chunk;
    let nl = buf.indexOf('\n');
    while (nl >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (line) {
        try {
          const msg = JSON.parse(line);
          void handleTelegramMcpRequest(msg).then((res) => {
            if (res) process.stdout.write(JSON.stringify(res) + '\n');
          });
        } catch {
          /* ignore malformed JSON */
        }
      }
      nl = buf.indexOf('\n');
    }
  });
}
