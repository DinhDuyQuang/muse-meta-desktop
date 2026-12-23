/**
 * Entrypoint for `muse-host` worker processes (run with `ELECTRON_RUN_AS_NODE=1`).
 */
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

const sub = process.argv[2];
if (sub === 'telegram') {
  void runTelegram().catch((err) => {
    process.stderr.write(String(err instanceof Error ? err.message : err) + '\n');
    process.exit(1);
  });
} else {
  process.stderr.write('Usage: muse-host <telegram>\n');
  process.exit(1);
}
