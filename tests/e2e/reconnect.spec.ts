import { expect, test, type Page } from '@playwright/test';
import type { ActivityEntry, HostState, MuseApi } from '../../src/shared/ipc';
import { hostState, killPid, launchApp, mspRead, servePid, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

function activity(page: Page): Promise<ActivityEntry[]> {
  return page.evaluate(() => (window as unknown as { muse: MuseApi }).muse.msp.activity());
}

/** Every host state main reports from now on, in order. */
async function recordStates(page: Page): Promise<() => Promise<HostState['status'][]>> {
  await page.evaluate(() => {
    const w = window as unknown as { muse: MuseApi; __states: string[] };
    w.__states = [];
    w.muse.host.onState((s) => w.__states.push(s.status));
  });
  return () => page.evaluate(() => (window as unknown as { __states: HostState['status'][] }).__states);
}

type Hist = { mode: string; items?: Array<{ kind: string; text?: string }>; snapshot?: { state: { items?: Array<{ kind: string; text?: string }> } } };

test('a killed muse serve mid-turn comes back by itself, and the prompt is neither lost nor sent twice', async () => {
  test.setTimeout(150_000);
  run = await launchApp();
  const { app, page } = run;
  await waitForHostReady(page);
  const mainPid = await app.evaluate(() => process.pid);
  const before = servePid(mainPid);
  expect(before, 'pid of muse serve').not.toBeNull();
  const states = await recordStates(page);

  // An echo turn from a new chat (no model, no quota).
  const prompt = `kiểm thử kết nối lại ${Date.now()}`;
  await page.locator('.new-session').click();
  await page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' }).getByRole('button', { name: 'Tạo' }).click();
  const box = page.getByRole('textbox', { name: 'Soạn tin nhắn' });
  await box.fill(prompt);
  await box.press('Enter');
  // Kill as soon as turn/start went out (answered or not).
  await expect.poll(async () => (await activity(page)).some((a) => a.method === 'turn/start'), { intervals: [20], timeout: 20_000 }).toBe(true);
  killPid(before!);

  // Desktop says it is reconnecting, without the startup screen…
  await expect(page.getByRole('status').filter({ hasText: 'Đang kết nối lại' })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.tabbar')).toBeVisible();
  // …and is ready again on a new process.
  await waitForHostReady(page, 90_000);
  const after = servePid(mainPid);
  expect(after).not.toBeNull();
  expect(after).not.toBe(before);
  await expect(page.getByRole('status').filter({ hasText: 'Đang kết nối lại' })).toHaveCount(0);
  const seen = await states();
  expect(seen).toContain('reconnecting');
  expect(seen).not.toContain('error');
  expect(seen[seen.length - 1]).toBe('ready');

  // Never re-sent: one turn/start in the whole run.
  const log = await activity(page);
  expect(log.filter((a) => a.method === 'turn/start')).toHaveLength(1);
  expect(log.some((a) => a.method === 'host:reconnect' && a.ok)).toBe(true);

  // What the CLI recorded: the prompt at most once…
  const list = await mspRead<{ sessions: Array<{ sessionId: string }> }>(page, 'session/list', { limit: 5 });
  expect(list.ok, JSON.stringify(list)).toBe(true);
  let recorded = 0;
  if (list.ok) {
    for (const s of list.result.sessions) {
      const r = await mspRead<{ history: Hist }>(page, 'session/read', { sessionId: s.sessionId, excludeItems: false });
      expect(r.ok, JSON.stringify(r).slice(0, 500)).toBe(true);
      if (!r.ok) continue;
      const items = r.result.history.items ?? r.result.history.snapshot?.state.items ?? [];
      recorded += items.filter((i) => i.kind === 'userMessage' && i.text === prompt).length;
    }
  }
  expect(recorded).toBeLessThanOrEqual(1);
  // …the transcript (re-read from the new host) agrees, and if it never landed the text is still in the composer.
  await expect(page.locator('.msg.user').filter({ hasText: prompt })).toHaveCount(recorded, { timeout: 15_000 });
  if (recorded === 0) await expect(page.getByRole('textbox', { name: 'Soạn tin nhắn' })).toHaveValue(prompt);
});

test('a stop the user asked for is not undone', async () => {
  test.setTimeout(90_000);
  run = await launchApp();
  const { app, page } = run;
  await waitForHostReady(page);
  const mainPid = await app.evaluate(() => process.pid);
  await page.evaluate(() => (window as unknown as { muse: MuseApi }).muse.host.stop());
  // Longer than the first two backoff steps (1 s + 2 s).
  await page.waitForTimeout(4_000);
  expect((await hostState(page)).status).toBe('idle');
  expect(servePid(mainPid)).toBeNull();
  expect((await activity(page)).some((a) => a.method === 'host:reconnect')).toBe(false);
});
