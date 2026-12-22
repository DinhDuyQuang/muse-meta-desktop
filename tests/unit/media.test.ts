import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MAX_TOOL_IMAGE_BYTES, mediaUrl, openArtifact, readToolImage, resolveMedia, saveToolImage, serveMedia, toolImageUrl } from '../../src/main/media';
import type { RpcOutcome } from '../../src/shared/ipc';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const SID = '0190f5a2-3333-7000-8000-000000000001';
const GENERAL = '0190f5a2-3333-7000-8000-000000000002';
const ITEM = '0190f5a2-3333-7000-8000-0000000000aa';

/** A workspace (project) and the general chat folder `<data>/general`, plus a folder outside both. */
function setup() {
  const box = mkdtempSync(join(tmpdir(), 'muse-media-'));
  dirs.push(box);
  const ws = join(box, 'du-an');
  const general = join(box, 'data', 'general');
  const outside = join(box, 'ngoai');
  for (const d of [join(ws, 'generated_videos'), join(ws, 'models'), join(general, 'generated_videos'), outside]) mkdirSync(d, { recursive: true });
  writeFileSync(join(ws, 'generated_videos', 'Muse clip 01.mp4'), 'mp4');
  writeFileSync(join(ws, 'generated_videos', 'song.webm'), 'webm');
  writeFileSync(join(ws, 'models', 'tàu thủy.glb'), 'glTF');
  writeFileSync(join(ws, 'scene.usdz'), 'usdz');
  writeFileSync(join(ws, 'notes.txt'), 'text');
  writeFileSync(join(general, 'generated_videos', 'bien.mp4'), 'mp4-general');
  writeFileSync(join(general, 'anh chung.png'), 'png');
  writeFileSync(join(outside, 'bi-mat.png'), 'secret');
  writeFileSync(join(outside, 'bi-mat.glb'), 'secret');
  const calls: Array<{ method: string; params: Record<string, unknown> }> = [];
  let readOutput: (p: Record<string, unknown>) => RpcOutcome = () => ({ ok: false, error: { code: -32601, message: 'no' } });
  const host = {
    call: async (method: string, params: unknown): Promise<RpcOutcome> => {
      calls.push({ method, params: params as Record<string, unknown> });
      if (method === 'item/readOutput') return readOutput(params as Record<string, unknown>);
      return { ok: false, error: { code: -1, message: 'no' } };
    },
    sessionRoot: (id: string) => (id === SID ? ws : id === GENERAL ? general : undefined),
  };
  return { ws, general, outside, host, calls, setReadOutput: (f: typeof readOutput) => (readOutput = f) };
}

const req = (url: string) => new Request(url);

describe('resolveMedia / serveMedia: CLI artifacts (CHAT-05)', () => {
  it('finds paths with spaces, a bare video name in generated_videos/, and 3D files (without a URL)', async () => {
    const { ws, host } = setup();
    const r = await resolveMedia(host, SID, ['generated_videos/Muse clip 01.mp4', 'song.webm', 'models/tàu thủy.glb', join(ws, 'scene.usdz'), 'notes.txt', 'khong-co.mp4']);
    expect(r.map((f) => [f.path, f.kind])).toEqual([
      [realpathSync(join(ws, 'generated_videos', 'Muse clip 01.mp4')), 'video'],
      [realpathSync(join(ws, 'generated_videos', 'song.webm')), 'video'],
      [realpathSync(join(ws, 'models', 'tàu thủy.glb')), 'model'],
      [realpathSync(join(ws, 'scene.usdz')), 'model'],
    ]);
    expect(r[0].url).toBe(mediaUrl(SID, r[0].path));
    expect(r[2].url).toBe('');
    expect(r[3].url).toBe('');
  });

  it('serves the general chat folder for a general chat session', async () => {
    const { general, host } = setup();
    const r = await resolveMedia(host, GENERAL, ['bien.mp4', 'anh chung.png']);
    expect(r.map((f) => f.path)).toEqual([realpathSync(join(general, 'generated_videos', 'bien.mp4')), realpathSync(join(general, 'anh chung.png'))]);
    const res = await serveMedia(host, req(r[0].url));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('video/mp4');
    expect(Buffer.from(await res.arrayBuffer()).toString()).toBe('mp4-general');
    // A project session cannot reach the general folder, and the other way round.
    expect(await resolveMedia(host, SID, [join(general, 'anh chung.png')])).toEqual([]);
  });

  it('refuses traversal, junctions out of the workspace, other sessions and bad ids', async () => {
    const { ws, outside, host } = setup();
    symlinkSync(outside, join(ws, 'lien-ket'), 'junction');
    symlinkSync(outside, join(ws, 'generated_videos', 'lien-ket'), 'junction');
    const bad = [join(outside, 'bi-mat.png'), '../ngoai/bi-mat.png', 'generated_videos/../../ngoai/bi-mat.glb', 'lien-ket/bi-mat.png', 'lien-ket/bi-mat.glb', 'generated_videos/lien-ket/bi-mat.png', 'a\0.png'];
    expect(await resolveMedia(host, SID, bad)).toEqual([]);
    expect(await resolveMedia(host, '0190f5a2-3333-7000-8000-000000000999', ['song.webm'])).toEqual([]);
    expect(await resolveMedia(host, 'khong-phai-id', ['song.webm'])).toEqual([]);
    // The URL route checks the same way: a crafted URL to a file outside gets 404.
    for (const p of [join(outside, 'bi-mat.png'), join(ws, 'lien-ket', 'bi-mat.png')]) expect((await serveMedia(host, req(mediaUrl(SID, p)))).status).toBe(404);
  });

  it('never serves a 3D file through the scheme', async () => {
    const { ws, host } = setup();
    expect((await serveMedia(host, req(mediaUrl(SID, join(ws, 'scene.usdz'))))).status).toBe(404);
    expect((await serveMedia(host, req(mediaUrl(SID, join(ws, 'generated_videos', 'song.webm'))))).status).toBe(200);
  });
});

