import { expect, test, type Page } from '@playwright/test';
import { launchApp, mspRead, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

const WORKFLOW_METHODS = ['workflow/pause', 'workflow/resume', 'workflow/cancel', 'workflow/childControl'];

async function openDiagnostics(page: Page): Promise<void> {
  await page.locator('.profile-card [aria-label="Cài đặt"]').click();
  await page.locator('.settings-nav').getByRole('button', { name: 'Chẩn đoán' }).click();
}

test('Diagnostics shows the workflow engine state from the CLI setting and the registry', async () => {
  run = await launchApp();
  const { page } = run;
  await waitForHostReady(page);
  // The echo host reads the user's real CLI settings (docs/cli-compat.md), so the mode is whatever is configured.
  const values = await mspRead<{ values?: Record<string, unknown> }>(page, 'settings/read', {});
  expect(values.ok).toBe(true);
  const mode = values.ok ? values.result.values?.['run.workflow_trigger_mode'] : undefined;
  const expected = mode === 'off' ? 'off' : mode === 'explicit' ? 'explicit' : 'available';

  await openDiagnostics(page);
  const section = page.getByRole('region', { name: 'Chẩn đoán Workflows' });
  await expect(section).toBeVisible();
  await expect(section.getByTestId('workflow-engine-state')).toHaveAttribute('data-state', expected);
  if (typeof mode === 'string') await expect(section.locator('code').first()).toHaveText(mode);
  const table = section.getByRole('table', { name: 'Phương thức workflow' });
  for (const m of WORKFLOW_METHODS) await expect(table.locator(`[data-method="${m}"]`)).toContainText('Khả dụng');
});

test('workflow methods the CLI does not serve make the engine unavailable, with the reason on screen', async () => {
  run = await launchApp({ env: { MUSE_DESKTOP_TEST_DISABLE_METHODS: WORKFLOW_METHODS.join(',') } });
  const { page } = run;
  await waitForHostReady(page);

  await openDiagnostics(page);
  const section = page.getByRole('region', { name: 'Chẩn đoán Workflows' });
  await expect(section.getByTestId('workflow-engine-state')).toHaveAttribute('data-state', 'unavailable');
  await expect(section.getByRole('status')).toContainText('MUSE_DESKTOP_TEST_DISABLE_METHODS');
  for (const m of WORKFLOW_METHODS) await expect(section.locator(`[data-method="${m}"]`)).toContainText('Kiểm thử');
  await page.keyboard.press('Escape');

  // The Workflows popup says why, and shows no run (Desktop never makes one up).
  await page.locator('.nav-item', { hasText: 'Workflows' }).click();
  const popup = page.getByRole('dialog', { name: 'Workflows' });
  await expect(popup).toBeVisible();
  const notice = popup.locator('.wf-notice');
  await expect(notice).toHaveAttribute('data-state', 'unavailable');
  await expect(notice).toContainText('Workflow không khả dụng');
  await expect(popup.locator('.wf-run')).toHaveCount(0);
  await expect(popup.getByText('Chưa có workflow nào trong các session đang mở.')).toBeVisible();
});
