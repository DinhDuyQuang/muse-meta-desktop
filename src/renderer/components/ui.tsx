import { useRef, type ReactNode } from 'react';
import { IconAlert, IconCheckCircle, IconCircle, IconInfo } from './Icons';

/** Radio group drawn as a segmented control (arrow keys move the choice). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  small,
}: {
  value: T;
  options: Array<{ value: T; label: ReactNode; title?: string; disabled?: boolean }>;
  onChange: (v: T) => void;
  label: string;
  small?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const enabled = options.filter((o) => !o.disabled);
  const move = (dir: 1 | -1) => {
    const i = enabled.findIndex((o) => o.value === value);
    const next = enabled[(i + dir + enabled.length) % enabled.length];
    if (!next) return;
    onChange(next.value);
    requestAnimationFrame(() => ref.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus());
  };
  return (
    <div
      ref={ref}
      className={`segmented ${small ? 'small' : ''}`}
      role="radiogroup"
      aria-label={label}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
          e.preventDefault();
          move(1);
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          e.preventDefault();
          move(-1);
        }
      }}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          className={o.value === value ? 'on' : ''}
          disabled={o.disabled}
          title={o.title}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** On/off toggle. */
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className={`switch ${checked ? 'on' : ''}`} disabled={disabled} onClick={() => onChange(!checked)}>
      <span className="switch-knob" aria-hidden="true" />
    </button>
  );
}

export type Tone = 'ok' | 'warn' | 'error' | 'neutral' | 'accent';

const TONE_ICON: Record<Tone, (p: { size?: number }) => ReactNode> = {
  ok: IconCheckCircle,
  warn: IconAlert,
  error: IconAlert,
  neutral: IconCircle,
  accent: IconInfo,
};

/** Status shown with an icon and text (never color alone). */
export function StatusChip({ tone = 'neutral', children, title, icon }: { tone?: Tone; children: ReactNode; title?: string; icon?: ReactNode }) {
  const I = TONE_ICON[tone];
  return (
    <span className={`status-chip ${tone}`} title={title}>
      {icon ?? <I size={13} />}
      <span>{children}</span>
    </span>
  );
}

export function Card({ title, action, children, className = '' }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`ui-card ${className}`}>
      {(title || action) && (
        <header className="ui-card-head">
          {title && <h3>{title}</h3>}
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

/**
 * KPI tile. `percent` draws a ring (0..100); otherwise `badge` shows a number.
 * The ring is described by `ringLabel` for screen readers.
 */
export function Kpi({
  title,
  value,
  hint,
  percent,
  ringLabel,
  badge,
  tone = 'accent',
}: {
  title: string;
  value: ReactNode;
  hint?: ReactNode;
  percent?: number | null;
  ringLabel?: string;
  badge?: ReactNode;
  tone?: 'accent' | 'yellow' | 'neutral' | 'red';
}) {
  const pct = percent === null || percent === undefined ? null : Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div className="ui-card kpi">
      {pct !== null || percent === null ? (
        <div className={`ring tone-${tone}`} role="img" aria-label={ringLabel || title} style={{ ['--pct' as string]: `${pct ?? 0}%` }}>
          {/* The ring is clamped to 100; the text keeps the real value (the CLI may report > 100 %). */}
          <span>{pct === null ? '—' : `${Math.round(percent!)}%`}</span>
        </div>
      ) : (
        <div className={`ring badge tone-${tone}`} aria-hidden="true">
          <span>{badge}</span>
        </div>
      )}
      <div className="kpi-text">
        <div className="kpi-title">{title}</div>
        <div className="kpi-value">{value}</div>
        {hint && <div className="kpi-hint">{hint}</div>}
      </div>
    </div>
  );
}

/** A labelled setting row: label + hint on the left, control on the right. */
export function Field({ label, hint, children, htmlFor, stacked }: { label: ReactNode; hint?: ReactNode; children: ReactNode; htmlFor?: string; stacked?: boolean }) {
  return (
    <div className={`ui-field ${stacked ? 'stacked' : ''}`}>
      <div className="ui-field-text">
        {htmlFor ? <label htmlFor={htmlFor}>{label}</label> : <span className="ui-field-label">{label}</span>}
        {hint && <div className="ui-field-hint">{hint}</div>}
      </div>
      <div className="ui-field-control">{children}</div>
    </div>
  );
}

/** Initials for the profile avatar (no remote images: the CSP allows only self/data). */
export function initials(name: string): string {
  const parts = name
    .replace(/[@._-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return 'M';
  const first = parts[0][0] || '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
}
