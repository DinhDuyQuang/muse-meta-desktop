import { randomUUID } from 'node:crypto';
import { unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CliInfo, TranscribeResult } from '../shared/ipc';
import { failText, runMuse } from './cli-run';
import { copyIntoContainer } from './docker';

/**
 * Voice input: the renderer records and encodes a WAV; main writes it to a
 * temp file it names itself and runs `muse voice transcribe <file>` (CLI
 * 1.4.28; may use the model, so only the mic button's stop action calls it).
 * No renderer text reaches the command line.
 */

export const MAX_WAV_BYTES = 25 * 1024 * 1024;

export async function transcribe(cli: CliInfo, wavBase64: string): Promise<TranscribeResult> {
  if (!cli.found) return { ok: false, error: 'Không tìm thấy Muse Code CLI.' };
  if (typeof wavBase64 !== 'string' || !wavBase64) return { ok: false, error: 'Không có dữ liệu âm thanh.' };
  if ((wavBase64.length * 3) / 4 > MAX_WAV_BYTES) return { ok: false, error: 'Đoạn ghi âm lớn hơn 25 MB.' };
  const buf = Buffer.from(wavBase64, 'base64');
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return { ok: false, error: 'Dữ liệu không phải file WAV.' };
  const name = `muse-desktop-voice-${randomUUID()}.wav`;
  const file = join(tmpdir(), name);
  try {
    writeFileSync(file, buf);
    let r;
    if (cli.source === 'docker') {
      // The CLI in the container cannot see %TEMP%: copy the recording in, transcribe, remove it.
      const c = await copyIntoContainer(file, name);
      if (!c.ok) return { ok: false, error: c.error };
      try {
        r = await runMuse(cli, ['voice', 'transcribe', c.path], { timeoutMs: 180_000 });
      } finally {
        await c.cleanup();
      }
    } else r = await runMuse(cli, ['voice', 'transcribe', file], { timeoutMs: 180_000 });
    if (r.code !== 0) return { ok: false, error: failText(r) };
    return { ok: true, text: r.stdout.trim() };
  } finally {
    try {
      unlinkSync(file);
    } catch {
      /* already gone */
    }
  }
}
