import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchApp, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

test('CACHE-01: Settings ▸ Lưu trữ builds deterministic project summary outside git and clears per scope', async () => {
  test.setTimeout(90_000);
  run = await launchApp({
    setup: ({ project }) => {
      execFileSync('git', ['init'], { cwd: project, stdio: 'pipe' });
      execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: project, stdio: 'pipe' });
      execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: project, stdio: 'pipe' });
      writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'demo-proj', version: '1.0.0' }));
      execFileSync('git', ['add', '.'], { cwd: project, stdio: 'pipe' });
      execFileSync('git', ['commit', '-m', 'init'], { cwd: project, stdio: 'pipe' });
    },
  });
  const { page, project } = run;
  await waitForHostReady(page);

  await page.locator('aside.sidebar').getByRole('button', { name: 'Cài đặt' }).click();
  const settings = page.getByRole('dialog', { name: 'Cài đặt' });
  await settings.getByRole('button', { name: /Lưu trữ/ }).click();

  const scopes = settings.getByTestId('cache-scopes');
  await expect(scopes).toBeVisible();
  const projCard = scopes.locator('.mem-card', { hasText: 'project' });
  await projCard.getByRole('button', { name: 'Tạo tóm tắt' }).click();
  await expect(projCard).toContainText('Tạo lúc');

  // Project git status remains completely clean
  const gitSt = execFileSync('git', ['status', '--porcelain'], { cwd: project, encoding: 'utf8' });
  expect(gitSt.trim()).toBe('');

  // Clear project cache with confirmation
  await projCard.getByRole('button', { name: 'Dọn cache này' }).click();
  await page.getByRole('button', { name: 'Dọn cache này' }).last().click();
  await expect(projCard).toContainText('Chưa có tóm tắt');
});
