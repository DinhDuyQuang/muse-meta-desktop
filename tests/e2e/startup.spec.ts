import { expect, test } from '@playwright/test';
import { relative } from 'node:path';
import { childCommandLines, launchApp, mspRead, waitForHostReady, type Launched } from './launch';

let run: Launched;

test.beforeEach(async () => {
  run = await launchApp();
});

test.afterEach(async () => {
  await run?.close();
});

test('app starts and the host is ready on the echo provider', async () => {
  const { app, page, dataHome } = run;
  const ready = await waitForHostReady(page);
  expect(ready.init.serverInfo.version).toBeTruthy();

  // The host runs `muse serve --provider echo` (no model, no quota)…
  // app.process() can be a launcher shim; ask the main process for its own pid.
  const mainPid = await app.evaluate(() => process.pid);
  const children = childCommandLines(mainPid);
  const serve = children.find((l) => /\bserve\b/.test(l));
  expect(serve, `muse serve among the children of the main process: ${JSON.stringify(children)}`).toBeDefined();
  expect(serve).toMatch(/\bserve --provider echo\b/);

  // …on the throwaway data home, never the real session store.
  const rel = relative(dataHome, ready.init.museHome);
  expect(rel && !rel.startsWith('..'), `museHome ${ready.init.museHome} inside ${dataHome}`).toBeTruthy();
  const list = await mspRead<{ sessions: unknown[] }>(page, 'session/list', { limit: 5 });
  expect(list.ok, JSON.stringify(list)).toBe(true);
  if (list.ok) expect(list.result.sessions).toEqual([]);

  await expect(page.locator('.tabbar')).toBeVisible();
});
