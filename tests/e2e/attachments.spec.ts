import { expect, test, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LibraryRefs, LibrarySnapshot, MuseApi } from '../../src/shared/ipc';
import { launchApp, mspRead, PIXEL_PNG, stubOpenDialog, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

function files(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

type Node = Record<string, unknown>;
/** Every `userMessage` item anywhere in a session/read result. */
function userMessages(v: unknown, out: Node[] = []): Node[] {
  if (Array.isArray(v)) for (const x of v) userMessages(x, out);
  else if (v && typeof v === 'object') {
    const o = v as Node;
    if (o.kind === 'userMessage') out.push(o);
    for (const x of Object.values(o)) userMessages(x, out);
  }
  return out;
}

const museCall = <T>(page: Page, fn: string, ...args: unknown[]) =>
  page.evaluate(
    ([f, a]) => {
      const [ns, name] = (f as string).split('.');
      const api = (window as unknown as { muse: MuseApi }).muse as unknown as Record<string, Record<string, (...x: unknown[]) => unknown>>;
      return api[ns][name](...(a as unknown[]));
    },
    [fn, args] as const,
  ) as Promise<T>;

/** New general chat, attach the Library item through "Từ Thư viện…", send, wait for the echo. */
async function chatWithLibraryImage(page: Page, text: string): Promise<void> {
  await page.locator('.new-session').click();
  await page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' }).getByRole('button', { name: 'Tạo' }).click();
  const box = page.getByRole('textbox', { name: 'Soạn tin nhắn' });
  await expect(box).toBeEnabled();
  await page.getByRole('button', { name: 'Đính kèm', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Từ Thư viện…' }).click();
  const picker = page.getByRole('dialog', { name: 'Chọn file từ Thư viện' });
  await expect(picker).toBeVisible();
  // A document cannot be sent to the CLI: disabled, with the reason.
  const doc = picker.locator('.lib-card').filter({ hasText: 'ghi-chu.txt' });
  await expect(doc).toBeDisabled();
  await expect(doc).toHaveAttribute('title', /TurnInputPart: text \| image \| skill \| video/);
  await picker.locator('.lib-card').filter({ hasText: 'anh-mau.png' }).click();
  await picker.getByRole('button', { name: 'Đính kèm (1)' }).click();
  await expect(picker).toBeHidden();
  await expect(page.locator('.composer .att').filter({ hasText: 'anh-mau.png' })).toBeVisible();
  await box.fill(text);
  await box.press('Enter');
  await expect(page.locator('.msg.user').filter({ hasText: text })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.composer .att')).toHaveCount(0);
}

test('LIB-02: a Library image is attached to new chats by reference: image part sent, one ref per turn, no new blob', async () => {
  test.setTimeout(180_000);
  let png = '';
  let txt = '';
  run = await launchApp({
    setup: ({ userData }) => {
      const dir = join(userData, 'fixtures');
      mkdirSync(dir);
      png = join(dir, 'anh-mau.png');
      txt = join(dir, 'ghi-chu.txt');
      writeFileSync(png, PIXEL_PNG);
      writeFileSync(txt, 'ghi chú');
    },
  });
  const { app, page, userData } = run;
  await waitForHostReady(page);
  const blobs = join(userData, 'data', 'library', 'blobs');
  const generalDir = join(userData, 'data', 'general');

  // Into the Library first (Thêm file… with a stubbed dialog).
  await page.locator('aside.sidebar').getByRole('button', { name: 'Thư viện', exact: true }).click();
  const lib = page.getByRole('dialog', { name: 'Thư viện' });
  await stubOpenDialog(app, [png, txt]);
  await lib.getByRole('button', { name: 'Thêm file…' }).click();
  await expect(lib.locator('.lib-card')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(lib).toBeHidden();
  expect(files(blobs)).toHaveLength(2);
  const snap = await museCall<LibrarySnapshot>(page, 'library.list', {});
  const item = snap.items.find((i) => i.name === 'anh-mau.png')!;

  // Chat 1.
  const first = `ảnh từ thư viện ${Date.now()}`;
  await chatWithLibraryImage(page, first);
  const sessionOf = async (text: string) => {
    let id = '';
    await expect
      .poll(async () => {
        const r = await mspRead<{ sessions: Array<{ sessionId: string; firstUserPrompt?: string }> }>(page, 'session/list', { limit: 50, workspaceRoot: generalDir });
        id = (r.ok && r.result.sessions.find((s) => (s.firstUserPrompt || '').includes(text))?.sessionId) || '';
        return id;
      }, { timeout: 30_000 })
      .not.toBe('');
    return id;
  };
  const s1 = await sessionOf(first);
  const read1 = await mspRead(page, 'session/read', { sessionId: s1, excludeItems: false });
  expect(read1.ok).toBe(true);
  const msgs = userMessages(read1.ok ? read1.result : null);
  expect(msgs.some((m) => Array.isArray(m.attachments) && (m.attachments as Node[]).some((a) => a.type === 'image' && a.mediaType === 'image/png'))).toBe(true);
  await expect.poll(async () => (await museCall<LibraryRefs>(page, 'library.refs', item.id)).count).toBe(1);

  // Chat 2: the same item again adds a ref, never a blob.
  const second = `lần hai ${Date.now()}`;
  await chatWithLibraryImage(page, second);
  const s2 = await sessionOf(second);
  expect(s2).not.toBe(s1);
  await expect.poll(async () => (await museCall<LibraryRefs>(page, 'library.refs', item.id)).count).toBe(2);
  const refs = await museCall<LibraryRefs>(page, 'library.refs', item.id);
  expect(new Set(refs.refs.map((r) => r.sessionId))).toEqual(new Set([s1, s2]));
  expect(files(blobs)).toHaveLength(2);

  // The Library shows the item in use, and refuses to delete it.
  await page.locator('aside.sidebar').getByRole('button', { name: 'Thư viện', exact: true }).click();
  await lib.locator('.lib-card').filter({ hasText: 'anh-mau.png' }).click();
  const preview = lib.getByRole('complementary', { name: /Xem trước: anh-mau\.png/ });
  await expect(preview).toContainText('2 lượt chat');
  await expect(preview.getByRole('button', { name: 'Xoá', exact: true })).toBeDisabled();
});
