import { createHash, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';

/**
 * OAuth 2.0 PKCE S256 + `127.0.0.1` loopback callback helper (Task 36).
 * No `electron` import so unit tests run in Node.
 */

export function generatePkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

export function generateState(): string {
  return randomBytes(24).toString('hex');
}

export interface LoopbackSession {
  redirectUri: string;
  waitForCode(expectedState: string): Promise<{ code: string }>;
  close(): void;
}

const OK_HTML =
  '<!doctype html><html lang="vi"><meta charset="utf-8"><title>Muse Desktop</title>' +
  '<body style="font-family:system-ui,sans-serif;padding:40px;text-align:center">' +
  '<h2>Đăng nhập thành công</h2><p>Bạn có thể đóng tab này và quay lại Muse Desktop.</p></body></html>';

const ERR_HTML =
  '<!doctype html><html lang="vi"><meta charset="utf-8"><title>Muse Desktop</title>' +
  '<body style="font-family:system-ui,sans-serif;padding:40px;text-align:center">' +
  '<h2>Đăng nhập không thành công</h2><p>Vui lòng đóng tab này và thử lại trong Muse Desktop.</p></body></html>';

export async function startLoopbackCallback(opts: { port?: number; path?: string; timeoutMs?: number } = {}): Promise<LoopbackSession> {
  const cbPath = opts.path || '/callback';
  const timeoutMs = opts.timeoutMs ?? 120_000;

  let server: Server;
  let resolveWait: ((v: { code: string }) => void) | null = null;
  let rejectWait: ((err: Error) => void) | null = null;
  let expected = '';
  let timer: ReturnType<typeof setTimeout> | null = null;

  const cleanup = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    try {
      server.close();
    } catch {
      /* ignore */
    }
  };

  server = createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (url.pathname !== cbPath) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const err = url.searchParams.get('error');
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');

    if (err || !code || !state || state !== expected) {
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(ERR_HTML);
      const reason = err ? `OAuth lỗi: ${err}` : !state || state !== expected ? 'OAuth state không khớp.' : 'Thiếu mã xác thực OAuth.';
      cleanup();
      rejectWait?.(new Error(reason));
      return;
    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(OK_HTML);
    cleanup();
    resolveWait?.({ code });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.port ?? 0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : opts.port ?? 0;
  const redirectUri = `http://127.0.0.1:${actualPort}${cbPath}`;

  return {
    redirectUri,
    waitForCode(expectedState: string) {
      expected = expectedState;
      return new Promise<{ code: string }>((resolve, reject) => {
        resolveWait = resolve;
        rejectWait = reject;
        timer = setTimeout(() => {
          cleanup();
          reject(new Error('Hết thời gian chờ đăng nhập OAuth.'));
        }, timeoutMs);
      });
    },
    close: cleanup,
  };
}
