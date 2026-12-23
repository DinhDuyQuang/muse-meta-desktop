/**
 * Entrypoint for `muse-host` worker & Gateway processes.
 */
import { resolve } from 'node:path';
import { GatewayServer, HostSecrets, initGateway } from './gateway';
import { StdioMuseBridge, TelegramWorker } from './telegram';

function argValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && idx + 1 < process.argv.length ? process.argv[idx + 1] : undefined;
}

async function runTelegram(): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN || '';
  if (!token) {
    process.stderr.write('Missing TELEGRAM_BOT_TOKEN\n');
    process.exit(1);
  }
  const stateFile = argValue('--state') || 'telegram-worker.json';
  const auditFile = argValue('--audit');
  const cliCommand = argValue('--cli') || 'muse';
  const cwd = argValue('--cwd') || process.cwd();

  const emit = (payload: unknown) => {
    process.stdout.write(JSON.stringify(payload) + '\n');
  };

  const bridge = new StdioMuseBridge({ cliCommand, cwd });
  const worker = new TelegramWorker({
    token,
    stateFile,
    auditFile,
    bridge,
    onStatusChange: (status) => emit({ type: 'status', status }),
  });

  await worker.start();
  emit({ type: 'status', status: worker.getStatus() });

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
          const msg = JSON.parse(line) as { cmd: string; chatId?: string; paused?: boolean };
          if (msg.cmd === 'pair') {
            emit({ type: 'pair', pairingCode: worker.generatePairingCode(), status: worker.getStatus() });
          } else if (msg.cmd === 'revoke' && msg.chatId) {
            worker.revokeChat(msg.chatId);
          } else if (msg.cmd === 'pause') {
            worker.setPaused(!!msg.paused);
          } else if (msg.cmd === 'status') {
            emit({ type: 'status', status: worker.getStatus() });
          } else if (msg.cmd === 'stop') {
            void worker.stop().then(() => process.exit(0));
          }
        } catch {
          /* ignore malformed control command */
        }
      }
      nl = buf.indexOf('\n');
    }
  });
}

function defaultDataDir(): string {
  return argValue('--data') || process.env.MUSE_HOST_DATA_DIR || resolve(process.cwd(), '.muse-host');
}

async function main(): Promise<void> {
  const sub = process.argv[2];
  const dataDir = defaultDataDir();

  if (sub === 'telegram') {
    await runTelegram();
    return;
  }

  if (sub === 'init') {
    const roots = (argValue('--roots') || process.cwd())
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const port = Number(argValue('--port') || 7433);
    const res = initGateway(dataDir, { allowedRoots: roots, port });
    process.stdout.write(JSON.stringify(res, null, 2) + '\n');
    return;
  }

  if (sub === 'pair') {
    const gw = new GatewayServer(dataDir);
    const pair = gw.createPairingCode();
    process.stdout.write(`Pairing code (5m): ${pair.code}\n`);
    return;
  }

  if (sub === 'secret') {
    const op = process.argv[3];
    const secrets = new HostSecrets(dataDir);
    if (op === 'add') {
      const name = process.argv[4];
      const value = process.argv[5] ?? process.env.MUSE_SECRET_VALUE;
      if (!name || !value) {
        process.stderr.write('Usage: muse-host secret add <name> <value>\n');
        process.exit(1);
      }
      secrets.set(name, value);
      process.stdout.write(`Saved secret ${name}\n`);
      return;
    }
    if (op === 'list') {
      for (const k of secrets.list()) process.stdout.write(`${k}\n`);
      return;
    }
    if (op === 'rm') {
      const name = process.argv[4];
      if (!name) process.exit(1);
      process.stdout.write(secrets.remove(name) ? `Removed ${name}\n` : `Not found: ${name}\n`);
      return;
    }
  }

  if (sub === 'serve') {
    const gw = new GatewayServer(dataDir);
    const secrets = new HostSecrets(dataDir);
    const tgToken = process.env.TELEGRAM_BOT_TOKEN || secrets.get('telegram.botToken') || '';
    if (tgToken && !process.argv.includes('--no-telegram')) {
      const bridge = new StdioMuseBridge({ cliCommand: 'muse', cwd: dataDir });
      const worker = new TelegramWorker({
        token: tgToken,
        stateFile: resolve(dataDir, 'telegram-worker.json'),
        auditFile: resolve(dataDir, 'telegram-audit.jsonl'),
        bridge,
      });
      await worker.start();
      gw.setTelegramController({
        status: () => worker.getStatus(),
        setPaused: (paused) => {
          worker.setPaused(paused);
          return worker.getStatus();
        },
        pair: () => worker.generatePairingCode(),
        revoke: (chatId) => {
          worker.revokeChat(chatId);
          return worker.getStatus();
        },
      });
    }
    const info = await gw.start();
    process.stdout.write(`muse-host listening on https://${info.host}:${info.port} (SHA-256: ${info.fingerprint256})\n`);
    return;
  }

  process.stderr.write('Usage: muse-host <init|pair|secret|serve|telegram>\n');
  process.exit(1);
}

void main().catch((err) => {
  process.stderr.write(String(err instanceof Error ? err.message : err) + '\n');
  process.exit(1);
});
