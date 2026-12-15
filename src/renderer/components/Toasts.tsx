import { setState, useStore } from '../store';
import { IconAlert, IconCheckCircle, IconInfo } from './Icons';

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  if (!toasts.length) return null;
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`} onClick={() => setState((s) => ({ toasts: s.toasts.filter((x) => x.id !== t.id) }))}>
          <span className="toast-icon" aria-hidden="true">
            {t.kind === 'error' ? <IconAlert size={16} /> : t.kind === 'ok' ? <IconCheckCircle size={16} /> : <IconInfo size={16} />}
          </span>
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}
