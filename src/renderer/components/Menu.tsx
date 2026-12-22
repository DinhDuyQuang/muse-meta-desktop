import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { IconCheck } from './Icons';

export interface MenuItem {
  label: string;
  hint?: string;
  /** Tooltip, e.g. why the item is disabled. */
  title?: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  checked?: boolean;
}

export type MenuEntry = MenuItem | 'sep' | { header: string };

/** The items of a menu (Dropdown and ContextMenu). `pick` runs before the item's action. */
function MenuList({ items, pick }: { items: MenuEntry[]; pick: () => void }) {
  return (
    <>
      {items.map((it, i) =>
        it === 'sep' ? (
          <div key={i} className="dropdown-sep" role="separator" />
        ) : 'header' in it ? (
          <div key={i} className="dropdown-header">
            {it.header}
          </div>
        ) : (
          <button
            key={i}
            type="button"
            role={it.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
            aria-checked={it.checked === undefined ? undefined : it.checked}
            className={`dropdown-item ${it.danger ? 'danger' : ''} ${it.checked ? 'checked' : ''}`}
            disabled={it.disabled}
            title={it.title}
            onClick={(e) => {
              e.stopPropagation();
              pick();
              it.onClick();
            }}
          >
            <span className="check">{it.checked ? <IconCheck size={14} /> : null}</span>
            <span className="label">{it.label}</span>
            {it.hint && <span className="hint">{it.hint}</span>}
          </button>
        ),
      )}
    </>
  );
}

/** Arrow keys move between the enabled items of a menu, Home/End jump. */
function moveFocus(menu: HTMLElement, key: string): boolean {
  const list = [...menu.querySelectorAll<HTMLButtonElement>('.dropdown-item:not(:disabled)')];
  if (!list.length) return false;
  const i = list.indexOf(document.activeElement as HTMLButtonElement);
  const next = key === 'ArrowDown' ? list[(i + 1) % list.length] : key === 'ArrowUp' ? list[(i - 1 + list.length) % list.length] : key === 'Home' ? list[0] : key === 'End' ? list[list.length - 1] : null;
  if (!next) return false;
  next.focus();
  return true;
}

/** Small accessible dropdown menu anchored to its trigger. */
export function Dropdown({
  trigger,
  items,
  align = 'left',
  up = false,
  title,
  className,
  iconOnly,
}: {
  /** The trigger shows only an icon: `title` becomes its accessible name. */
  iconOnly?: boolean;
  trigger: ReactNode;
  items: MenuEntry[];
  align?: 'left' | 'right';
  up?: boolean;
  title?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div className={`dropdown ${className || ''}`} ref={ref}>
      <button type="button" className="dropdown-trigger" aria-haspopup="menu" aria-expanded={open} title={title} aria-label={iconOnly ? title : undefined} onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}>
        {trigger}
      </button>
      {open && (
        <div className={`dropdown-menu ${align} ${up ? 'up' : ''}`} role="menu" onKeyDown={(e) => moveFocus(e.currentTarget, e.key) && e.preventDefault()}>
          <MenuList items={items} pick={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

/**
 * Context menu at the pointer (right-click, or Shift+F10 / the menu key on a
 * focused row): focus starts on the first item, arrows move, Esc closes and
 * gives focus back, a click elsewhere, scrolling or leaving the window closes.
 * Kept inside the window.
 */
export function ContextMenu({ x, y, items, label, onClose }: { x: number; y: number; items: MenuEntry[]; label: string; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  /** What had focus before the menu took it (Esc gives it back). */
  const opener = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!opener.current && document.activeElement instanceof HTMLElement && !el.contains(document.activeElement)) opener.current = document.activeElement;
    const r = el.getBoundingClientRect();
    setPos({ left: Math.max(4, Math.min(x, window.innerWidth - r.width - 4)), top: Math.max(4, Math.min(y, window.innerHeight - r.height - 4)) });
    el.querySelector<HTMLButtonElement>('.dropdown-item:not(:disabled)')?.focus();
  }, [x, y]);

  useEffect(() => {
    const close = () => closeRef.current();
    const onDown = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Only the menu closes (not a dialog underneath).
      e.stopPropagation();
      close();
      if (opener.current?.isConnected) opener.current.focus();
    };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    window.addEventListener('wheel', onDown, { passive: true });
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
      window.removeEventListener('wheel', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, []);

  return (
    <div
      ref={ref}
      className="dropdown-menu ctx"
      role="menu"
      aria-label={label}
      style={{ left: pos.left, top: pos.top }}
      // The menu sits inside the row that opened it: its events must not reach the row.
      onClick={(e) => e.stopPropagation()}
      onAuxClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (moveFocus(e.currentTarget, e.key)) e.preventDefault();
        else if (e.key === 'Tab') {
          e.preventDefault();
          closeRef.current();
        }
      }}
    >
      <MenuList items={items} pick={onClose} />
    </div>
  );
}

/** Opens a context menu for a row: right-click at the pointer, Shift+F10 or the menu key at the row. */
export function useContextMenu() {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  return {
    at,
    close: () => setAt(null),
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setAt({ x: e.clientX, y: e.clientY });
    },
    /** For onKeyDown: true when the key opened the menu. */
    onKey: (e: React.KeyboardEvent<HTMLElement>): boolean => {
      if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return false;
      e.preventDefault();
      const r = e.currentTarget.getBoundingClientRect();
      setAt({ x: r.left + 24, y: r.bottom });
      return true;
    },
  };
}
