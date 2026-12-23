import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { MspClient } from '../../src/main/msp-client';
import type { MspTransport } from '../../src/main/msp-transport';
import { encodeWsFrame, WsFrameDecoder } from '../../packages/muse-host/src/ws';

class MockTransport extends EventEmitter implements MspTransport {
  alive = true;
  pid = 4242;
  sent: string[] = [];

  send(line: string): void {
    this.sent.push(line);
  }
  kill(): void {
    this.alive = false;
    this.emit('exit', null, 'SIGKILL');
  }
  async stop(): Promise<void> {
    this.alive = false;
    this.emit('exit', 0, null);
  }
}

describe('MspTransport & ws framing (Task 46)', () => {
  it('routes MspClient requests, notifications, and exit over an abstract MspTransport', async () => {
    const transport = new MockTransport();
    const client = new MspClient();
    client.startWithTransport(transport);

    const notifs: Array<{ method: string; params: any }> = [];
    client.on('notification', (method, params) => notifs.push({ method, params }));

    const req = client.request<{ ok: boolean }>('session/list', { limit: 5 });
    expect(transport.sent).toHaveLength(1);
    const frame = JSON.parse(transport.sent[0]);
    expect(frame.method).toBe('session/list');

    transport.emit('line', JSON.stringify({ jsonrpc: '2.0', method: 'session/updated', params: { n: 1 } }));
    transport.emit('line', JSON.stringify({ jsonrpc: '2.0', id: frame.id, result: { ok: true } }));

    expect(await req).toEqual({ ok: true });
    expect(notifs).toEqual([{ method: 'session/updated', params: { n: 1 } }]);

    const pending = client.request('turn/start', {});
    transport.kill();
    await expect(pending).rejects.toThrow(/exited/);
  });

  it('encodes and decodes masked & unmasked RFC 6455 frames across small, medium, and large payloads', () => {
    for (const mask of [false, true]) {
      for (const size of [5, 300, 70_000]) {
        const text = 'A'.repeat(size);
        const wire = encodeWsFrame(text, 0x1, mask);
        const decoder = new WsFrameDecoder();
        const frames = decoder.push(wire);
        expect(frames).toHaveLength(1);
        expect(frames[0].opcode).toBe(0x1);
        expect(frames[0].payload.toString('utf8')).toBe(text);
      }
    }
  });
});
