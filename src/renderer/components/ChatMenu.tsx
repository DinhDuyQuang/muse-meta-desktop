import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { muse } from '../api';
import { ContextMenu, type MenuEntry } from './Menu';

/**
 * Right-click menus of the chat (CHAT-01), drawn with the app's `ContextMenu`
 * (keyboard, Esc, kept inside the window). Each region builds its own items:
 * the composer can paste, messages, code blocks and images are read-only.
 */

/** Text the user selected that touches `el` ('' when the selection is elsewhere or empty). */
export function selectionTouching(el: Element): string {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return '';
  return sel.getRangeAt(0).intersectsNode(el) ? sel.toString() : '';
}

/** "Sao chép phần đã chọn" first when there is a selection. */
export function selectionItems(text: string): MenuEntry[] {
  return text ? [{ label: 'Sao chép phần đã chọn', hint: 'Ctrl+C', onClick: () => void muse.shell.copy(text) }] : [];
}

/** Read-only menu of a message: the selection, then the whole message text. Never Cut or Paste. */
export function messageMenuItems(el: Element, text: string): MenuEntry[] {
  const sel = selectionItems(selectionTouching(el));
  return [...sel, ...(sel.length ? (['sep'] as const) : []), { label: 'Sao chép tin nhắn', disabled: !text, onClick: () => void muse.shell.copy(text) }];
}

/** Where the menu opens: the pointer, or the element when the event has no position (synthetic or keyboard). */
export function menuPoint(e: React.MouseEvent): { x: number; y: number } {
  if (Number.isFinite(e.clientX) && Number.isFinite(e.clientY) && (e.clientX !== 0 || e.clientY !== 0)) return { x: e.clientX, y: e.clientY };
  const r = (e.currentTarget as Element).getBoundingClientRect();
  return { x: r.left + 24, y: r.top + Math.min(r.height, 24) };
}

interface Open {
  x: number;
  y: number;
  label: string;
  items: MenuEntry[];
}

/** One context menu per region; the menu renders in a portal so no ancestor clips or transforms it. */
export function useChatMenu(): {
  /** onContextMenu: opens `items` at the pointer (nothing when empty). */
  open: (e: React.MouseEvent, label: string, items: MenuEntry[]) => void;
  /** Opens at a point captured earlier (the composer waits for the clipboard state first). */
  openAt: (x: number, y: number, label: string, items: MenuEntry[]) => void;
  node: ReactNode;
} {
  const [at, setAt] = useState<Open | null>(null);
  const openAt = (x: number, y: number, label: string, items: MenuEntry[]) => {
    if (items.length) setAt({ x, y, label, items });
  };
  return {
    open: (e, label, items) => {
      e.preventDefault();
      e.stopPropagation();
      const p = menuPoint(e);
      openAt(p.x, p.y, label, items);
    },
    openAt,
    node: at ? createPortal(<ContextMenu x={at.x} y={at.y} label={at.label} items={at.items} onClose={() => setAt(null)} />, document.body) : null,
  };
}
