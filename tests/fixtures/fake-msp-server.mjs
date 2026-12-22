// Minimal stand-in for `muse serve` (one JSON-RPC frame per line on stdio), for msp-client tests.
// Methods:
//   echo    {value, delayMs?}  -> result {value} after delayMs (answers can overtake each other)
//   fail    {}                 -> JSON-RPC error -32601
//   events  {}                 -> a notification and a server request, then result {}
//   stderr  {text}             -> writes text to stderr, then result {}
//   die     {code?}            -> exits without answering
//   silent  {}                 -> never answers
//   late    {delayMs}          -> answers after delayMs (used to answer after the client timed out)
//   ghost   {}                 -> answers id 999999 (never sent), then the real id
import { createInterface } from 'node:readline';

const send = (frame) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...frame }) + '\n');

createInterface({ input: process.stdin }).on('line', (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  if (msg.id === undefined) return; // notifications and replies to server requests
  const p = msg.params ?? {};
  switch (msg.method) {
    case 'echo':
      setTimeout(() => send({ id: msg.id, result: { value: p.value } }), p.delayMs ?? 0);
      break;
    case 'fail':
      send({ id: msg.id, error: { code: -32601, message: 'Method not found', data: { kind: 'methodNotFound' } } });
      break;
    case 'events':
      send({ method: 'session/statusChanged', params: { sessionId: 's1', status: 'idle' } });
      send({ id: 'srv-1', method: 'approval/request', params: { approvalId: 'a1' } });
      send({ id: msg.id, result: {} });
      break;
    case 'stderr':
      process.stderr.write(String(p.text) + '\n');
      setTimeout(() => send({ id: msg.id, result: {} }), 20);
      break;
    case 'die':
      process.exit(p.code ?? 3);
      break;
    case 'silent':
      break;
    case 'late':
      setTimeout(() => send({ id: msg.id, result: { late: true } }), p.delayMs ?? 200);
      break;
    case 'ghost':
      send({ id: 999999, result: { ghost: true } });
      send({ id: msg.id, result: { real: true } });
      break;
    default:
      send({ id: msg.id, error: { code: -32601, message: `unknown ${msg.method}` } });
  }
});
