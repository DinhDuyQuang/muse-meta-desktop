import { expect, test, type Page } from '@playwright/test';
import type { CapabilitySnapshot } from '../../src/shared/capabilities';
import type { MuseApi, RpcOutcome } from '../../src/shared/ipc';
import { launchApp, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

function capabilities(page: Page): Promise<CapabilitySnapshot | null> {
  return page.evaluate(() => (window as unknown as { muse: MuseApi }).muse.host.capabilities());
}

/** MSP call through the preload bridge, as a click handler would make it. */
function call(page: Page, method: string, params: unknown, userGesture = false): Promise<RpcOutcome> {
  return page.evaluate(([m, p, g]) => (window as unknown as { muse: MuseApi }).muse.msp.call(m as string, p, { userGesture: g as boolean }), [method, params, userGesture] as const);
}

async function openDiagnostics(page: Page): Promise<void> {
  await page.locator('.profile-card [aria-label="Cài đặt"]').click();
  await page.locator('.settings-nav').getByRole('button', { name: 'Chẩn đoán' }).click();
}

test('registry reflects the connected CLI and learns from methodNotFound', async () => {
  run = await launchApp();
  const { page } = run;
  const ready = await waitForHostReady(page);
  const caps = await capabilities(page);
  expect(caps).not.toBeNull();
  expect(caps!.cliVersion).toBe(ready.init.serverInfo.version);
  expect(['tested', 'supported', 'newer']).toContain(caps!.versionStatus);
  // Desktop never requests the `bundledSkills` grant, so the method is off up front.
  expect(caps!.disabled['bundledSkills/list']).toMatchObject({ available: false, source: 'capability' });
  const refused = await call(page, 'bundledSkills/list', { sessionId: '00000000-0000-7000-8000-000000000000' });
  expect(refused.ok).toBe(false);
  if (!refused.ok) expect(refused.error.data?.kind).toBe('methodUnavailable');

  // `plugin/list` without a session follows the `tui_plugins` rollout gate (docs/cli-compat.md).
  const plugins = await call(page, 'plugin/list', {});
  const gated = !plugins.ok && plugins.error.code === -32601;
  if (gated) {
    await expect.poll(async () => (await capabilities(page))?.disabled['plugin/list']?.source).toBe('runtime');
    const again = await call(page, 'plugin/list', {});
    expect(!again.ok && again.error.data?.kind).toBe('methodUnavailable');
  } else {
    test.info().annotations.push({ type: 'note', description: 'plugin/list served on this host (tui_plugins gate on); run-time narrowing covered by unit tests' });
  }

  await openDiagnostics(page);
  await expect(page.getByText('Tương thích', { exact: true })).toBeVisible();
  const table = page.getByRole('table', { name: 'Phương thức bị tắt' });
  await expect(table.locator('[data-method="bundledSkills/list"]')).toContainText('bundledSkills');
  if (gated) await expect(table.locator('[data-method="plugin/list"]')).toBeVisible();
});

test('an unsupported method disables its button with the reason', async () => {
  run = await launchApp({ env: { MUSE_DESKTOP_TEST_DISABLE_METHODS: 'feedback/submit,session/rename' } });
  const { page } = run;
  await waitForHostReady(page);
  await expect.poll(async () => Object.keys((await capabilities(page))?.disabled ?? {})).toEqual(expect.arrayContaining(['feedback/submit', 'session/rename']));

  // Main refuses the method itself, even from a user gesture, without reaching the CLI.
  const r = await call(page, 'session/rename', { commandId: '00000000-0000-7000-8000-000000000001', sessionId: '00000000-0000-7000-8000-000000000000', name: 'x' }, true);
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.error.data?.kind).toBe('methodUnavailable');

  await page.locator('.profile-menu .dropdown-trigger').click();
  await page.getByRole('menuitem', { name: 'Trợ giúp & danh sách lệnh' }).click();
  await page.getByRole('button', { name: 'Gửi phản hồi…' }).click();
  await page.getByRole('textbox', { name: 'Nội dung' }).fill('kiểm thử');
  const send = page.getByRole('button', { name: 'Gửi', exact: true });
  await expect(send).toBeDisabled();
  await expect(send).toHaveAttribute('title', /MUSE_DESKTOP_TEST_DISABLE_METHODS/);
  await expect(page.getByRole('status').filter({ hasText: 'MUSE_DESKTOP_TEST_DISABLE_METHODS' })).toBeVisible();
});
