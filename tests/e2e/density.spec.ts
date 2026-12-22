import { expect, test, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchApp, waitForHostReady, type Launched } from './launch';

let run: Launched | undefined;
test.afterEach(async () => {
  await run?.close();
  run = undefined;
});

/** Windows display scaling to check. A 1920×1080 screen at s gives a viewport of 1920/s × 1040/s CSS px (taskbar kept). */
const SCALES = [1, 1.25, 1.5] as const;
const SCREEN = { width: 1920, height: 1040 };

interface Audit {
  viewport: { w: number; h: number };
  /** Elements that stick out of the app horizontally, squeezed icons and button text running past its box (cut content). */
  overflow: string[];
  /** Visible controls whose hit area (box or ::after) is under 32 px. */
  small: string[];
}

/**
 * Runs in the renderer: every visible control must offer a hit area of at
 * least 32×32 CSS px (its own box, or the ::after that grows small controls),
 * and nothing may stick out of the window horizontally.
 */
function audit(page: Page): Promise<Audit> {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const describe = (el: Element) => {
      const label = el.getAttribute('aria-label') || (el.textContent ?? '').trim().slice(0, 30);
      return `${el.tagName.toLowerCase()}.${[...el.classList].join('.')} "${label}"`;
    };
    const shown = (el: Element, r: DOMRect) => {
      if (r.width === 0 || r.height === 0) return false;
      if (r.right <= 0 || r.bottom <= 0 || r.left >= vw || r.top >= vh) return false;
      if (el.closest('[aria-hidden="true"], [hidden], .md')) return false;
      const cs = getComputedStyle(el);
      return cs.visibility !== 'hidden' && cs.display !== 'none' && cs.pointerEvents !== 'none';
    };
    const small: string[] = [];
    const clipped: string[] = [];
    const controls = document.querySelectorAll(
      'button, select, textarea, input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):not([type="hidden"]), [role="button"], [role="tab"], [role="radio"], [role="switch"], [role="menuitem"]',
    );
    for (const el of controls) {
      const r = el.getBoundingClientRect();
      if (!shown(el, r)) continue;
      let w = r.width;
      let h = r.height;
      const after = getComputedStyle(el, '::after');
      const grown = after.content !== 'none' && after.content !== 'normal' && after.position === 'absolute';
      if (grown) {
        const px = (v: string) => (v.endsWith('px') ? parseFloat(v) : 0);
        w = Math.max(w, r.width - px(after.left) - px(after.right));
        h = Math.max(h, r.height - px(after.top) - px(after.bottom));
      }
      // 0.5 px slack for sub-pixel layout at 125/150 %.
      if (w < 31.5 || h < 31.5) small.push(`${describe(el)} ${w.toFixed(1)}×${h.toFixed(1)}`);
      // Cut content: a squeezed icon, or text running past the control's box.
      for (const svg of el.querySelectorAll(':scope > svg, :scope > * > svg')) {
        const want = parseFloat(svg.getAttribute('width') ?? '0');
        const got = svg.getBoundingClientRect().width;
        if (want > 0 && got < want - 0.5) clipped.push(`${describe(el)} icon ${got.toFixed(1)} < ${want}`);
      }
      // (the hit-area ::after itself counts as scroll overflow, so skip those buttons here)
      if (!grown && el.tagName === 'BUTTON' && getComputedStyle(el).overflow === 'visible' && el.scrollWidth > el.clientWidth + 1) clipped.push(`${describe(el)} content ${el.scrollWidth} > ${el.clientWidth}`);
    }
    const overflow: string[] = [];
    const root = document.querySelector('.app');
    if (root && root.scrollWidth > root.clientWidth + 1) overflow.push(`.app scrollWidth ${root.scrollWidth} > ${root.clientWidth}`);
    for (const el of document.querySelectorAll('.sidebar, .main, .tabbar, .header, .composer, .screen-inner, .modal, .settings-body')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0) continue;
      if (r.right > vw + 1) overflow.push(`${describe(el)} right ${r.right.toFixed(0)} > ${vw}`);
      const cs = getComputedStyle(el);
      if (cs.overflowX !== 'auto' && cs.overflowX !== 'scroll' && el.scrollWidth > el.clientWidth + 1) overflow.push(`${describe(el)} scrollWidth ${el.scrollWidth} > ${el.clientWidth}`);
    }
    return { viewport: { w: vw, h: vh }, overflow: [...overflow, ...clipped], small };
  });
}

/** Sets Windows-like scaling: the window keeps the screen size, the page zooms by `s` (CSS viewport = screen / s). */
async function scaleTo(r: Launched, s: number): Promise<{ w: number; h: number }> {
  await r.app.evaluate(({ BrowserWindow }, size) => {
    const w = BrowserWindow.getAllWindows()[0];
    w.setContentSize(size.width, size.height);
  }, SCREEN);
  await r.app.evaluate(({ BrowserWindow }, factor) => BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(factor), s);
  // The OS may cap the window at the screen size: check the viewport the page really got.
  const content = await r.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getContentSize());
  const want = content[0] / s;
  await expect.poll(async () => Math.abs((await r.page.evaluate(() => window.innerWidth)) - want)).toBeLessThanOrEqual(1);
  return { w: Math.round(want), h: Math.round(content[1] / s) };
}

/** Full-window capture at the scaled pixel size (page.screenshot only covers part of a zoomed page). */
async function shot(r: Launched, path: string): Promise<void> {
  const png = await r.app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64'));
  writeFileSync(path, Buffer.from(png, 'base64'));
}

