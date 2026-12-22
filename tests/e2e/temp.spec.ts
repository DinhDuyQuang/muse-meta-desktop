import { expect, test, type Page } from '@playwright/test';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { launchApp, mspRead, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

async function openDiagnostics(page: Page): Promise<void> {
  await page.locator('.profile-card [aria-label="Cài đặt"]').click();
  await page.locator('.settings-nav').getByRole('button', { name: 'Chẩn đoán' }).click();
}

/** Every entry under `dir`, recursively (relative paths). */
function walk(dir: string, base = dir): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    out.push(p.slice(base.length + 1));
    if (statSync(p).isDirectory()) out.push(...walk(p, base));
  }
  return out;
}

test('an echo turn leaves no temp file in the project; the temp root holds only task folders with manifests', async () => {
  run = await launchApp();
  const { page, project, userData } = run;
  await waitForHostReady(page);
  // A chat in the pinned project, one echo turn (no model, no quota).
  await page.locator('.new-session').click();
  const pop = page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' });
  await pop.getByRole('radio', { name: basename(project) }).check();
  await pop.getByRole('button', { name: 'Tạo' }).click();
  const box = page.getByRole('textbox', { name: 'Soạn tin nhắn' });
  await expect(box).toBeVisible();
  await box.fill('xin chào từ kiểm thử file tạm');
  await box.press('Enter');
  await expect
    .poll(async () => {
      const r = await mspRead<{ sessions?: Array<{ workspaceRoot?: string }> }>(page, 'session/list', { limit: 20 });
      const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
      return r.ok ? (r.result.sessions ?? []).some((s) => norm(s.workspaceRoot || '').endsWith(norm(project))) : false;
    }, { timeout: 30_000 })
    .toBe(true);

  const strays = walk(project).filter((p) => {
    const name = p.split(/[\\/]/).pop() || '';
    return /\.tmp$/i.test(name) || /^tmp/i.test(name) || /^muse-desktop-/i.test(name);
  });
  expect(strays).toEqual([]);

  const root = join(userData, 'temp');
  expect(existsSync(root)).toBe(true);
  for (const child of readdirSync(root)) expect(existsSync(join(root, child, 'manifest.json'))).toBe(true);

  await openDiagnostics(page);
  const table = page.getByRole('table', { name: 'File tạm' });
  await expect(table).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dọn file hết hạn' })).toBeEnabled();
  await expect(page.getByText(root, { exact: true })).toBeVisible();
});
