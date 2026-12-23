import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchApp, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

function initRepo(dir: string): void {
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir, stdio: 'pipe' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'pipe' });
  execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: dir, stdio: 'pipe' });
  writeFileSync(join(dir, 'app.ts'), 'const x = 1;\n');
  writeFileSync(join(dir, 'remove.txt'), 'bye\n');
  execFileSync('git', ['add', '.'], { cwd: dir, stdio: 'pipe' });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, stdio: 'pipe' });
}

test('DEV-01: Right Sidebar has Cây thư mục / Thay đổi tabs, groups Git changes, and refreshes after a turn', async () => {
  test.setTimeout(90_000);
  run = await launchApp({
    setup: ({ project }) => {
      initRepo(project);
      // Staged new file
      writeFileSync(join(project, 'staged.ts'), 'export const a = 1;\n');
      execFileSync('git', ['add', 'staged.ts'], { cwd: project, stdio: 'pipe' });
      // Unstaged modify + delete + untracked
      writeFileSync(join(project, 'app.ts'), 'const x = 2;\n');
      unlinkSync(join(project, 'remove.txt'));
      writeFileSync(join(project, 'notes file.md'), '# Notes\n');
    },
  });
  const { page, project } = run;
  await waitForHostReady(page);

  // Open a project chat
  await page.locator('.new-session').click();
  const pop = page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' });
  await expect(pop).toBeVisible();
  await pop.getByRole('radio', { name: 'project' }).check();
  await pop.getByRole('button', { name: 'Tạo' }).click();

  const explorer = page.getByRole('complementary', { name: 'File Explorer' });
  await expect(explorer).toBeVisible();

  const treeTab = explorer.getByRole('tab', { name: 'Cây thư mục' });
  const changesTab = explorer.getByRole('tab', { name: /Thay đổi/ });
  await expect(treeTab).toHaveAttribute('aria-selected', 'true');

  await changesTab.click();
  await expect(changesTab).toHaveAttribute('aria-selected', 'true');

  const region = explorer.getByRole('region', { name: 'Thay đổi Git' });
  await expect(region).toBeVisible();
  await expect(region).toContainText('Đã stage');
  await expect(region).toContainText('staged.ts');
  await expect(region).toContainText('Đã sửa');
  await expect(region).toContainText('app.ts');
  await expect(region).toContainText('Đã xoá');
  await expect(region).toContainText('remove.txt');
  await expect(region).toContainText('Chưa theo dõi');
  await expect(region).toContainText('notes file.md');

  // Create another file on disk and complete an echo turn -> auto-refreshes Thay đổi
  writeFileSync(join(project, 'after-turn.txt'), 'updated\n');
  const box = page.getByRole('textbox', { name: 'Soạn tin nhắn' });
  await box.fill('Kiểm tra thay đổi');
  await box.press('Enter');
  await expect(page.locator('.msg.agent')).toHaveCount(1, { timeout: 30_000 });
  await expect(region).toContainText('after-turn.txt', { timeout: 15_000 });
});

test('DEV-01: non-git project shows clear Git unavailable message in Thay đổi tab', async () => {
  test.setTimeout(60_000);
  run = await launchApp();
  const { page } = run;
  await waitForHostReady(page);

  await page.locator('.new-session').click();
  const pop = page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' });
  await pop.getByRole('radio', { name: 'project' }).check();
  await pop.getByRole('button', { name: 'Tạo' }).click();

  const explorer = page.getByRole('complementary', { name: 'File Explorer' });
  await explorer.getByRole('tab', { name: /Thay đổi/ }).click();
  await expect(explorer).toContainText('Thư mục này không phải kho Git.');
});