const density = (page: Page) => page.evaluate(() => document.documentElement.dataset.density);

async function pickDensity(page: Page, label: 'Thoải mái' | 'Gọn'): Promise<void> {
  await page.locator('.profile-card [aria-label="Cài đặt"]').click();
  const settings = page.getByRole('dialog', { name: 'Cài đặt' });
  await settings.locator('.settings-nav').getByRole('button', { name: 'Giao diện' }).click();
  await settings.getByRole('radiogroup', { name: 'Mật độ' }).getByRole('radio', { name: label }).click();
  await page.keyboard.press('Escape');
  await expect(settings).toHaveCount(0);
}

test('UI-04: Comfortable/Compact at 100/125/150 % scaling: no horizontal overflow, hit areas ≥ 32 px, focus ring kept, choice saved', async ({}, testInfo) => {
  const r = (run = await launchApp());
  const { page, userData } = r;
  await waitForHostReady(page);

  // Default is "comfortable", already tighter than 0.6 (37 px controls, 268 px sidebar, 52 px tab bar).
  expect(await density(page)).toBe('comfortable');
  const sidebar = page.locator('aside.sidebar');
  const newChat = page.locator('.new-session');
  const comfy = { sidebar: (await sidebar.boundingBox())!.width, button: (await newChat.boundingBox())!.height, tabbar: (await page.locator('.tabbar').boundingBox())!.height };
  expect(comfy.sidebar).toBe(256);
  expect(comfy.button).toBeGreaterThanOrEqual(32);
  expect(comfy.button).toBeLessThan(37);
  expect(comfy.tabbar).toBeLessThan(52);

  // Keyboard focus still draws a visible ring.
  await newChat.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  const ring = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const cs = getComputedStyle(el);
    return { visible: el.matches(':focus-visible'), style: cs.outlineStyle, width: parseFloat(cs.outlineWidth), shadow: cs.boxShadow };
  });
  expect(ring.visible).toBe(true);
  expect(ring.style !== 'none' && ring.width >= 2 ? true : ring.shadow !== 'none').toBe(true);

  for (const mode of ['comfortable', 'compact'] as const) {
    if (mode === 'compact') {
      await pickDensity(page, 'Gọn');
      expect(await density(page)).toBe('compact');
      await expect.poll(() => JSON.parse(readFileSync(join(userData, 'userSettings.json'), 'utf8')).density).toBe('compact');
      const compactSidebar = (await sidebar.boundingBox())!.width;
      const compactButton = (await newChat.boundingBox())!.height;
      expect(compactSidebar).toBeLessThan(comfy.sidebar);
      expect(compactButton).toBeLessThanOrEqual(comfy.button);
      expect(compactButton).toBeGreaterThanOrEqual(32);
    }
    for (const s of SCALES) {
      const pct = Math.round(s * 100);
      const vp = await scaleTo(r, s);
      // Home.
      let a = await audit(page);
      expect(Math.abs(a.viewport.w - vp.w)).toBeLessThanOrEqual(1);
      testInfo.annotations.push({ type: 'viewport', description: `${mode} ${pct}%: ${a.viewport.w}×${a.viewport.h} CSS px` });
      expect.soft(a.overflow, `Home ${mode} ${pct}%`).toEqual([]);
      expect.soft(a.small, `Home ${mode} ${pct}%`).toEqual([]);
      await shot(r, testInfo.outputPath(`home-${mode}-${pct}.png`));

      // A new general chat (tab bar, header, composer).
      await newChat.click();
      const pop = page.getByRole('dialog', { name: 'Cuộc trò chuyện mới' });
      await pop.getByRole('button', { name: 'Tạo' }).click();
      await expect(page.getByRole('textbox', { name: 'Soạn tin nhắn' })).toBeVisible();
      a = await audit(page);
      expect.soft(a.overflow, `Chat ${mode} ${pct}%`).toEqual([]);
      expect.soft(a.small, `Chat ${mode} ${pct}%`).toEqual([]);
      await shot(r, testInfo.outputPath(`chat-${mode}-${pct}.png`));

      // Settings ▸ Giao diện (segmented controls, switches, theme grid).
      await page.locator('.profile-card [aria-label="Cài đặt"]').click();
      const settings = page.getByRole('dialog', { name: 'Cài đặt' });
      await settings.locator('.settings-nav').getByRole('button', { name: 'Giao diện' }).click();
      await expect(settings.getByRole('radiogroup', { name: 'Mật độ' })).toBeVisible();
      a = await audit(page);
      expect.soft(a.overflow, `Settings ${mode} ${pct}%`).toEqual([]);
      expect.soft(a.small, `Settings ${mode} ${pct}%`).toEqual([]);
      await shot(r, testInfo.outputPath(`settings-${mode}-${pct}.png`));
      await page.keyboard.press('Escape');
      await expect(settings).toHaveCount(0);

      // Back to Home for the next scale: close the draft tab.
      await page.getByRole('tab').first().getByRole('button', { name: 'Đóng tab' }).click();
      await expect(page.getByRole('textbox', { name: 'Soạn tin nhắn' })).toHaveCount(0);
    }
    await scaleTo(r, 1);
  }

  // Switching back restores the default sizes.
  await pickDensity(page, 'Thoải mái');
  expect(await density(page)).toBe('comfortable');
  await expect.poll(async () => (await sidebar.boundingBox())!.width).toBe(comfy.sidebar);
});
