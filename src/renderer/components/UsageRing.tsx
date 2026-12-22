import { useEffect, useId, useRef, useState } from 'react';
import { relTime, untilTime } from '../format';
import { refreshUsage, setUsagePopover, useStore } from '../store';
import { buildUsageModel, clockLabel, fmtPercent, OLD_REASON_TEXT, ringLabel, timeZoneLabel, toneClass, userTimeZone, type UsageBlock, type UsageModel } from '../usage-model';
import { IconRefresh } from './Icons';

/** The store fields every usage view reads (one selector, same numbers everywhere). */
export function useUsageModel(): UsageModel {
  const usage = useStore((s) => s.usage);
  const fromCache = useStore((s) => s.usageFromCache);
  const tierName = useStore((s) => s.usageTierName);
  const check = useStore((s) => s.usageCheck);
  // Re-render every 30 s so countdowns, rollover and "dữ liệu cũ" stay current.
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  return buildUsageModel({ usage, fromCache, tierName, check });
}

const R = 9;
const C = 2 * Math.PI * R;

function Ring({ m }: { m: UsageModel }) {
  const n = m.nearest;
  const pct = n ? n.drawPercent : 0;
  return (
    <svg className={`usage-ring tone-${n ? n.tone : 'none'} ${m.oldReason ? 'old' : ''}`} viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <circle className="usage-ring-track" cx="12" cy="12" r={R} />
      {n && <circle className="usage-ring-value" cx="12" cy="12" r={R} strokeDasharray={C} strokeDashoffset={C * (1 - pct / 100)} transform="rotate(-90 12 12)" />}
    </svg>
  );
}

function Block({ b, tz, now }: { b: UsageBlock; tz: string; now: number }) {
  return (
    <div className={`usage-pop-block ${b.rolledOver ? 'rolled' : ''}`} data-block={b.key}>
      <div className="row between">
        <span className="usage-pop-label">{b.label}</span>
        <strong className={`usage-pop-pct tone-${b.tone}`}>{b.rolledOver ? '—' : fmtPercent(b.usedPercent)}</strong>
      </div>
      <div className={`bar ${toneClass(b.tone)}`} role="progressbar" aria-label={b.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={b.rolledOver ? 0 : b.drawPercent} aria-valuetext={b.rolledOver ? 'chưa có số liệu kỳ mới' : `đã dùng ${fmtPercent(b.usedPercent)}`}>
        <span style={{ width: `${b.rolledOver ? 0 : b.drawPercent}%` }} />
      </div>
      <div className="small muted">
        {b.rolledOver
          ? `Đã đặt lại lúc ${clockLabel(b.resetsAtMs, tz, now)}. Số liệu kỳ mới có sau lượt dùng kế tiếp.`
          : `Còn ${fmtPercent(b.remainingPercent)} · đặt lại ${clockLabel(b.resetsAtMs, tz, now)} (sau ${untilTime(b.resetsAtMs)})`}
      </div>
    </div>
  );
}

function Popover({ m, id }: { m: UsageModel; id: string }) {
  const busy = useStore((s) => s.usageBusy);
  const hostReady = useStore((s) => s.host.status === 'ready');
  const tz = userTimeZone();
  const now = Date.now();
  return (
    <div className="usage-pop" id={id} role="dialog" aria-label="Mức sử dụng">
      <div className="usage-pop-head">
        <div>
          <h3>Mức sử dụng</h3>
          <div className="small muted">{m.tierName ? `${m.tierName} · ` : ''}chung cho cả tài khoản</div>
        </div>
        <button className="btn tiny ghost" onClick={() => void refreshUsage()} disabled={!hostReady || busy} title="Hỏi lại hạn mức (usage/refresh, không gọi model, không cần session)">
          <IconRefresh size={13} /> {busy ? 'Đang làm mới…' : 'Làm mới'}
        </button>
      </div>

      {m.blocks.map((b) => (
        <Block key={b.key} b={b} tz={tz} now={now} />
      ))}

      {m.state === 'empty' && <p className="small muted">{busy ? 'Đang lấy số liệu…' : 'Chưa có số liệu. Bấm Làm mới.'}</p>}
      {m.state === 'noData' && <p className="small muted">Máy chủ chưa gửi số liệu cho gói của bạn. Thường gặp ở đầu một cửa sổ mới, trước lượt dùng đầu tiên.</p>}
      {m.state === 'noSubscription' && <p className="small muted">Tài khoản không có gói đăng ký (trả theo lượt dùng hoặc chưa đăng ký), nên không có hạn mức 5 giờ và tuần.</p>}
      {m.error && (
        <p className="small error-text" role="alert">
          {m.error}
        </p>
      )}
      {m.retryAfterMs !== null && <p className="small muted">Vừa làm mới, thử lại sau {Math.max(1, Math.ceil(m.retryAfterMs / 1000))} giây.</p>}

      <div className="usage-pop-foot small muted">
        {m.observedAtMs !== null && (
          <div>
            Lấy lúc {clockLabel(m.observedAtMs, tz, now)} ({relTime(m.observedAtMs)}){' '}
            {m.oldReason && (
              <span className="pill usage-old" title={OLD_REASON_TEXT[m.oldReason]}>
                Dữ liệu cũ
              </span>
            )}
          </div>
        )}
        {m.oldReason && <div>{OLD_REASON_TEXT[m.oldReason]}</div>}
        {m.checkedAtMs !== null && <div>Kiểm tra lần cuối {relTime(m.checkedAtMs)}</div>}
        <div>Giờ theo múi giờ {timeZoneLabel(now, tz)}</div>
      </div>
    </div>
  );
}

const HOVER_OPEN_MS = 150;
const HOVER_CLOSE_MS = 250;

/**
 * Allowance ring next to the composer (USG-01): the block closest to its
 * limit, coloured < 70 % / ≥ 70 % / ≥ 90 %. Hover previews the popover; a
 * click (or `/usage`) pins it until Esc, a click outside or another click.
 */
export function UsageRing() {
  const m = useUsageModel();
  const pinned = useStore((s) => s.usagePopover);
  const [hover, setHover] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();
  const open = pinned || hover;

  const later = (fn: () => void, ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(fn, ms);
  };
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const close = (focusRing: boolean) => {
    setUsagePopover(false);
    setHover(false);
    if (focusRing) btn.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    // Capture phase: Esc closes the popover only (not the running turn, not a dialog).
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.modal')) return;
      e.preventDefault();
      e.stopPropagation();
      close(wrap.current?.contains(document.activeElement) ?? false);
    };
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) close(false);
    };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [open]);

  const n = m.nearest;
  return (
    <div
      ref={wrap}
      className="usage-ring-wrap"
      onMouseEnter={() => later(() => setHover(true), HOVER_OPEN_MS)}
      onMouseLeave={() => later(() => setHover(false), HOVER_CLOSE_MS)}
    >
      <button
        ref={btn}
        className={`icon-btn usage-ring-btn ${open ? 'on' : ''}`}
        aria-label={ringLabel(m, untilTime)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        data-percent={n ? n.usedPercent : ''}
        data-tone={n ? n.tone : 'none'}
        onClick={() => {
          if (timer.current) clearTimeout(timer.current);
          if (pinned) close(false);
          else {
            setUsagePopover(true);
            if (!m.blocks.length && !m.checkedAtMs) void refreshUsage(true);
          }
        }}
      >
        <Ring m={m} />
      </button>
      {open && <Popover m={m} id={id} />}
    </div>
  );
}