describe('openArtifact ("Mở" a 3D file)', () => {
  it('opens 3D files inside the workspace only, by real path, and reports the open error', async () => {
    const { ws, outside, host } = setup();
    symlinkSync(outside, join(ws, 'lien-ket'), 'junction');
    const opened: string[] = [];
    const open = async (f: string) => {
      opened.push(f);
      return '';
    };
    expect(await openArtifact(host, SID, 'models/tàu thủy.glb', open)).toEqual({ ok: true });
    for (const p of [join(outside, 'bi-mat.glb'), '../ngoai/bi-mat.glb', 'lien-ket/bi-mat.glb', 'notes.txt']) expect((await openArtifact(host, SID, p, open)).ok).toBe(false);
    const video = await openArtifact(host, SID, 'generated_videos/song.webm', open);
    expect(video.ok).toBe(false);
    expect(video.error).toContain('3D');
    expect(opened).toEqual([realpathSync(join(ws, 'models', 'tàu thủy.glb'))]);
    expect(await openArtifact(host, SID, 'scene.usdz', async () => 'No application is associated')).toEqual({ ok: false, error: 'No application is associated' });
  });
});

describe('images a tool returned (item/readOutput)', () => {
  const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(100, 7)]);
  const pages = (bytes: Buffer, mediaType: string, page: number) => (p: Record<string, unknown>): RpcOutcome => {
    const off = Number(p.offsetBytes ?? 0);
    const part = bytes.subarray(off, off + page);
    return { ok: true, result: { content: part.toString('base64'), encoding: 'base64', eof: off + part.length >= bytes.length, mediaType, byteLen: part.length, offsetBytes: off } };
  };

  it('reads every page until eof, then serves the image with its type', async () => {
    const { host, calls, setReadOutput } = setup();
    setReadOutput(pages(PNG, 'image/png', 40));
    const img = await readToolImage(host, SID, ITEM, 'out-1');
    expect(img?.mime).toBe('image/png');
    expect(img?.bytes.equals(PNG)).toBe(true);
    expect(calls.map((c) => c.params.offsetBytes)).toEqual([0, 40, 80]);
    expect(calls[0].params).toMatchObject({ sessionId: SID, itemId: ITEM, outputRef: 'out-1' });
    const res = await serveMedia(host, req(toolImageUrl(SID, ITEM, 'out:1/x')));
    expect(res.status).toBe(404); // `/` is never part of an outputRef id
    const ok = await serveMedia(host, req(toolImageUrl(SID, ITEM, 'tool_image:01')));
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await ok.arrayBuffer()).equals(PNG)).toBe(true);
  });

  it('refuses SVG, text, unavailable outputs, oversized images and bad ids', async () => {
    const { host, setReadOutput } = setup();
    setReadOutput(pages(Buffer.from('<svg onload="x()"/>'), 'image/svg+xml', 1000));
    expect(await readToolImage(host, SID, ITEM, 'r')).toBeNull();
    setReadOutput(() => ({ ok: true, result: { content: 'chữ', encoding: 'utf8', eof: true, mediaType: 'text/plain', byteLen: 4, offsetBytes: 0 } }));
    expect(await readToolImage(host, SID, ITEM, 'r')).toBeNull();
    setReadOutput(() => ({ ok: false, error: { code: -32004, message: 'outputUnavailable' } }));
    expect(await readToolImage(host, SID, ITEM, 'r')).toBeNull();
    setReadOutput(pages(Buffer.alloc(MAX_TOOL_IMAGE_BYTES + 1), 'image/png', 6 * 1024 * 1024));
    expect(await readToolImage(host, SID, ITEM, 'r')).toBeNull();
    setReadOutput(pages(PNG, 'image/png', 1000));
    expect(await readToolImage(host, 'khong-phai-id', ITEM, 'r')).toBeNull();
    expect(await readToolImage(host, SID, 'x', 'r')).toBeNull();
    expect(await readToolImage(host, SID, ITEM, '../r')).toBeNull();
    expect(await readToolImage(host, SID, ITEM, '')).toBeNull();
  });

  it('"Tải về" names the file after the tool path with the real extension', async () => {
    const { outside, host, setReadOutput } = setup();
    setReadOutput(pages(PNG, 'image/png', 1000));
    let asked = '';
    const target = join(outside, 'luu.png');
    const r = await saveToolImage(host, SID, ITEM, 'r', 'C:\\tmp\\chup man hinh.jpg', async (n) => {
      asked = n;
      return target;
    });
    expect(r).toEqual({ ok: true, path: target });
    expect(asked).toBe('chup man hinh.png');
    expect(readFileSync(target).equals(PNG)).toBe(true);
    expect((await saveToolImage(host, SID, ITEM, 'r', '', async () => null)).canceled).toBe(true);
    setReadOutput(() => ({ ok: false, error: { code: -1, message: 'x' } }));
    expect((await saveToolImage(host, SID, ITEM, 'r', 'a.png', async () => target)).ok).toBe(false);
  });
});
