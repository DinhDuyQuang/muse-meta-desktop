import { useEffect, useState } from 'react';
import { muse } from '../api';
import { relTime } from '../format';
import { checkCliUpdate, confirmCliUpdate, useStore } from '../store';

/** "Kiểm tra cập nhật" → "Cập nhật" for the Muse Code CLI install. */
export function CliUpdateBox({ compact }: { compact?: boolean }) {
  const { check, busy, result } = useStore((s) => s.cliUpdate);
  const [installCmd, setInstallCmd] = useState('');
  useEffect(() => {
    if (check && !check.canUpdate && !installCmd) void muse.cli.installCommand().then(setInstallCmd);
  }, [check, installCmd]);

  const status = (() => {
    if (busy === 'checking') return 'Đang kiểm tra…';
    if (busy === 'updating') return 'Đang tải và cài phiên bản mới… (có thể mất vài phút)';
    if (!check) return null;
    if (!check.ok) return <span className="error-text">Không kiểm tra được: {check.error}</span>;
    if (check.updateAvailable)
      return (
        <span>
          Có phiên bản mới <strong className="accent-text">{check.latest}</strong>
          {check.urgency === 'must_download' ? ' (bắt buộc)' : check.urgency === 'encouraged' ? ' (khuyến nghị)' : ''}
        </span>
      );
    return <span>Đang dùng phiên bản mới nhất ({check.latest}).</span>;
  })();

  return (
    <div className={`cli-update ${compact ? 'compact' : ''}`}>
      <div className="row gap wrap">
        <button className="btn small" onClick={() => void checkCliUpdate()} disabled={!!busy}>
          {busy === 'checking' ? 'Đang kiểm tra…' : 'Kiểm tra cập nhật'}
        </button>
        {check?.ok && check.updateAvailable && check.canUpdate && (
          <button className="btn small primary" onClick={confirmCliUpdate} disabled={!!busy}>
            {busy === 'updating' ? 'Đang cập nhật…' : `Cập nhật lên ${check.latest}`}
          </button>
        )}
      </div>
      {status && <div className="small">{status}</div>}
      {check?.notes && <div className="small muted">{check.notes}</div>}
      {check && !busy && (
        <div className="small muted">
          Kênh {check.channel} · kiểm tra {relTime(check.checkedAt)}
        </div>
      )}
      {check?.ok && check.updateAvailable && !check.canUpdate && (
        <div className="small muted">
          Bản cài này không theo cấu trúc của bộ cài chính thức nên Desktop không tự cập nhật được. Cài lại bằng PowerShell: <code>{installCmd}</code>
        </div>
      )}
      {result && !result.ok && <pre className="output small">{result.error}</pre>}
    </div>
  );
}
