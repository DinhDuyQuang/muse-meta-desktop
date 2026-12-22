import { useEffect, useRef, useState, type ReactNode } from 'react';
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
  items: Array<MenuItem | 'sep' | { header: string }>;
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
        <div className={`dropdown-menu ${align} ${up ? 'up' : ''}`} role="menu">
          {items.map((it, i) =>
            it === 'sep' ? (
              <div key={i} className="dropdown-sep" />
            ) : 'header' in it ? (
              <div key={i} className="dropdown-header">
                {it.header}
              </div>
            ) : (
              <button
                key={i}
                type="button"
                role="menuitem"
                className={`dropdown-item ${it.danger ? 'danger' : ''} ${it.checked ? 'checked' : ''}`}
                disabled={it.disabled}
                title={it.title}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  it.onClick();
                }}
              >
                <span className="check">{it.checked ? <IconCheck size={14} /> : null}</span>
                <span className="label">{it.label}</span>
                {it.hint && <span className="hint">{it.hint}</span>}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
