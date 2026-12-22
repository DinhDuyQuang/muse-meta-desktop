import { expect, test, type Page } from '@playwright/test';
import type { AuditSnapshot, DesktopPrefs, MuseApi } from '../../src/shared/ipc';
import { childCommandLines, hostState, launchApp, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

const prefs = (page: Page): Promise<DesktopPrefs> => page.evaluate(() => (window as unknown as { muse: MuseApi }).muse.prefs.get());
const audit = (page: Page): Promise<AuditSnapshot> => page.evaluate(() => (window as unknown as { muse: MuseApi }).muse.audit.read(50));

async function openSettings(page: Page, section: string): Promise<void> {
  await page.locator('.profile-card [aria-label="Cài đặt"]').click();
  await page.locator('.settings-nav').getByRole('button', { name: section }).click();
}

test('turning the sandbox off needs a ticked risk box, restarts the host with the flag and is audited', async () => {
  // A pre-0.4 profile that kept the sandbox on: the migration must keep that choice.
  run = await launchApp({ prefs: { hostFlags: { trustWorkspace: true, disableSandbox: false, sandboxNetwork: '' } } });
  const { app, page, userData } = run;
  const first = await waitForHostReady(page);
  expect((await prefs(page)).hostFlags.disableSandbox).toBe(false);

  await openSettings(page, 'Quyền & Sandbox');
  const settings = page.getByRole('dialog', { name: 'Cài đặt' });
  await expect(settings.getByRole('table', { name: 'Quyền theo dự án' })).toBeVisible();
  const toggle = settings.getByRole('switch', { name: 'Tắt sandbox (--disable-sandbox)' });
  await expect(toggle).toHaveAttribute('aria-checked', 'false');

  const confirm = page.getByRole('dialog', { name: 'Tắt sandbox cho muse serve' });
  const apply = confirm.getByRole('button', { name: 'Tắt sandbox và kết nối lại' });

  // Cancel: nothing changes, Settings stays open underneath.
  await toggle.click();
  await expect(confirm).toBeVisible();
  await expect(confirm.getByText('Chạy lệnh hoặc mã')).toBeVisible();
  await expect(apply).toBeDisabled();
  await expect(confirm.getByRole('button', { name: 'Huỷ' })).toBeFocused();
  await confirm.getByRole('button', { name: 'Huỷ' }).click();
  await expect(confirm).toBeHidden();
  await expect(settings).toBeVisible();
  expect((await prefs(page)).hostFlags.disableSandbox).toBe(false);

  // Escape closes only the confirmation.
  await toggle.click();
  await expect(confirm).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(confirm).toBeHidden();
  await expect(settings).toBeVisible();
  expect((await prefs(page)).hostFlags.disableSandbox).toBe(false);

  // Tick the risk box, then confirm.
  await toggle.click();
  await confirm.getByRole('checkbox').check();
  await expect(apply).toBeEnabled();
  await apply.click();
  await expect.poll(async () => (await prefs(page)).hostFlags.disableSandbox).toBe(true);
  await expect
    .poll(async () => {
      const s = await hostState(page);
      return s.status === 'ready' && s.startedAt > first.startedAt;
    }, { timeout: 60_000 })
    .toBe(true);
  const mainPid = await app.evaluate(() => process.pid);
  const serve = childCommandLines(mainPid).find((l) => /\bserve\b/.test(l));
  expect(serve).toMatch(/--disable-sandbox/);

  // The audit log (inside the verification folder) has the change, and Chẩn đoán shows it.
  const log = await audit(page);
  expect(log.path.startsWith(userData)).toBe(true);
  const entry = log.entries.find((e) => e.action === 'prefs: quyền & sandbox');
  expect(entry).toMatchObject({ risk: 'execute', ok: true, origin: 'user' });
  expect(entry?.details).toContain('hostFlags.disableSandbox: false → true');

  await openSettings(page, 'Chẩn đoán');
  await expect(page.getByRole('table', { name: 'Nhật ký kiểm toán' }).locator('[data-action="prefs: quyền & sandbox"]').first()).toBeVisible();
});

test('auto-approve stays off until the confirmation is ticked', async () => {
  run = await launchApp();
  const { page } = run;
  await waitForHostReady(page);
  expect((await prefs(page)).autoApprove).toBe(false);
  await openSettings(page, 'Quyền & Sandbox');
  await page.getByRole('switch', { name: 'Tự động cho phép' }).click();
  const confirm = page.getByRole('dialog', { name: 'Bật tự động cho phép' });
  await expect(confirm.getByRole('button', { name: 'Bật tự động cho phép' })).toBeDisabled();
  await confirm.getByRole('button', { name: 'Huỷ' }).click();
  await expect(confirm).toBeHidden();
  expect((await prefs(page)).autoApprove).toBe(false);
  expect((await audit(page)).entries.some((e) => e.details?.some((d) => d.startsWith('autoApprove')))).toBe(false);
});
