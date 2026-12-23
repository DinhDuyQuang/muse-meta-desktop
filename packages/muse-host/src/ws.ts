/**
 * Minimal zero-dependency RFC 6455 WebSocket framing + pinned-fingerprint TLS
 * client/server helpers for `muse-host` and Desktop `WssTransport`.
 */
import { createHash, randomBytes } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { isIP } from 'node:net';
import type { Duplex } from 'node:stream';
import { connect as tlsConnect, type TLSSocket } from 'node:tls';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

export type WsOpcode = 0x1 | 0x8 | 0x9 | 0xa; // text, close, ping, pong

export function encodeWsFrame(payload: Buffer | string, opcode: WsOpcode = 0x1, mask = false): Buffer {
  const data = typeof payload === 'string' ? Buffer.from(payload, 'utf8') : payload;
  const len = data.length;
  let headerLen = 2;
  if (len >= 126 && len < 65536) headerLen += 2;
  else if (len >= 65536) headerLen += 8;
  if (mask) headerLen += 4;

  const buf = Buffer.allocUnsafe(headerLen + len);
  buf[0] = 0x80 | (opcode & 0x0f); // FIN + opcode
  let offset = 2;

  if (len < 126) {
    buf[1] = (mask ? 0x80 : 0) | len;
  } else if (len < 65536) {
    buf[1] = (mask ? 0x80 : 0) | 126;
    buf.writeUInt16BE(len, 2);
    offset = 4;
  } else {
    buf[1] = (mask ? 0x80 : 0) | 127;
    buf.writeBigUInt64BE(BigInt(len), 2);
    offset = 10;
  }

  if (mask) {
    const maskKey = randomBytes(4);
    maskKey.copy(buf, offset);
    offset += 4;
    for (let i = 0; i < len; i++) {
      buf[offset + i] = data[i] ^ maskKey[i & 3];
    }
  } else {
    data.copy(buf, offset);
  }
  return buf;
}

export interface ParsedWsFrame {
  fin: boolean;
  opcode: number;
  payload: Buffer;
}

export class WsFrameDecoder {
  private buf: Buffer = Buffer.alloc(0);

