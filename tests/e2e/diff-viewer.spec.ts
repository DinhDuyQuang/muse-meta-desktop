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

test('DEV-02: Diff Viewer opens from Thay đổi, shows unified/side-by-side diffs, switches base, handles binary & untracked', async () => {
  test.setTimeout(90_000);
  run = await launchApp({
    setup: ({ project }) => {
      execFileSync('git', ['init', '-b', 'main'], { cwd: project, stdio: 'pipe' });
      execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: project, stdio: 'pipe' });
      execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: project, stdio: 'pipe' });
      writeFileSync(join(project, 'main.ts'), 'const alpha = 1;\nconst beta = 2;\n');
      execFileSync('git', ['add', '.'], { cwd: project, stdio: 'pipe' });
      execFileSync('git', ['commit', '-m', 'init'], { cwd: project, stdio: 'pipe' });

      // Staged + unstaged edits on main.ts
      writeFileSync(join(project, 'main.ts'), 'const alpha = 10;\nconst beta = 2;\n');
      execFileSync('git', ['add', 'main.ts'], { cwd: project, stdio: 'pipe' });
      writeFileSync(join(project, 'main.ts'), 'const alpha = 10;\nconst beta = 20;\n');

      // Untracked text + untracked binary
      writeFileSync(join(project, 'extra.txt'), 'new line\n');
      writeFileSync(join(project, 'pixel.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01]));
    },
  });
  const { page } = run;
  await waitForHostReady(page);

  await page.locator('.new-session').click();
  const pop = page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' });
  await pop.getByRole('radio', { name: 'project' }).check();
  await pop.getByRole('button', { name: 'Tạo' }).click();

  const explorer = page.getByRole('complementary', { name: 'File Explorer' });
  await explorer.getByRole('tab', { name: /Thay đổi/ }).click();

  // Click main.ts under Đã sửa (working tree diff)
  const region = explorer.getByRole('region', { name: 'Thay đổi Git' });
  await region.locator('.chg-open', { hasText: 'main.ts' }).last().click();

  const dlg = page.getByRole('dialog', { name: /^So sánh:/ });
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText('const beta = 20;');
  await expect(dlg.getByLabel('Tổng số dòng thêm và xoá')).toContainText('+1');
  await expect(dlg.getByLabel('Tổng số dòng thêm và xoá')).toContainText('-1');

  // Switch to Index base
  await dlg.getByRole('button', { name: 'Index' }).click();
  await expect(dlg).toContainText('const alpha = 10;');

  // Switch to HEAD base
  await dlg.getByRole('button', { name: 'HEAD' }).click();
  await expect(dlg.getByLabel('Tổng số dòng thêm và xoá')).toContainText('+2');

  // Switch to Side-by-side mode
  await dlg.getByRole('button', { name: 'Song song' }).click();
  await expect(dlg.getByRole('region', { name: 'Nội dung diff song song' })).toBeVisible();

  // Jump to binary pixel.png via select
  const select = dlg.getByRole('combobox', { name: 'Chọn file thay đổi' });
  const optVal = await select.locator('option', { hasText: 'pixel.png' }).getAttribute('value');
  await select.selectOption(optVal!);
  await expect(dlg).toContainText('File nhị phân — không hiển thị diff văn bản.');

  // Close with Esc
  await page.keyboard.press('Escape');
  await expect(dlg).toHaveCount(0);
});
