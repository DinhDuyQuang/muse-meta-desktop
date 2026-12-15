/**
 * Voice input recording: microphone → MediaRecorder → decoded and resampled
 * to 16 kHz mono → 16-bit PCM WAV (base64) for `muse voice transcribe`.
 */

interface Recording {
  stream: MediaStream;
  recorder: MediaRecorder;
  chunks: Blob[];
  stopped: Promise<void>;
}

let current: Recording | null = null;

export function isRecording(): boolean {
  return !!current;
}

export async function startRecording(): Promise<void> {
  if (current) return;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  const recorder = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((res) => (recorder.onstop = () => res()));
  recorder.start(250);
  current = { stream, recorder, chunks, stopped };
}

function release(r: Recording): void {
  for (const t of r.stream.getTracks()) t.stop();
  if (current === r) current = null;
}

export function cancelRecording(): void {
  const r = current;
  if (!r) return;
  try {
    if (r.recorder.state !== 'inactive') r.recorder.stop();
  } finally {
    release(r);
  }
}

/** Stops and returns the clip as a base64 WAV (16 kHz mono). */
export async function stopRecording(): Promise<string> {
  const r = current;
  if (!r) throw new Error('Không có bản ghi âm.');
  if (r.recorder.state !== 'inactive') r.recorder.stop();
  await r.stopped;
  release(r);
  const blob = new Blob(r.chunks, { type: r.recorder.mimeType || 'audio/webm' });
  if (!blob.size) throw new Error('Bản ghi âm rỗng.');
  const ctx = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  } finally {
    void ctx.close();
  }
  const rate = 16000;
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * rate)), rate);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const mono = (await off.startRendering()).getChannelData(0);
  return toBase64(encodeWav(mono, rate));
}

function encodeWav(samples: Float32Array, rate: number): Uint8Array {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) bin += String.fromCharCode(...bytes.subarray(i, i + step));
  return btoa(bin);
}