  push(chunk: Buffer): ParsedWsFrame[] {
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
    const frames: ParsedWsFrame[] = [];

    while (this.buf.length >= 2) {
      const b0 = this.buf[0];
      const b1 = this.buf[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;

      if (len === 126) {
        if (this.buf.length < 4) break;
        len = this.buf.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (this.buf.length < 10) break;
        const big = this.buf.readBigUInt64BE(2);
        if (big > BigInt(32 * 1024 * 1024)) {
          throw new Error('WebSocket frame exceeds 32 MiB limit');
        }
        len = Number(big);
        offset = 10;
      }

      const maskLen = masked ? 4 : 0;
      if (this.buf.length < offset + maskLen + len) break;

      let payload = Buffer.from(this.buf.subarray(offset + maskLen, offset + maskLen + len));
      if (masked) {
        const key = this.buf.subarray(offset, offset + 4);
        for (let i = 0; i < payload.length; i++) payload[i] ^= key[i & 3];
      }
      this.buf = this.buf.subarray(offset + maskLen + len);
      frames.push({ fin, opcode, payload });
    }
    return frames;
  }
}

export function normalizeFingerprint(fp: string): string {
  return fp.trim().toUpperCase().replace(/[^A-F0-9]/g, '').match(/.{1,2}/g)?.join(':') ?? '';
}

export interface WsConnection {
  sendText(text: string): void;
  sendPing(): void;
  close(code?: number): void;
  onText(cb: (text: string) => void): void;
  onClose(cb: () => void): void;
  onError(cb: (err: Error) => void): void;
}

function wrapDuplex(socket: Duplex, isClient: boolean, initialHead?: Buffer): WsConnection {
  const decoder = new WsFrameDecoder();
  let textCb: ((text: string) => void) | null = null;
  let closeCb: (() => void) | null = null;
  let errorCb: ((err: Error) => void) | null = null;
  let closed = false;
  let fragChunks: Buffer[] = [];

  const handleChunk = (chunk: Buffer) => {
    let frames: ParsedWsFrame[];
    try {
      frames = decoder.push(chunk);
    } catch (e) {
      errorCb?.(e instanceof Error ? e : new Error(String(e)));
      socket.destroy();
      return;
    }
    for (const f of frames) {
      if (f.opcode === 0x8) {
        if (!closed) {
          closed = true;
          try {
            socket.write(encodeWsFrame(Buffer.alloc(0), 0x8, isClient));
          } catch {
            /* ignore */
          }
          socket.end();
          closeCb?.();
        }
        return;
      }
      if (f.opcode === 0x9) {
        try {
          socket.write(encodeWsFrame(f.payload, 0xa, isClient));
        } catch {
          /* ignore */
        }
        continue;
      }
      if (f.opcode === 0xa) continue; // pong
      if (f.opcode === 0x1 || f.opcode === 0x0) {
        fragChunks.push(f.payload);
        if (f.fin) {
          const msg = Buffer.concat(fragChunks).toString('utf8');
          fragChunks = [];
          textCb?.(msg);
        }
      }
    }
  };

  socket.on('data', handleChunk);
  socket.on('close', () => {
    if (!closed) {
      closed = true;
      closeCb?.();
    }
  });
  socket.on('error', (err) => errorCb?.(err));
  if (initialHead && initialHead.length) handleChunk(initialHead);

  return {
    sendText(text: string) {
      if (!closed) socket.write(encodeWsFrame(text, 0x1, isClient));
    },
    sendPing() {
      if (!closed) socket.write(encodeWsFrame(Buffer.alloc(0), 0x9, isClient));
    },
    close() {
      if (closed) return;
      closed = true;
      try {
        socket.write(encodeWsFrame(Buffer.alloc(0), 0x8, isClient));
      } catch {
        /* ignore */
      }
      socket.end();
    },
    onText(cb) {
      textCb = cb;
    },
    onClose(cb) {
      closeCb = cb;
    },
    onError(cb) {
      errorCb = cb;
    },
  };
}

export function upgradeToWebSocket(req: IncomingMessage, socket: Duplex, head: Buffer): WsConnection | null {
  const key = req.headers['sec-websocket-key'];
  if (typeof key !== 'string' || !key) {
    socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
    socket.destroy();
    return null;
  }
  const accept = createHash('sha1').update(key.trim() + WS_GUID).digest('base64');
  socket.write(
    [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '\r\n',
    ].join('\r\n'),
  );
  return wrapDuplex(socket, false, head);
}

export function connectTlsWebSocket(opts: {
  host: string;
  port: number;
  path?: string;
  headers?: Record<string, string>;
  expectedFingerprint256: string;
  timeoutMs?: number;
}): Promise<WsConnection> {
  const expected = normalizeFingerprint(opts.expectedFingerprint256);
  const path = opts.path || '/msp';
  return new Promise((resolve, reject) => {
    let settled = false;
    const wsKey = randomBytes(16).toString('base64');
    const expectedAccept = createHash('sha1').update(wsKey + WS_GUID).digest('base64');

    const socket: TLSSocket = tlsConnect(
      {
        host: opts.host,
        port: opts.port,
        rejectUnauthorized: false,
        ...(isIP(opts.host) ? {} : { servername: opts.host }),
      },
      () => {
        const peer = socket.getPeerCertificate(true);
        const actual = peer?.fingerprint256 ? normalizeFingerprint(peer.fingerprint256) : '';
        if (!actual || actual !== expected) {
          settled = true;
          socket.destroy();
          reject(new Error(`CERTIFICATE_FINGERPRINT_MISMATCH: expected ${expected}, got ${actual || 'none'}`));
          return;
        }
        const extraHeaders = Object.entries(opts.headers || {})
          .map(([k, v]) => `${k}: ${v}`)
          .join('\r\n');
        const reqLines = [
          `GET ${path} HTTP/1.1`,
          `Host: ${opts.host}:${opts.port}`,
          'Upgrade: websocket',
          'Connection: Upgrade',
          `Sec-WebSocket-Key: ${wsKey}`,
          'Sec-WebSocket-Version: 13',
          ...(extraHeaders ? [extraHeaders] : []),
          '\r\n',
        ].join('\r\n');
        socket.write(reqLines);
      },
    );

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        socket.destroy();
        reject(new Error('WSS connect timed out'));
      }
    }, opts.timeoutMs ?? 10_000);

    let headerBuf = Buffer.alloc(0);
    const onHandshakeData = (chunk: Buffer) => {
      headerBuf = Buffer.concat([headerBuf, chunk]);
      const idx = headerBuf.indexOf('\r\n\r\n');
      if (idx < 0) return;
      socket.off('data', onHandshakeData);
      clearTimeout(timer);
      const headText = headerBuf.subarray(0, idx).toString('utf8');
      const rest = headerBuf.subarray(idx + 4);
      const statusLine = headText.split('\r\n')[0] || '';
      if (!statusLine.includes('101')) {
        settled = true;
        socket.destroy();
        reject(new Error(`WSS handshake failed: ${statusLine}`));
        return;
      }
      const acceptMatch = /sec-websocket-accept:\s*([^\r\n]+)/i.exec(headText);
      if (!acceptMatch || acceptMatch[1].trim() !== expectedAccept) {
        settled = true;
        socket.destroy();
        reject(new Error('WSS invalid Sec-WebSocket-Accept'));
        return;
      }
      settled = true;
      resolve(wrapDuplex(socket, true, rest));
    };

    socket.on('data', onHandshakeData);
    socket.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });
  });
}
