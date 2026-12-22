import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { baseName } from '../format';
import { newDraft, pickProject, useStore } from '../store';
import { IconChat, IconFolder, IconPlus } from './Icons';

const NO_WORKSPACES: string[] = [];
const WIDTH = 320;

/**
 * "Cuộc trò chuyện mới" (NAV-03): pick a pinned project or none (the default:
 * a general chat in `<data>/general`), then Enter / "Tạo" opens the draft tab.
 * Esc or a click outside closes it; focus goes back to the opener.
 */
function NewChatPopover({ anchor, onClose }: { anchor: HTMLElement; onClose: (refocus: boolean) => void }) {
  const workspaces = useStore((s) => s.prefs?.workspaces ?? NO_WORKSPACES);
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Fixed position under the opener, kept inside the window.
  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect();
    const h = ref.current?.offsetHeight ?? 0;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - WIDTH - 8));
    const below = r.bottom + 6;
    const top = below + h > window.innerHeight - 8 ? Math.max(8, r.top - h - 6) : below;
    setPos({ left, top });
  }, [anchor, workspaces.length]);

  useEffect(() => {
    ref.current?.querySelector<HTMLInputElement>('input[type="radio"]:checked')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Ours only: a dialog underneath (or the chat) must not react to this Esc.
      e.stopPropagation();
      closeRef.current(true);
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !anchor.contains(t)) closeRef.current(false);
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('mousedown', onDown);
    };
  }, [anchor]);

  const create = () => {
    newDraft(choice ? { project: choice } : 'general');
    onClose(false);
  };

  const addProject = async () => {
    setBusy(true);
    try {
      const dir = await pickProject(false);
      if (dir) setChoice(dir);
    } finally {
      setBusy(false);
    }
  };

  const option = (value: string, label: string, icon: ReactNode, hint?: string) => (
    <label key={value || 'general'} className={`newchat-option ${choice === value ? 'on' : ''}`} title={hint}>
      <input type="radio" name="newchat-scope" value={value} checked={choice === value} onChange={() => setChoice(value)} />
      <span className="newchat-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="newchat-label">{label}</span>
    </label>
  );

  return (
    <div
      ref={ref}
      className="newchat-pop"
      role="dialog"
      aria-label="Cuộc trò chuyện mới"
      style={{ width: WIDTH, left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
          e.preventDefault();
          create();
        }
      }}
    >
      <div className="newchat-head">Cuộc trò chuyện mới</div>
      <div className="newchat-list" role="radiogroup" aria-label="Dự án">
        {option('', 'Không chọn dự án (chat chung)', <IconChat size={15} />, 'Chạy trong thư mục chat chung của Muse Desktop')}
        {workspaces.map((w) => option(w, baseName(w), <IconFolder size={15} />, w))}
      </div>
      <button className="newchat-add" onClick={() => void addProject()} disabled={busy}>
        <IconPlus size={14} /> Thêm dự án…
      </button>
      <div className="newchat-foot">
        <span className="small muted">Enter để tạo</span>
        <div className="grow" />
        <button className="btn small" onClick={() => onClose(true)}>
          Huỷ
        </button>
        <button className="btn small primary" onClick={create}>
          Tạo
        </button>
      </div>
    </div>
  );
}

/** A button that opens the "Cuộc trò chuyện mới" popover (sidebar, Home, tab bar). */
export function NewChatButton({
  className,
  children,
  title,
  ariaLabel,
  disabled,
  wrapClass = '',
}: {
  className: string;
  children: ReactNode;
  title?: string;
  ariaLabel?: string;
  disabled?: boolean;
  wrapClass?: string;
}) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  return (
    <span className={`newchat-anchor ${wrapClass}`}>
      <button ref={btn} className={className} onClick={() => setOpen((o) => !o)} aria-haspopup="dialog" aria-expanded={open} disabled={disabled} title={title} aria-label={ariaLabel}>
        {children}
      </button>
      {open && btn.current && (
        <NewChatPopover
          anchor={btn.current}
          onClose={(refocus) => {
            setOpen(false);
            if (refocus) btn.current?.focus();
          }}
        />
      )}
    </span>
  );
}
