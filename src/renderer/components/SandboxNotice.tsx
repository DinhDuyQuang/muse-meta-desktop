import { useState } from 'react';
import { confirmDisableSandbox, setState, useStore } from '../store';
import { IconShield } from './Icons';

/**
 * Shown when the connected `muse serve` host cannot enforce the sandbox while
 * the sandbox is still requested: in that state every shell tool call fails.
 * Observed on Windows (Muse CLI 1.4.10–1.4.12), where `muse sandbox windows check`
 * reports ready but the stdio host still reports `unavailable`.
 */
export function SandboxNotice() {
  const host = useStore((s) => s.host);
  const disabled = useStore((s) => s.prefs?.hostFlags.disableSandbox ?? false);
  const [hidden, setHidden] = useState(false);
  if (hidden || disabled || host.status !== 'ready' || host.init.sandboxAvailability !== 'unavailable') return null;
  const reason = host.init.sandboxUnavailableReason;
  return (
    <div className="sandbox-notice" role="alert">
      <div className="row gap">
        <IconShield />
        <strong>Muse CLI không bật được sandbox, lệnh shell của model sẽ bị chặn.</strong>
      </div>
      <div className="small muted">
        muse serve {host.init.serverInfo.version} báo sandbox: unavailable{reason ? ` (${reason})` : ''}
        {host.init.platformOs === 'windows' ? '. Trên Windows, chế độ serve chưa dùng được sandbox windows_elevated dù TUI dùng được.' : '.'}
      </div>
      <div className="row gap wrap">
        <button className="btn small primary" onClick={confirmDisableSandbox}>
          Tắt sandbox (--disable-sandbox)…
        </button>
        <button className="btn small" onClick={() => setState({ modal: { kind: 'settings', tab: 'approval' } })}>
          Mở Cài đặt
        </button>
        <button className="btn small" onClick={() => setHidden(true)}>
          Ẩn
        </button>
      </div>
    </div>
  );
}
