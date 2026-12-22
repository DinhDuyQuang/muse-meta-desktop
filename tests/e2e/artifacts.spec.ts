import { expect, test, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchApp, mspRead, PIXEL_PNG, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

const GLB = Buffer.concat([Buffer.from('glTF', 'ascii'), Buffer.from([2, 0, 0, 0]), Buffer.alloc(64, 1)]);

/**
 * A real, playable ~1 s video recorded in the renderer (canvas + MediaRecorder):
 * MP4 when Chromium can record it, WebM otherwise.
 */
async function recordVideo(page: Page): Promise<{ ext: string; bytes: Buffer }> {
  const r = await page.evaluate(async () => {
    const record = async (mime: string) => {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 96;
      canvas.style.cssText = 'position:fixed;left:0;top:0;width:16px;height:16px;opacity:0.01;pointer-events:none';
      document.body.appendChild(canvas);
      const ctx = canvas.getContext('2d')!;
      // Frames on demand: a background window may throttle timers, never the explicit requestFrame.
      const stream = canvas.captureStream(0);
      const track = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 400_000 });
      const parts: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };
      const done = new Promise<void>((res) => (rec.onstop = () => res()));
      let f = 0;
      const draw = () => {
        ctx.fillStyle = `hsl(${(f++ * 12) % 360} 70% 50%)`;
        ctx.fillRect(0, 0, 160, 96);
        ctx.fillStyle = '#fff';
        ctx.fillRect((f * 4) % 160, 30, 20, 20);
        track.requestFrame?.();
      };
      draw();
      rec.start(250);
      const timer = setInterval(draw, 40);
      await new Promise((res) => setTimeout(res, 1500));
      clearInterval(timer);
      rec.stop();
      await done;
      canvas.remove();
      return new Uint8Array(await new Blob(parts, { type: mime }).arrayBuffer());
    };
    for (const mime of ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm']) {
      if (!MediaRecorder.isTypeSupported(mime)) continue;
      const buf = await record(mime);
      if (buf.length < 1000) continue;
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return { mime, b64: btoa(bin) };
    }
    return { mime: 'none', b64: '' };
  });
  return { ext: r.mime.startsWith('video/mp4') ? '.mp4' : '.webm', bytes: Buffer.from(r.b64, 'base64') };
}

test('CHAT-05: a Muse Video 2 video in generated_videos/ plays in a general chat, 3D files get Mở/Tải về, files outside the folder are not shown', async () => {
  test.setTimeout(150_000);
  run = await launchApp({
    setup: ({ userData }) => {
      const general = join(userData, 'data', 'general');
      mkdirSync(join(general, 'generated_videos'), { recursive: true });
      mkdirSync(join(general, 'models'), { recursive: true });
      writeFileSync(join(general, 'models', 'tau thuy.glb'), GLB);
      writeFileSync(join(general, 'anh.png'), PIXEL_PNG);
      // Outside the general chat folder (one level up): never shown, never served.
      writeFileSync(join(userData, 'data', 'ngoai.png'), PIXEL_PNG);
    },
  });
  const { app, page, userData } = run;
  const general = join(userData, 'data', 'general');
  const savePath = join(userData, 'tai-ve.glb');
  await waitForHostReady(page);

  const video = await recordVideo(page);
  expect(video.bytes.length).toBeGreaterThan(1000);
  const videoName = `Bai bien 01${video.ext}`;
  writeFileSync(join(general, 'generated_videos', videoName), video.bytes);

  await app.evaluate(({ dialog, shell }, p) => {
    const g = globalThis as unknown as { opened: string[] };
    g.opened = [];
    shell.openPath = (async (f: string) => {
      g.opened.push(f);
      return '';
    }) as typeof shell.openPath;
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath: p })) as unknown as typeof dialog.showSaveDialog;
  }, savePath);

  await page.locator('.new-session').click();
  await page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' }).getByRole('button', { name: 'Tạo' }).click();
  const box = page.getByRole('textbox', { name: 'Soạn tin nhắn' });
  await expect(box).toBeEnabled();
  // Echo repeats the request: the answer names the video (with spaces, in backticks), a 3D file (Markdown link) and a file outside.
  const prompt = `Muse Video 2 đã lưu \`generated_videos/${videoName}\`, mô hình [tàu](<models/tau thuy.glb>) và ../ngoai.png ${Date.now()}`;
  await box.fill(prompt);
  await box.press('Enter');

  const agent = page.locator('.msg.agent').last();
  const player = agent.locator(`video[aria-label="${videoName}"]`);
  await expect(player).toBeVisible({ timeout: 30_000 });
  await expect(player).toHaveAttribute('src', /^muse-media:\/\/file\//);
  await expect.poll(() => player.evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  // It really plays: time moves forward.
  const played = await player.evaluate(async (v: HTMLVideoElement) => {
    v.muted = true;
    await v.play();
    await new Promise((res) => setTimeout(res, 700));
    v.pause();
    return v.currentTime;
  });
  expect(played).toBeGreaterThan(0);

  // 3D: a file card with Mở / Tải về, no preview URL.
  const card = agent.locator('.media-preview.model');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('tau thuy.glb');
  await expect(card).toContainText('Mô hình 3D · GLB');
  await card.getByRole('button', { name: 'Mở tau thuy.glb' }).click();
  await expect.poll(() => app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened)).toEqual([realpathSync(join(general, 'models', 'tau thuy.glb'))]);
  await card.getByRole('button', { name: 'Tải về tau thuy.glb' }).click();
  await expect.poll(() => existsSync(savePath)).toBe(true);
  expect(readFileSync(savePath).equals(GLB)).toBe(true);

  // The file outside the general folder is not shown…
  await expect(agent.locator('.media-preview')).toHaveCount(2);
  await expect(agent.getByRole('button', { name: 'Xem ảnh ngoai.png' })).toHaveCount(0);
  // …and a crafted media URL for it is refused.
  let sid = '';
  await expect
    .poll(async () => {
      const r = await mspRead<{ sessions: Array<{ sessionId: string; firstUserPrompt?: string }> }>(page, 'session/list', { limit: 50, workspaceRoot: general });
      sid = (r.ok && r.result.sessions.find((s) => (s.firstUserPrompt || '').includes('Muse Video 2'))?.sessionId) || '';
      return sid;
    }, { timeout: 30_000 })
    .not.toBe('');
  // (CSP keeps fetch() off muse-media:, so the check loads it as an image, like the chat would.)
  const loads = (p: string) =>
    page.evaluate(
      (u) =>
        new Promise<boolean>((res) => {
          const img = new Image();
          img.onload = () => res(true);
          img.onerror = () => res(false);
          img.src = u;
        }),
      `muse-media://file/${sid}/${Buffer.from(p, 'utf8').toString('base64url')}`,
    );
  expect(await loads(join(userData, 'data', 'ngoai.png'))).toBe(false);
  expect(await loads(join(general, 'anh.png'))).toBe(true);
});
