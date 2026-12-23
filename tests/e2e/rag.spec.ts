import { expect, test } from '@playwright/test';
import { launchApp, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

test('MEM-03: chat history is indexed locally in FTS5 RAG, retrieved with source link, and manageable in popup', async () => {
  test.setTimeout(120_000);
  run = await launchApp();
  const { page } = run;
  await waitForHostReady(page);

  // Session 1 in general chat with a unique phrase
  await page.locator('.new-session').click();
  await page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' }).getByRole('button', { name: 'Tạo' }).click();
  const box = page.getByRole('textbox', { name: 'Soạn tin nhắn' });
  await box.fill('Thảo luận về thuật toán đồng thuận Raft trong hệ thống phân tán');
  await box.press('Enter');
  await expect(page.locator('.msg.agent')).toHaveCount(1, { timeout: 30_000 });

  // Open Memory & RAG popup -> RAG tab shows indexed session
  await page.locator('aside.sidebar').getByRole('button', { name: 'Memory' }).click();
  const dlg = page.getByRole('dialog', { name: 'Memory' });
  await dlg.getByRole('tab', { name: /RAG/ }).click();
  await expect(dlg).toContainText('Đã lập chỉ mục: 1 cuộc trò chuyện', { timeout: 15_000 });
  await dlg.getByRole('button', { name: 'Đóng' }).click();

  // Open Session 2 (new general chat) and type matching query -> RAG chip + source link
  await page.locator('.new-session').click();
  await page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' }).getByRole('button', { name: 'Tạo' }).click();
  await box.fill('Giải thích lại thuật toán Raft');

  const ctxBtn = page.getByRole('button', { name: /Ngữ cảnh: RAG/ });
  await expect(ctxBtn).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Xem', exact: true }).click();
  await expect(page.getByLabel('Xem trước ngữ cảnh')).toContainText('Nguồn RAG:');
});
