import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { IconX } from './Icons';

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * Is `el` the topmost open dialog? Dialog and Modal share the `.modal` class;
 * dialogs kept mounted while closed sit under a `[hidden]` backdrop and do not
 * count. The last one in the DOM is on top (popups render before Modals).
 */
export function isTopmostDialog(el: HTMLElement | null): boolean {
  if (!el) return false;
  const open = [...document.querySelectorAll<HTMLElement>('.modal')].filter((d) => !d.closest('[hidden]'));
  return open[open.length - 1] === el;
}

/** Controls Tab can reach inside `root` (roving `tabindex="-1"` items and hidden ones excluded). */
function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && !el.closest('[hidden]') && el.getClientRects().length > 0);
}

/**
 * The shared dialog (NAV-04): title, close button "Đóng", Esc closes only the
 * topmost dialog, Tab/Shift+Tab stay inside, focus goes back to the control
 * that opened it. After the first open the content stays mounted while closed
 * (hidden), so filters, loaded lists and the scroll position survive a reopen.
 * `outside`: what a click on the backdrop does.
 */
export function Dialog({
  title,
  open,
  onClose,
  size = 'md',
  outside = 'close',
  footer,
  className = '',
  children,
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  size?: 'sm' | 'md' | 'lg';
  outside?: 'close' | 'ignore';
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const scrollTop = useRef(0);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const titleId = useId();
  // Mounted from the first open on (derived state, set during render).
  const [seen, setSeen] = useState(open);
  if (open && !seen) setSeen(true);

  // Restore the body's scroll position before paint (display:none loses it).
  useLayoutEffect(() => {
    if (open && body.current) body.current.scrollTop = scrollTop.current;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTopmostDialog(ref.current)) {
        e.preventDefault();
        closeRef.current();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (opener?.isConnected) opener.focus();
    };
  }, [open]);

  if (!seen) return null;

  const trap = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !ref.current) return;
    const root = ref.current;
    const list = focusables(root);
    const active = document.activeElement;
    if (!list.length) {
      e.preventDefault();
      root.focus();
      return;
    }
    const first = list[0];
    const last = list[list.length - 1];
    if (e.shiftKey && (active === first || active === root || !root.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !root.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="modal-backdrop" hidden={!open} onMouseDown={(e) => outside === 'close' && e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        className={`modal dialog ${size === 'lg' ? 'wide' : size === 'sm' ? 'small' : ''} ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={trap}
      >
        <div className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-btn" aria-label="Đóng" title="Đóng (Esc)" onClick={onClose}>
            <IconX />
          </button>
        </div>
        <div className="modal-body" ref={body} onScroll={(e) => (scrollTop.current = e.currentTarget.scrollTop)}>
          {children}
        </div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}
