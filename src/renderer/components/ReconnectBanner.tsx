import { useEffect, useState } from 'react';
import { muse } from '../api';
import { useStore } from '../store';

/**
 * Shown across the main area while main brings a crashed `muse serve` back
 * (host state `reconnecting`). Tabs and transcripts stay visible, read-only;
 * nothing is re-sent. One atomic status message for screen readers.
 */
export function ReconnectBanner() {
  const host = useStore((s) => s.host);
  const [now, setNow] = useState(() => Date.now());
  const waiting = host.status === 'reconnecting' && host.nextRetryAt !== null;

  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [waiting]);

  if (host.status !== 'reconnecting') return null;
  const secs = host.nextRetryAt === null ? 0 : Math.max(0, Math.ceil((host.nextRetryAt - now) / 1000));
  const when = host.nextRetryAt === null ? 'đang khởi động lại…' : secs > 0 ? `thử lại sau ${secs} giây` : 'đang thử lại…';
  return (
    <div className="reconnect-banner" role="status" aria-atomic="true" data-attempt={host.attempt}>
      <span className="reconnect-spin" aria-hidden="true" />
      <div className="reconnect-text">
        <strong>Mất kết nối với Muse CLI. Đang kết nối lại</strong>
        <span className="muted small">
          {' '}
          (lần {host.attempt}/{host.maxAttempts}, {when}). Các tab chuyển sang chỉ đọc; Desktop không tự gửi lại yêu cầu nào.
        </span>
      </div>
      <button className="btn small" onClick={() => void muse.host.restart()} title="Bỏ chờ và khởi động lại muse serve ngay">
        Kết nối lại ngay
      </button>
    </div>
  );
}
